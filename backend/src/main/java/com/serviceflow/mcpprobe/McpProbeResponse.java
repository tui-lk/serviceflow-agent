package com.serviceflow.mcpprobe;

import java.util.List;

public record McpProbeResponse(
		boolean ok,
		String serverKey,
		String serverUrl,
		boolean modernProtocol,
		List<ToolInfo> tools,
		String requestedTool,
		String arguments,
		boolean toolIsError,
		String resultText) {

	public record ToolInfo(String name, String description) {
	}

}
