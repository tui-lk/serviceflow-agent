package com.serviceflow.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.serviceflow.confirmation.RescheduleConfirmation;

/**
 * Deterministic guard for model-generated arguments of reschedule_appointment.
 * The model may only reference the already-confirmed action; the idempotency
 * key is pinned by the host to "conv-" + confirmationId.
 */
public final class RescheduleArgumentsGuard {

	private RescheduleArgumentsGuard() {
	}

	public static Decision check(String rawArguments, RescheduleConfirmation active,
			ObjectMapper objectMapper) {
		try {
			JsonNode args = objectMapper.readTree(rawArguments == null ? "{}" : rawArguments);
			if (args == null || !args.isObject()) {
				return Decision.deny("INVALID_TOOL_ARGUMENTS", "reschedule arguments must be a JSON object");
			}
			Long orderId = longArg(args, "order_id");
			Long newSlotId = longArg(args, "new_slot_id");
			String confirmationId = textArg(args, "confirmation_id");
			if (orderId == null || newSlotId == null || confirmationId == null) {
				return Decision.deny("INVALID_TOOL_ARGUMENTS",
						"order_id, new_slot_id and confirmation_id are required");
			}
			if (!active.id().equals(confirmationId) || orderId.longValue() != active.orderId()
					|| newSlotId.longValue() != active.newSlotId()) {
				return Decision.deny("CONFIRMATION_MISMATCH",
						"工具参数与客户已确认的方案不一致，不能执行。");
			}
			ObjectNode pinned = (ObjectNode) args.deepCopy();
			pinned.put("idempotency_key", "conv-" + active.id());
			return new Decision(true, objectMapper.writeValueAsString(pinned), null, null);
		}
		catch (Exception ex) {
			return Decision.deny("INVALID_TOOL_ARGUMENTS", "reschedule arguments must be valid JSON");
		}
	}

	private static Long longArg(JsonNode node, String field) {
		if (!node.isObject() || !node.has(field)) {
			return null;
		}
		JsonNode value = node.get(field);
		if (value.isIntegralNumber()) {
			return value.asLong();
		}
		if (value.isTextual()) {
			try {
				return Long.parseLong(value.asText().trim());
			}
			catch (NumberFormatException ignored) {
				return null;
			}
		}
		return null;
	}

	private static String textArg(JsonNode node, String field) {
		if (!node.isObject() || !node.hasNonNull(field)) {
			return null;
		}
		JsonNode value = node.get(field);
		return value.isTextual() ? value.asText() : null;
	}

	public record Decision(boolean allowed, String pinnedArgumentsJson, String errorCode,
			String errorMessage) {

		static Decision deny(String code, String message) {
			return new Decision(false, null, code, message);
		}

	}

}
