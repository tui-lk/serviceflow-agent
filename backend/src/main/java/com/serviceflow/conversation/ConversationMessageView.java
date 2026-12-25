package com.serviceflow.conversation;

import java.time.LocalDateTime;

public record ConversationMessageView(long id, String role, String content, LocalDateTime createdAt) {

}
