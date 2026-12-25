package com.serviceflow.conversation;

public record ChatReply(
		String conversationId,
		String traceId,
		String reply,
		PendingConfirmationView pendingConfirmation,
		Long handoffTicketId) {

}
