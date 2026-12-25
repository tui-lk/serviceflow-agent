package com.serviceflow.conversation;

import java.util.List;
import java.util.concurrent.ExecutorService;

import com.serviceflow.agent.AgentProgressEvent;
import com.serviceflow.auth.AuthInterceptor;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/conversations")
public class ConversationController {

	private static final Logger log = LoggerFactory.getLogger(ConversationController.class);

	private final ConversationService conversationService;
	private final ExecutorService sseExecutor;

	public ConversationController(ConversationService conversationService,
			@Qualifier("sseExecutor") ExecutorService sseExecutor) {
		this.conversationService = conversationService;
		this.sseExecutor = sseExecutor;
	}

	@PostMapping
	public ResponseEntity<ConversationView> create(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user) {
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(this.conversationService.createConversation(user));
	}

	@GetMapping
	public List<ConversationView> list(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user) {
		return this.conversationService.listConversations(user);
	}

	@GetMapping("/{conversationId}/messages")
	public ConversationHistory history(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String conversationId) {
		return this.conversationService.getHistory(user, conversationId);
	}

	@PostMapping("/{conversationId}/messages")
	public ChatReply sendMessage(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String conversationId,
			@Valid @RequestBody SendMessageRequest request) {
		return this.conversationService.sendMessage(user, conversationId, request.content());
	}

	/**
	 * Same Agent turn as POST /messages, streamed as Server-Sent Events:
	 * status -> (status|tool_started|tool_finished)* -> done Reply, or error.
	 */
	@PostMapping(value = "/{conversationId}/messages/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	public SseEmitter streamMessage(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String conversationId,
			@Valid @RequestBody SendMessageRequest request) {
		SseEmitter emitter = new SseEmitter(180_000L);
		this.sseExecutor.execute(() -> {
			try {
				send(emitter, "status", AgentProgressEvent.status("已收到消息，正在开始处理…"));
				ChatReply reply = this.conversationService.sendMessage(user, conversationId, request.content(),
						event -> send(emitter, "status", event));
				send(emitter, "done", reply);
				emitter.complete();
			}
			catch (ApiException ex) {
				sendErrorAndComplete(emitter, new SseError(ex.code(), ex.getMessage(), ex.status().value()));
			}
			catch (Exception ex) {
				log.error("Streaming agent turn failed", ex);
				sendErrorAndComplete(emitter, new SseError("AGENT_EXECUTION_FAILED",
						"The agent could not complete the request. Please try again later.", 502));
			}
		});
		return emitter;
	}

	private void send(SseEmitter emitter, String eventName, Object payload) {
		try {
			emitter.send(SseEmitter.event().name(eventName).data(payload, MediaType.APPLICATION_JSON));
		}
		catch (Exception ex) {
			// The client may have navigated away or switched identity and aborted the fetch.
			log.debug("SSE client disconnected while sending {}: {}", eventName, ex.getClass().getSimpleName());
		}
	}

	private void sendErrorAndComplete(SseEmitter emitter, SseError error) {
		send(emitter, "error", error);
		emitter.complete();
	}

	public record SseError(String code, String message, int status) {

	}

	@PostMapping("/{conversationId}/confirmations/{confirmationId}/confirm")
	public ChatReply confirmReschedule(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String conversationId,
			@PathVariable String confirmationId) {
		return this.conversationService.confirmReschedule(user, conversationId, confirmationId);
	}

}
