package com.serviceflow.mcpprobe;

import java.time.Duration;
import java.util.List;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.langchain4j.agent.tool.ToolExecutionRequest;
import dev.langchain4j.agent.tool.ToolSpecification;
import dev.langchain4j.mcp.client.DefaultMcpClient;
import dev.langchain4j.mcp.client.McpClient;
import dev.langchain4j.mcp.client.transport.McpTransport;
import dev.langchain4j.mcp.client.transport.http.StreamableHttpMcpTransport;
import dev.langchain4j.service.tool.ToolExecutionResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * M1 technical probe: discover and call the {@code ping} tool exposed by the
 * Python FastMCP server. Each probe uses a short-lived MCP client so that a
 * server restart never leaves a stale connection behind. The production
 * lifecycle will be revisited when the real agent is introduced in M3.
 */
@Service
public class McpProbeService {

	private static final String SERVER_KEY = "serviceflow-tools";
	private static final String PROBE_TOOL = "ping";

	private final String serverUrl;
	private final ObjectMapper objectMapper = new ObjectMapper();

	public McpProbeService(
			@Value("${serviceflow.mcp.url:http://127.0.0.1:8765/mcp}") String serverUrl) {
		this.serverUrl = serverUrl;
	}

	public McpProbeResponse probe(String message) {
		if (message == null || message.isBlank() || message.length() > 200) {
			throw new IllegalArgumentException("message must contain 1 to 200 characters");
		}

		String arguments = buildPingArguments(message);
		McpTransport transport = StreamableHttpMcpTransport.builder()
				.url(serverUrl)
				.timeout(Duration.ofSeconds(5))
				.setHttpVersion1_1()
				.build();

		try (McpClient client = new DefaultMcpClient.Builder()
				.key(SERVER_KEY)
				.transport(transport)
				.initializationTimeout(Duration.ofSeconds(15))
				.toolExecutionTimeout(Duration.ofSeconds(15))
				.build()) {
			List<ToolSpecification> specifications = client.listTools();
			List<McpProbeResponse.ToolInfo> tools = specifications.stream()
					.map(tool -> new McpProbeResponse.ToolInfo(tool.name(), tool.description()))
					.toList();

			ToolExecutionRequest request = ToolExecutionRequest.builder()
					.id("m1-probe-1")
					.name(PROBE_TOOL)
					.arguments(arguments)
					.build();
			ToolExecutionResult result = client.executeTool(request);
			boolean modernProtocol = client instanceof DefaultMcpClient defaultClient
					&& defaultClient.isModernProtocol();

			return new McpProbeResponse(true, SERVER_KEY, serverUrl, modernProtocol, tools,
					request.name(), arguments, result.isError(), result.resultText());
		}
		catch (Exception ex) {
			throw new McpProbeException("MCP probe failed: " + ex.getClass().getSimpleName()
					+ ": " + ex.getMessage(), ex);
		}
	}

	private String buildPingArguments(String message) {
		ObjectNode arguments = objectMapper.createObjectNode();
		arguments.put("message", message);
		try {
			return objectMapper.writeValueAsString(arguments);
		}
		catch (Exception ex) {
			throw new IllegalStateException("Could not serialize ping arguments", ex);
		}
	}

}
