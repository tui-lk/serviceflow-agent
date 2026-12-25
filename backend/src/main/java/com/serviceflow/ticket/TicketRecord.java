package com.serviceflow.ticket;

import java.time.LocalDateTime;

public record TicketRecord(
		long id,
		long customerId,
		Long orderId,
		String type,
		String status,
		String priority,
		String summary,
		String details,
		Long assigneeId,
		LocalDateTime createdAt,
		LocalDateTime updatedAt) {

}
