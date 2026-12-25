package com.serviceflow.ticket;

import java.time.LocalDateTime;

public record TicketEventRecord(
		long id,
		long ticketId,
		String eventType,
		Long actorUserId,
		String actorRole,
		String content,
		String metadataJson,
		LocalDateTime createdAt) {

}
