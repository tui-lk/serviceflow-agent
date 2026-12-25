package com.serviceflow.confirmation;

import java.time.LocalDateTime;

public record RescheduleConfirmation(
		String id,
		long customerId,
		long orderId,
		long oldSlotId,
		long newSlotId,
		String summary,
		String status,
		LocalDateTime createdAt,
		LocalDateTime expiresAt,
		LocalDateTime confirmedAt,
		LocalDateTime consumedAt) {

}
