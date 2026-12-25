"""M2 end-to-end verification (no LLM involved).

Flow:
  MCP (FastMCP Client + X-Actor-User-Id) -> Python tool server
  -> Java internal API -> MySQL

Also checks public API ownership/auth and the human-agent ticket workflow.
Run via scripts/run-m2-e2e.ps1 which prepares MySQL, the backend and the MCP server.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

# Desktop proxy settings must not intercept calls to the local ServiceFlow stack.
os.environ["NO_PROXY"] = "127.0.0.1,localhost"
os.environ["no_proxy"] = "127.0.0.1,localhost"

from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport

DEMO_PASSWORD = os.environ.get("SERVICEFLOW_DEMO_PASSWORD", "Demo@1234")
CUSTOMER_LIN_TOKEN = ""
CUSTOMER_ZHOU_TOKEN = ""
AGENT_CHEN_TOKEN = ""

API_BASE = ""
MCP_URL = ""
checks = 0
_HTTP_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def check(condition: bool, label: str) -> None:
    global checks
    if not condition:
        raise AssertionError("CHECK FAILED: " + label)
    checks += 1
    print(f"[PASS] {label}")


def http_json(method: str, path: str, token: str | None = None,
              body: dict[str, Any] | None = None) -> tuple[int, Any]:
    url = API_BASE + path
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    headers = {"Accept": "application/json"}
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    if data is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with _HTTP_OPENER.open(request, timeout=20) as response:
            raw = response.read()
            return response.status, json.loads(raw.decode("utf-8")) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else None
        except ValueError:
            payload = {"raw": raw.decode("utf-8", "replace")}
        return exc.code, payload


def login(username: str) -> str:
    status, body = http_json("POST", "/api/auth/login",
                             body={"username": username, "password": DEMO_PASSWORD})
    if status != 200 or not isinstance(body, dict) or not body.get("token"):
        raise AssertionError(f"login failed for {username}: HTTP {status} {body}")
    return body["token"]


def tool_payload(result: Any) -> dict[str, Any]:
    """Normalize the structured result returned by FastMCP Client."""
    data = getattr(result, "data", None)
    if isinstance(data, dict):
        return data
    structured = getattr(result, "structured_content", None)
    if isinstance(structured, dict):
        if set(structured.keys()) == {"result"} and isinstance(structured["result"], dict):
            return structured["result"]
        return structured
    for block in getattr(result, "content", []) or []:
        text = getattr(block, "text", None)
        if text:
            candidate = json.loads(text)
            if isinstance(candidate, dict):
                return candidate
    raise AssertionError(f"Could not extract structured data from tool result: {result!r}")


async def call_tool(client: Client, name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
    result = await client.call_tool(name, arguments or {})
    return tool_payload(result)


def client_for(actor_user_id: int | None) -> Client:
    if actor_user_id is None:
        transport = StreamableHttpTransport(MCP_URL)
    else:
        transport = StreamableHttpTransport(
            MCP_URL, headers={"X-Actor-User-Id": str(actor_user_id)}
        )
    return Client(transport)


def expect_tool_error(payload: dict[str, Any], code: str, label: str) -> None:
    error = payload.get("error") if isinstance(payload, dict) else None
    actual = error.get("code") if isinstance(error, dict) else None
    if payload.get("ok") is not False or actual != code:
        raise AssertionError(f"Expected tool error {code}, got: {payload!r}")
    check(True, label)


async def run_flow() -> None:
    # 0. basic ownership check on public API without a bearer token
    status, body = http_json("GET", "/api/orders")
    check(status == 401 and isinstance(body, dict) and body.get("code") == "UNAUTHORIZED",
          "public /api/orders without token -> 401 UNAUTHORIZED")
    status, body = http_json("GET", "/api/orders", token="demo-customer-lin-token")
    check(status == 401 and isinstance(body, dict) and body.get("code") == "INVALID_TOKEN",
          "legacy fixed demo bearer token is rejected")

    status, orders = http_json("GET", "/api/orders", token=CUSTOMER_LIN_TOKEN)
    check(status == 200 and {item["id"] for item in orders} == {1001, 1002},
          "customer_lin sees only own orders 1001 and 1002")

    status, body = http_json("GET", "/api/orders/1003", token=CUSTOMER_LIN_TOKEN)
    check(status == 403 and body.get("code") == "ORDER_ACCESS_DENIED",
          "cross-customer order access is rejected")

    status, slots = http_json("GET", "/api/orders/1001/available-slots", token=CUSTOMER_LIN_TOKEN)
    slot_ids = {item["id"] for item in slots} if status == 200 else set()
    check(status == 200 and 5004 in slot_ids and 5099 not in slot_ids and all(
        item["status"] == "AVAILABLE" for item in slots),
          "customer gets future available slots including 5004 and not expired 5099")

    # 1. MCP without actor header -> structured error; no data leak
    async with client_for(None) as anonymous:
        payload = await call_tool(anonymous, "list_my_orders")
        expect_tool_error(payload, "UNAUTHENTICATED", "MCP tool without actor header is rejected")

    # 2. Another customer cannot read customer_lin's order through MCP
    async with client_for(2) as zhou:
        payload = await call_tool(zhou, "list_my_orders")
        data = payload.get("data")
        check(payload.get("ok") is True and {item["id"] for item in data} == {1003},
              "customer_zhou MCP sees only own order 1003")
        payload = await call_tool(zhou, "get_order_detail", {"order_id": 1001})
        expect_tool_error(payload, "ORDER_ACCESS_DENIED", "MCP tool rejects cross-customer order access")

    # 3. Main customer flow through MCP tools (no LLM involved)
    async with client_for(1) as lin:
        payload = await call_tool(lin, "list_my_orders")
        orders = payload.get("data") or []
        check(payload.get("ok") is True and {item["id"] for item in orders} == {1001, 1002},
              "MCP list_my_orders returns customer_lin's orders")

        payload = await call_tool(lin, "get_order_detail", {"order_id": 1001})
        order = payload.get("data") or {}
        appointment = order.get("appointment") or {}
        check(payload.get("ok") is True and order.get("id") == 1001
              and appointment.get("slotId") == 5001 and appointment.get("status") == "SCHEDULED",
              "MCP get_order_detail shows the original appointment (slot 5001)")

        payload = await call_tool(lin, "list_available_slots", {"order_id": 1001})
        available = payload.get("data") or []
        available_ids = {item["id"] for item in available}
        check(payload.get("ok") is True and 5004 in available_ids and 5099 not in available_ids and all(
            item["status"] == "AVAILABLE" for item in available),
            "MCP list_available_slots returns 5004 but never expired 5099")

        payload = await call_tool(lin, "prepare_reschedule", {"order_id": 1001, "new_slot_id": 5101})
        expect_tool_error(payload, "SLOT_SERVICE_MISMATCH",
                          "slot for another service is rejected")

        payload = await call_tool(lin, "prepare_reschedule", {"order_id": 1001, "new_slot_id": 5001})
        expect_tool_error(payload, "SLOT_UNAVAILABLE", "booking an already booked slot is rejected")

        payload = await call_tool(lin, "prepare_reschedule", {"order_id": 1001, "new_slot_id": 5099})
        expect_tool_error(payload, "SLOT_EXPIRED", "prepare_reschedule rejects a slot that has already started")

        payload = await call_tool(lin, "prepare_reschedule", {"order_id": 1001, "new_slot_id": 5004})
        confirmation = payload.get("data") or {}
        confirmation_id = confirmation.get("id")
        check(payload.get("ok") is True and confirmation.get("status") == "PENDING"
              and isinstance(confirmation_id, str) and "确认后才会生效" in confirmation.get("summary", ""),
              "prepare_reschedule creates a PENDING confirmation with a human-readable summary")

        # Attempt to execute before confirmation: must fail and not change anything.
        early_key = "m2-e2e-early-" + confirmation_id[:8]
        payload = await call_tool(lin, "reschedule_appointment", {
            "order_id": 1001,
            "new_slot_id": 5004,
            "confirmation_id": confirmation_id,
            "idempotency_key": early_key,
        })
        expect_tool_error(payload, "CONFIRMATION_NOT_CONFIRMED",
                          "reschedule before customer confirmation is rejected")

        payload = await call_tool(lin, "get_order_detail", {"order_id": 1001})
        check((payload.get("data") or {}).get("appointment", {}).get("slotId") == 5001,
              "failed pre-confirmation attempt did not change the appointment")

        # Another customer cannot confirm Lin's confirmation (public API ownership check).
        status, body = http_json("POST", f"/api/confirmations/{confirmation_id}/confirm",
                                 token=CUSTOMER_ZHOU_TOKEN)
        check(status == 403 and body.get("code") == "CONFIRMATION_ACCESS_DENIED",
              "another customer cannot confirm someone else's confirmation")

        status, confirmed = http_json("POST", f"/api/confirmations/{confirmation_id}/confirm",
                                      token=CUSTOMER_LIN_TOKEN)
        check(status == 200 and confirmed.get("status") == "CONFIRMED"
              and confirmed.get("confirmedAt") is not None,
              "customer explicitly confirms the prepared reschedule via the public API")

        idem_key = "m2-e2e-reschedule-0001"
        arguments = {
            "order_id": 1001,
            "new_slot_id": 5004,
            "confirmation_id": confirmation_id,
            "idempotency_key": idem_key,
        }
        payload = await call_tool(lin, "reschedule_appointment", arguments)
        result = payload.get("data") or {}
        new_appointment = result.get("appointment") or {}
        previous = result.get("previousAppointment") or {}
        check(payload.get("ok") is True and result.get("idempotentReplay") is False
              and new_appointment.get("slotId") == 5004 and new_appointment.get("technicianName") == "李阿姨"
              and previous.get("slotId") == 5001,
              "confirmed reschedule executes through MCP and moves slot 5001 -> 5004")

        payload = await call_tool(lin, "reschedule_appointment", arguments)
        replayed = payload.get("data") or {}
        check(payload.get("ok") is True and replayed.get("idempotentReplay") is True
              and (replayed.get("appointment") or {}).get("slotId") == 5004
              and replayed.get("message") == result.get("message"),
              "repeating with the same idempotency key replays the original result without re-executing")

        payload = await call_tool(lin, "reschedule_appointment", {
            "order_id": 1001,
            "new_slot_id": 5004,
            "confirmation_id": confirmation_id,
            "idempotency_key": "m2-e2e-reschedule-0002",
        })
        expect_tool_error(payload, "CONFIRMATION_ALREADY_USED",
                          "a consumed confirmation cannot be reused with a new idempotency key")

        payload = await call_tool(lin, "reschedule_appointment", {
            "order_id": 1001,
            "new_slot_id": 5002,
            "confirmation_id": confirmation_id,
            "idempotency_key": idem_key,
        })
        expect_tool_error(payload, "IDEMPOTENCY_KEY_REUSED",
                          "an idempotency key cannot be reused for a different request")

        payload = await call_tool(lin, "list_available_slots", {"order_id": 1001})
        updated_ids = {item["id"] for item in (payload.get("data") or [])}
        check(payload.get("ok") is True and 5001 in updated_ids and 5004 not in updated_ids,
              "after reschedule the old slot is available again and the new slot is booked")

        payload = await call_tool(lin, "get_order_detail", {"order_id": 1001})
        updated_appointment = (payload.get("data") or {}).get("appointment") or {}
        check(payload.get("ok") is True and updated_appointment.get("slotId") == 5004
              and updated_appointment.get("status") == "SCHEDULED",
              "order detail reflects the new appointment")

        payload = await call_tool(lin, "create_ticket", {
            "order_id": 1001,
            "ticket_type": "RESCHEDULE",
            "summary": "客户将日常保洁预约改期",
            "details": f"改约成功：slot 5001 -> 5004；confirmationId={confirmation_id}",
        })
        ticket_detail = payload.get("data") or {}
        ticket = ticket_detail.get("ticket") or {}
        ticket_id = ticket.get("id")
        check(payload.get("ok") is True and isinstance(ticket_id, int)
              and ticket.get("status") == "OPEN" and ticket.get("type") == "RESCHEDULE"
              and ticket.get("priority") == "MEDIUM"
              and len(ticket_detail.get("events") or []) == 1,
              "MCP create_ticket creates an OPEN ticket with a CREATED event")

        payload = await call_tool(lin, "list_my_tickets", {"status": "OPEN"})
        items = (payload.get("data") or {}).get("items") or []
        check(payload.get("ok") is True and any(item["id"] == ticket_id for item in items),
              "MCP list_my_tickets returns the newly created ticket")

        payload = await call_tool(lin, "get_ticket_detail", {"ticket_id": ticket_id})
        check(payload.get("ok") is True and (payload.get("data") or {}).get("ticket", {}).get("id") == ticket_id,
              "MCP get_ticket_detail returns the ticket timeline")

    # 4. Human agent workflow through public API
    status, page = http_json("GET", "/api/tickets", token=AGENT_CHEN_TOKEN)
    check(status == 200 and any(item["id"] == ticket_id for item in page.get("items", [])),
          "human agent can list the customer's new ticket")

    status, body = http_json("GET", f"/api/tickets/{ticket_id}", token=CUSTOMER_ZHOU_TOKEN)
    check(status == 403 and body.get("code") == "TICKET_ACCESS_DENIED",
          "another customer cannot read this ticket")

    status, body = http_json("POST", f"/api/tickets/{ticket_id}/claim", token=CUSTOMER_LIN_TOKEN)
    check(status == 403 and body.get("code") == "AGENT_ONLY",
          "customer cannot perform agent-only claim action")

    status, claimed = http_json("POST", f"/api/tickets/{ticket_id}/claim", token=AGENT_CHEN_TOKEN)
    check(status == 200 and claimed.get("ticket", {}).get("status") == "IN_PROGRESS"
          and claimed.get("ticket", {}).get("assigneeId") == 3
          and any(event.get("eventType") == "ASSIGNED" for event in claimed.get("events", [])),
          "agent claims ticket -> IN_PROGRESS, assignee set, ASSIGNED event recorded")

    status, noted = http_json("POST", f"/api/tickets/{ticket_id}/notes", token=AGENT_CHEN_TOKEN,
                              body={"content": "已核对订单与改约记录，客户确认无误。"})
    check(status == 200 and any(event.get("eventType") == "NOTE_ADDED" for event in noted.get("events", [])),
          "agent adds an internal note -> NOTE_ADDED event recorded")

    status, resolved = http_json("PATCH", f"/api/tickets/{ticket_id}/status", token=AGENT_CHEN_TOKEN,
                                 body={"status": "RESOLVED", "note": "改约已完成"})
    check(status == 200 and resolved.get("ticket", {}).get("status") == "RESOLVED",
          "agent resolves ticket")

    status, closed = http_json("PATCH", f"/api/tickets/{ticket_id}/status", token=AGENT_CHEN_TOKEN,
                               body={"status": "CLOSED"})
    check(status == 200 and closed.get("ticket", {}).get("status") == "CLOSED",
          "agent closes resolved ticket")

    status, body = http_json("PATCH", f"/api/tickets/{ticket_id}/status", token=AGENT_CHEN_TOKEN,
                             body={"status": "IN_PROGRESS"})
    check(status == 409 and body.get("code") == "INVALID_TICKET_TRANSITION",
          "closed ticket cannot transition back to IN_PROGRESS")


def main() -> int:
    global API_BASE, MCP_URL, CUSTOMER_LIN_TOKEN, CUSTOMER_ZHOU_TOKEN, AGENT_CHEN_TOKEN
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-base", default="http://127.0.0.1:18080")
    parser.add_argument("--mcp-url", default="http://127.0.0.1:8765/mcp")
    args = parser.parse_args()
    API_BASE = args.api_base.rstrip("/")
    MCP_URL = args.mcp_url
    try:
        CUSTOMER_LIN_TOKEN = login("customer_lin")
        CUSTOMER_ZHOU_TOKEN = login("customer_zhou")
        AGENT_CHEN_TOKEN = login("agent_chen")
        asyncio.run(run_flow())
    except Exception as exc:
        print(f"\n[FAIL] {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    print(f"\nM2 E2E PASSED: {checks} checks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
