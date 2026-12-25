package com.serviceflow.agent;

import java.time.LocalDateTime;

public record AgentStepRecord(
		long id,
		long runId,
		int stepNo,
		String stepType,
		String toolName,
		String argumentsJson,
		String content,
		String resultText,
		Boolean isError,
		Long durationMs,
		Integer promptTokens,
		Integer completionTokens,
		LocalDateTime createdAt) {

}
