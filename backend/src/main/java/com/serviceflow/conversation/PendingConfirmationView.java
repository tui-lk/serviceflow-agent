package com.serviceflow.conversation;

import java.time.LocalDateTime;

public record PendingConfirmationView(
		String id,
		long orderId,
		long newSlotId,
		String status,
		String summary,
		LocalDateTime expiresAt,
		boolean expired) {

}
