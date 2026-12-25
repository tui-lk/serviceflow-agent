package com.serviceflow.agent;

import java.time.LocalDateTime;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceflow.confirmation.RescheduleConfirmation;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RescheduleArgumentsGuardTest {

	private final ObjectMapper objectMapper = new ObjectMapper();
	private final RescheduleConfirmation active = new RescheduleConfirmation("conf-1", 1L, 1001L,
			5001L, 5004L, "summary", "CONFIRMED", LocalDateTime.now(), LocalDateTime.now().plusMinutes(10),
			LocalDateTime.now(), null);

	@Test
	void correctConfirmedArgumentsAreAllowedAndIdempotencyKeyIsPinned() throws Exception {
		RescheduleArgumentsGuard.Decision decision = RescheduleArgumentsGuard.check(
				"{\"order_id\":1001,\"new_slot_id\":5004,\"confirmation_id\":\"conf-1\",\"idempotency_key\":\"model-key\"}",
				this.active, this.objectMapper);

		assertTrue(decision.allowed());
		assertTrue(decision.pinnedArgumentsJson().contains("\"idempotency_key\":\"conv-conf-1\""));
		assertFalse(decision.pinnedArgumentsJson().contains("model-key"));
	}

	@Test
	void differentSlotOrOrderIsRejected() {
		RescheduleArgumentsGuard.Decision wrongSlot = RescheduleArgumentsGuard.check(
				"{\"order_id\":1001,\"new_slot_id\":5002,\"confirmation_id\":\"conf-1\"}",
				this.active, this.objectMapper);
		RescheduleArgumentsGuard.Decision wrongOrder = RescheduleArgumentsGuard.check(
				"{\"order_id\":1002,\"new_slot_id\":5004,\"confirmation_id\":\"conf-1\"}",
				this.active, this.objectMapper);

		assertEquals("CONFIRMATION_MISMATCH", wrongSlot.errorCode());
		assertEquals("CONFIRMATION_MISMATCH", wrongOrder.errorCode());
		assertFalse(wrongSlot.allowed());
		assertFalse(wrongOrder.allowed());
	}

	@Test
	void otherConfirmationOrMissingFieldsAreRejected() {
		RescheduleArgumentsGuard.Decision otherConfirmation = RescheduleArgumentsGuard.check(
				"{\"order_id\":1001,\"new_slot_id\":5004,\"confirmation_id\":\"conf-2\"}",
				this.active, this.objectMapper);
		RescheduleArgumentsGuard.Decision missingFields = RescheduleArgumentsGuard.check(
				"{\"confirmation_id\":\"conf-1\"}", this.active, this.objectMapper);
		RescheduleArgumentsGuard.Decision invalidJson = RescheduleArgumentsGuard.check(
				"not-json", this.active, this.objectMapper);

		assertEquals("CONFIRMATION_MISMATCH", otherConfirmation.errorCode());
		assertEquals("INVALID_TOOL_ARGUMENTS", missingFields.errorCode());
		assertEquals("INVALID_TOOL_ARGUMENTS", invalidJson.errorCode());
	}

}
