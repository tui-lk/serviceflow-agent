package com.serviceflow.agent;

import java.time.Duration;
import java.util.Map;

import com.serviceflow.common.ApiException;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.openai.OpenAiChatModel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Creates the DeepSeek chat model lazily so the rest of the application
 * (tickets, MCP tools, M2 flows) can start and run without a model API key.
 */
@Component
public class AgentModelFactory {

	private static final Logger log = LoggerFactory.getLogger(AgentModelFactory.class);

	private final String apiKey;
	private final String baseUrl;
	private final String modelName;
	private final double temperature;
	private final boolean disableThinking;
	private final long timeoutSeconds;
	private volatile ChatModel chatModel;

	public AgentModelFactory(
			@Value("${serviceflow.agent.api-key:}") String apiKey,
			@Value("${serviceflow.agent.base-url:https://api.deepseek.com}") String baseUrl,
			@Value("${serviceflow.agent.model:deepseek-flash}") String modelName,
			@Value("${serviceflow.agent.temperature:0.1}") double temperature,
			@Value("${serviceflow.agent.disable-thinking:true}") boolean disableThinking,
			@Value("${serviceflow.agent.timeout-seconds:60}") long timeoutSeconds) {
		this.apiKey = apiKey;
		this.baseUrl = baseUrl;
		this.modelName = modelName;
		this.temperature = temperature;
		this.disableThinking = disableThinking;
		this.timeoutSeconds = timeoutSeconds;
	}

	public boolean isConfigured() {
		return this.apiKey != null && !this.apiKey.isBlank();
	}

	public String modelName() {
		return this.modelName;
	}

	public ChatModel getOrThrow() {
		if (!isConfigured()) {
			throw ApiException.serviceUnavailable("MODEL_NOT_CONFIGURED",
					"DeepSeek API key is not configured. Set the DEEPSEEK_API_KEY environment variable and restart the backend.");
		}
		ChatModel model = this.chatModel;
		if (model == null) {
			synchronized (this) {
				model = this.chatModel;
				if (model == null) {
					model = buildModel();
					this.chatModel = model;
				}
			}
		}
		return model;
	}

	private ChatModel buildModel() {
		OpenAiChatModel.OpenAiChatModelBuilder builder = OpenAiChatModel.builder()
				.baseUrl(this.baseUrl)
				.apiKey(this.apiKey)
				.modelName(this.modelName)
				.temperature(this.temperature)
				.timeout(Duration.ofSeconds(this.timeoutSeconds))
				.maxRetries(1)
				.logRequests(false)
				.logResponses(false);
		if (this.disableThinking) {
			// DeepSeek-specific flag: skip the slower reasoning pass for this
			// tool-oriented support agent. Verified with a real tool-call probe.
			builder.customParameters(Map.of("thinking", Map.of("type", "disabled")));
		}
		log.info("Building DeepSeek chat model: model={}, baseUrl={}, thinkingDisabled={}, timeoutSeconds={}",
				this.modelName, this.baseUrl, this.disableThinking, this.timeoutSeconds);
		return builder.build();
	}

}
