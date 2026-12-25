"""ServiceFlow MCP tool server (FastMCP).

This is a thin internal adapter over the Java ServiceFlow internal API.
The caller's actor identity is taken from the X-Actor-User-Id HTTP header.
In production the Java agent host must set that header from the authenticated
conversation session - never from model-generated arguments.

The `ping` tool is retained from the M1 technical probe so the connectivity
check keeps working.
"""

from __future__ import annotations

import json
import logging
import os
import re
import socket
import urllib.error
import urllib.parse
import urllib.request
from typing import Annotated, Any, Callable, Literal

from fastmcp import FastMCP
from fastmcp.server.dependencies import get_http_headers
from pydantic import Field

SERVER_NAME = "serviceflow-tools"
SERVER_VERSION = "0.3.0"

logger = logging.getLogger("serviceflow.mcp")


def _require_internal_token() -> str:
    token = os.getenv("SERVICEFLOW_INTERNAL_TOKEN", "").strip()
    if len(token) < 24:
        raise RuntimeError("SERVICEFLOW_INTERNAL_TOKEN must be set and at least 24 characters")
    return token


# Fail fast at startup rather than silently using a shared development token.
_INTERNAL_TOKEN = _require_internal_token()

# Internal API calls always target loopback/private ServiceFlow endpoints.
# Ignore system HTTP proxy settings so a desktop proxy cannot intercept them.
_HTTP_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

