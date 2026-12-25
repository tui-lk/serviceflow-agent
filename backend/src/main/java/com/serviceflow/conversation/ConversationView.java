package com.serviceflow.conversation;

import java.time.LocalDateTime;

public record ConversationView(String conversationId, LocalDateTime createdAt, LocalDateTime updatedAt) {

}
