package com.serviceflow.agent;

/**
 * Lightweight progress event for SSE consumers. It never contains tool arguments or raw model output;
 * the final answer is delivered separately as the done event.
 */
public record AgentProgressEvent(
		String type,
		String message,
		String toolName,
		Boolean success,
		Long durationMs) {

	public static AgentProgressEvent status(String message) {
		return new AgentProgressEvent("STATUS", message, null, null, null);
	}

	public static AgentProgressEvent toolStarted(String toolName) {
		return new AgentProgressEvent("TOOL_STARTED", "正在调用工具：" + toolName, toolName, null, null);
	}

	public static AgentProgressEvent toolFinished(String toolName, boolean success, long durationMs) {
		return new AgentProgressEvent("TOOL_FINISHED", success ? "工具调用完成：" + toolName : "工具返回错误：" + toolName,
				toolName, success, durationMs);
	}

}