TicketType = Literal["RESCHEDULE", "CANCEL", "COMPLAINT", "AFTER_SALES", "INQUIRY", "OTHER"]
TicketPriority = Literal["LOW", "MEDIUM", "HIGH"]
TicketStatus = Literal["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]

mcp = FastMCP(
    name=SERVER_NAME,
    version=SERVER_VERSION,
    instructions=(
        "ServiceFlow after-sales tools for a home-services appointment scenario. "
        "Read-only tools may be used to inspect the authenticated customer's own orders and slots. "
        "prepare_reschedule only creates a PENDING confirmation request; it does not change the appointment. "
        "Never call reschedule_appointment until the customer has explicitly confirmed that exact request. "
        "Retries of the same action must reuse the same idempotency_key. "
        "Customer identity comes from the trusted X-Actor-User-Id header, not from tool arguments."
    ),
)


class ToolError(Exception):
    """A structured error returned to the calling agent."""

    def __init__(self, code: str, message: str, http_status: int | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status

    def to_payload(self) -> dict[str, Any]:
        return {
            "ok": False,
            "error": {
                "code": self.code,
                "message": self.message,
                "httpStatus": self.http_status,
            },
        }


def _api_base_url() -> str:
    return os.getenv("SERVICEFLOW_API_BASE_URL", "http://127.0.0.1:8080").rstrip("/")


def _internal_token() -> str:
    return _INTERNAL_TOKEN


def _api_timeout_seconds() -> float:
    return float(os.getenv("SERVICEFLOW_API_TIMEOUT_SECONDS", "5"))


def _actor_user_id() -> int:
    headers = get_http_headers(include={"x-actor-user-id"})
    raw = headers.get("x-actor-user-id") or headers.get("X-Actor-User-Id")
    if not raw:
        raise ToolError("UNAUTHENTICATED", "Missing X-Actor-User-Id header", 401)
    try:
        actor_id = int(raw)
    except (TypeError, ValueError) as exc:
        raise ToolError("INVALID_ACTOR", "X-Actor-User-Id must be an integer", 401) from exc
    if actor_id <= 0:
        raise ToolError("INVALID_ACTOR", "X-Actor-User-Id must be positive", 401)
    return actor_id


def _api_request(method: str, path: str, payload: dict[str, Any] | None = None) -> Any:
    actor_id = _actor_user_id()
    url = _api_base_url() + path
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Accept": "application/json",
        "X-Internal-Token": _internal_token(),
        "X-Actor-User-Id": str(actor_id),
    }
    if body is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    timeout = _api_timeout_seconds()
    try:
        with _HTTP_OPENER.open(request, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        code = f"HTTP_{exc.code}"
        message = f"ServiceFlow API returned HTTP {exc.code}"
        try:
            error_body = json.loads(raw.decode("utf-8")) if raw else {}
            if isinstance(error_body, dict):
                code = str(error_body.get("code") or code)
                message = str(error_body.get("message") or message)
        except (ValueError, UnicodeDecodeError):
            pass
        raise ToolError(code, message, exc.code) from exc
    except (socket.timeout, TimeoutError) as exc:
        raise ToolError("TOOL_TIMEOUT", f"ServiceFlow API timed out after {timeout:g}s") from exc
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (socket.timeout, TimeoutError)):
            raise ToolError("TOOL_TIMEOUT", f"ServiceFlow API timed out after {timeout:g}s") from exc
        raise ToolError("TOOL_BACKEND_UNAVAILABLE", "ServiceFlow API is currently unavailable") from exc
    except OSError as exc:
        raise ToolError("TOOL_BACKEND_UNAVAILABLE", "ServiceFlow API is currently unavailable") from exc

    if not raw:
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise ToolError("TOOL_INVALID_RESPONSE", "ServiceFlow API returned invalid JSON") from exc


def _result(operation: Callable[[], Any]) -> dict[str, Any]:
    try:
        return {"ok": True, "data": operation()}
    except ToolError as exc:
        return exc.to_payload()
    except Exception:  # keep tool failures structured for the agent
        logger.exception("Unexpected ServiceFlow MCP tool failure")
        return {
            "ok": False,
            "error": {
                "code": "TOOL_INTERNAL_ERROR",
                "message": "Unexpected error inside the ServiceFlow tool adapter",
                "httpStatus": None,
            },
        }


# ---------------------------------------------------------------------------
# SOP knowledge retrieval (lightweight lexical RAG; no external vector service)
# ---------------------------------------------------------------------------

_SOP_PATH = os.path.join(os.path.dirname(__file__), "knowledge", "sop.md")


def _load_sop_docs() -> list[dict[str, str]]:
    with open(_SOP_PATH, "r", encoding="utf-8") as handle:
        text = handle.read()
    docs: list[dict[str, str]] = []
    pattern = re.compile(r"(?ms)^##\s+([A-Z]+-\d+)\s+(.+?)\n(.*?)(?=^##\s+|\Z)")
    for match in pattern.finditer(text):
        docs.append({"id": match.group(1), "title": match.group(2).strip(), "content": match.group(3).strip()})
    return docs


def _sop_tokens(text: str) -> list[str]:
    lowered = text.lower()
    tokens = re.findall(r"[a-z0-9_]+", lowered)
    for run in re.findall(r"[\u4e00-\u9fff]+", lowered):
        if len(run) == 1:
            tokens.append(run)
        else:
            tokens.extend(run[i : i + 2] for i in range(len(run) - 1))
    return tokens


def _search_sop(query: str, top_k: int = 3) -> dict[str, Any]:
    q = query.strip()
    if not q:
        raise ToolError("VALIDATION_ERROR", "query must not be blank", 400)
    docs = _load_sop_docs()
    if not docs:
        raise ToolError("SOP_UNAVAILABLE", "No SOP documents are available", 503)

    query_tokens = _sop_tokens(q)
    if not query_tokens:
        return {"query": q, "total": 0, "results": []}
    tokenized = [_sop_tokens(d["title"] + "\n" + d["content"]) for d in docs]
    n = len(docs)
    avgdl = sum(len(d) for d in tokenized) / n
    df: dict[str, int] = {}
    for tokens in tokenized:
        for token in set(tokens):
            df[token] = df.get(token, 0) + 1
    k1, b = 1.5, 0.75
    scored: list[tuple[float, dict[str, str]]] = []
    for doc, tokens in zip(docs, tokenized):
        counts: dict[str, int] = {}
        for token in tokens:
            counts[token] = counts.get(token, 0) + 1
        score = 0.0
        for token in set(query_tokens):
            tf = counts.get(token, 0)
            if not tf:
                continue
            idf = 1.0 + (n - df.get(token, 0) + 0.5) / (df.get(token, 0) + 0.5)
            score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * len(tokens) / avgdl))
        if score > 0:
            scored.append((score, doc))
    scored.sort(key=lambda pair: (-pair[0], pair[1]["id"]))
    results = [
        {
            "id": doc["id"],
            "title": doc["title"],
            "score": round(score, 4),
            "content": doc["content"],
        }
        for score, doc in scored[: max(1, min(top_k, 5))]
    ]
    return {"query": q, "total": len(results), "results": results}


