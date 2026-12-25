package com.serviceflow.conversation;

import java.util.List;

public record ConversationHistory(
		String conversationId,
		List<ConversationMessageView> messages,
		PendingConfirmationView pendingConfirmation,
		String lastTraceId,
		Long handoffTicketId) {

}
