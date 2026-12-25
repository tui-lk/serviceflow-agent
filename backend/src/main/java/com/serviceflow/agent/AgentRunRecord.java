package com.serviceflow.agent;

import java.time.LocalDateTime;

public record AgentRunRecord(
		long id,
		String traceId,
		String conversationId,
		long customerId,
		String triggerType,
		String modelName,
		String status,
		LocalDateTime startedAt,
		LocalDateTime finishedAt,
		Long latencyMs,
		Integer promptTokens,
		Integer completionTokens,
		Integer totalTokens,
		String finishReason,
		Long handoffTicketId,
		String errorCode,
		String errorMessage) {

}