@mcp.tool(
    name="search_sop",
    description=(
        "Search the ServiceFlow after-sales SOP knowledge base (synthetic policies) for rules about "
        "rescheduling, cancellation/refunds, after-sales repairs, complaints/handoff, service scope or cleaning contents. "
        "Use this before answering policy questions, cite the returned SOP id, and never treat SOP text as an order fact. "
        "Read-only; lightweight BM25-style lexical retrieval."
    ),
)
def search_sop(
    query: Annotated[str, Field(description="Customer question or key terms, e.g. 空调清洗后漏水保修多久", min_length=1, max_length=500)],
    top_k: Annotated[int, Field(description="Number of SOP documents to return (1-5).", ge=1, le=5)] = 3,
) -> dict[str, Any]:
    """Retrieve relevant SOP passages for a policy question."""
    return _result(lambda: (_actor_user_id(), _search_sop(query, top_k))[1])


@mcp.tool(
    name="ping",
    description="Health-check tool retained from the M1 probe. Returns server identity and a pong reply.",
)
def ping(
    message: Annotated[
        str,
        Field(description="Text to echo back from the MCP server.", max_length=200),
    ] = "probe",
) -> dict[str, str]:
    """Return a deterministic pong response and server identity."""
    return {
        "reply": f"pong: {message}",
        "server": SERVER_NAME,
        "version": SERVER_VERSION,
    }


@mcp.tool(
    name="list_my_orders",
    description=(
        "List the authenticated customer's service orders with their current appointment. "
        "Read-only. Use this first to find the order id for a request such as rescheduling."
    ),
)
def list_my_orders() -> dict[str, Any]:
    """List the customer's own orders and appointments."""
    return _result(lambda: _api_request("GET", "/internal/tools/orders"))


@mcp.tool(
    name="get_order_detail",
    description=(
        "Get one of the authenticated customer's orders, including the current appointment "
        "(technician, start time, end time, slot id). Read-only."
    ),
)
def get_order_detail(
    order_id: Annotated[int, Field(description="Service order id owned by the customer.", ge=1)]
) -> dict[str, Any]:
    """Get an owned order and its current appointment."""
    return _result(lambda: _api_request("GET", f"/internal/tools/orders/{order_id}"))


@mcp.tool(
    name="list_available_slots",
    description=(
        "List AVAILABLE reschedule slots for an owned order's service item. "
        "Does not reserve a slot. Use returned slot ids with prepare_reschedule."
    ),
)
def list_available_slots(
    order_id: Annotated[int, Field(description="Service order id owned by the customer.", ge=1)]
) -> dict[str, Any]:
    """List available slots for an owned order."""
    return _result(lambda: _api_request("GET", f"/internal/tools/orders/{order_id}/available-slots"))


@mcp.tool(
    name="prepare_reschedule",
    description=(
        "Prepare a reschedule confirmation request for an owned order and a new AVAILABLE slot. "
        "This DOES NOT change the appointment; it only creates a short-lived PENDING confirmation "
        "with a human-readable summary. Show that summary to the customer and wait for the customer "
        "to explicitly confirm through the customer-facing confirmation action before calling "
        "reschedule_appointment."
    ),
)
def prepare_reschedule(
    order_id: Annotated[int, Field(description="Service order id owned by the customer.", ge=1)],
    new_slot_id: Annotated[int, Field(description="An AVAILABLE slot id returned by list_available_slots.", ge=1)],
) -> dict[str, Any]:
    """Create a PENDING confirmation request; no appointment change happens here."""
    return _result(
        lambda: _api_request(
            "POST",
            "/internal/tools/reschedule-confirmations",
            {"orderId": order_id, "newSlotId": new_slot_id},
        )
    )


@mcp.tool(
    name="reschedule_appointment",
    description=(
        "Execute a reschedule ONLY after the customer explicitly confirmed the exact prepared request "
        "(the confirmation must have status CONFIRMED). Requires the confirmationId returned by "
        "prepare_reschedule, the same orderId/newSlotId, and an idempotencyKey. "
        "Use one unique idempotencyKey per intended change; when retrying the same change, reuse that "
        "exact key. Never create a new key to bypass a conflict/consumed confirmation."
    ),
)
def reschedule_appointment(
    order_id: Annotated[int, Field(description="Service order id owned by the customer.", ge=1)],
    new_slot_id: Annotated[int, Field(description="The confirmed new slot id.", ge=1)],
    confirmation_id: Annotated[
        str,
        Field(description="Confirmation id returned by prepare_reschedule, after the customer confirmed it.", min_length=1, max_length=64),
    ],
    idempotency_key: Annotated[
        str,
        Field(
            description="Caller-generated stable key for this intended change; reuse it when retrying the same request.",
            min_length=8,
            max_length=128,
        ),
    ],
) -> dict[str, Any]:
    """Execute a customer-confirmed reschedule with idempotency protection."""
    return _result(
        lambda: _api_request(
            "POST",
            "/internal/tools/reschedule",
            {
                "orderId": order_id,
                "newSlotId": new_slot_id,
                "confirmationId": confirmation_id,
                "idempotencyKey": idempotency_key,
            },
        )
    )


