package com.serviceflow.conversation;

import java.time.LocalDateTime;

public record ConversationMessageRecord(
		long id,
		String conversationId,
		String role,
		String content,
		LocalDateTime createdAt) {

}
