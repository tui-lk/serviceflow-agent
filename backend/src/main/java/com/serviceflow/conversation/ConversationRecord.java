package com.serviceflow.conversation;

import java.time.LocalDateTime;

public record ConversationRecord(String id, long customerId, LocalDateTime createdAt, LocalDateTime updatedAt) {

}