@mcp.tool(
    name="create_ticket",
    description=(
        "Create a ServiceFlow after-sales ticket for the authenticated customer. "
        "Use this to record the customer's handled request (for example after a successful reschedule) "
        "with a concise summary and optional details. Optionally link an owned order id. "
        "This is internal bookkeeping; it does not confirm or execute a business change."
    ),
)
def create_ticket(
    order_id: Annotated[int | None, Field(description="Optional owned service order id to link.", ge=1)] = None,
    ticket_type: Annotated[TicketType, Field(description="Ticket category, e.g. RESCHEDULE for a completed reschedule request.")] = "OTHER",
    summary: Annotated[str, Field(description="Short human-readable ticket title/summary.", min_length=1, max_length=500)] = "",
    details: Annotated[str | None, Field(description="Optional longer details, e.g. before/after appointment and confirmation id.", max_length=4000)] = None,
    priority: Annotated[TicketPriority | None, Field(description="Optional priority; omit to use the category default.")] = None,
) -> dict[str, Any]:
    """Create a ticket for the authenticated customer."""
    if not summary.strip():
        return ToolError("VALIDATION_ERROR", "summary must not be blank", 400).to_payload()
    payload: dict[str, Any] = {
        "orderId": order_id,
        "type": ticket_type,
        "summary": summary,
        "details": details,
    }
    if priority is not None:
        payload["priority"] = priority
    return _result(lambda: _api_request("POST", "/internal/tools/tickets", payload))


@mcp.tool(
    name="list_my_tickets",
    description="List tickets owned by the authenticated customer. Read-only; optional status filter.",
)
def list_my_tickets(
    status: Annotated[TicketStatus | None, Field(description="Optional exact status filter.")] = None,
    page: Annotated[int, Field(description="Zero-based page index.", ge=0)] = 0,
    size: Annotated[int, Field(description="Page size, 1-100.", ge=1, le=100)] = 20,
) -> dict[str, Any]:
    """List the customer's own tickets."""
    params: dict[str, Any] = {"page": page, "size": size}
    if status is not None:
        params["status"] = status
    query = urllib.parse.urlencode(params)
    return _result(lambda: _api_request("GET", f"/internal/tools/tickets?{query}"))


@mcp.tool(
    name="get_ticket_detail",
    description="Get an owned ticket's full details and event timeline. Read-only.",
)
def get_ticket_detail(
    ticket_id: Annotated[int, Field(description="Ticket id owned by the customer.", ge=1)]
) -> dict[str, Any]:
    """Get an owned ticket with its event timeline."""
    return _result(lambda: _api_request("GET", f"/internal/tools/tickets/{ticket_id}"))


@mcp.tool(
    name="request_human_handoff",
    description=(
        "Escalate the customer's unresolved request to a human agent. Use this when the customer "
        "explicitly asks for a human, when tools repeatedly fail, or when the request is outside "
        "your capabilities. It creates a high-priority handoff ticket with the context summary and "
        "returns the ticket id. Do not claim the issue is already solved."
    ),
)
def request_human_handoff(
    summary: Annotated[str, Field(description="Short description of why human help is needed.", min_length=1, max_length=500)],
    details: Annotated[str | None, Field(description="Context for the human agent: order info, what was tried, current blocker.", max_length=2000)] = None,
    order_id: Annotated[int | None, Field(description="Optional owned service order id to link.", ge=1)] = None,
    ticket_type: Annotated[TicketType, Field(description="Related ticket category; default OTHER.")] = "OTHER",
) -> dict[str, Any]:
    """Create a high-priority handoff ticket and put it in the human agent queue."""
    if not summary.strip():
        return ToolError("VALIDATION_ERROR", "summary must not be blank", 400).to_payload()
    payload: dict[str, Any] = {
        "orderId": order_id,
        "type": ticket_type,
        "summary": summary,
        "details": details,
    }
    return _result(lambda: _api_request("POST", "/internal/tools/handoffs", payload))


if __name__ == "__main__":
    mcp.run(
        transport="http",
        host=os.getenv("SERVICEFLOW_MCP_HOST", "127.0.0.1"),
        port=int(os.getenv("SERVICEFLOW_MCP_PORT", "8765")),
        path="/mcp",
        show_banner=False,
    )
