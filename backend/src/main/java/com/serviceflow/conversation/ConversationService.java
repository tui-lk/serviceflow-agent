package com.serviceflow.conversation;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import com.serviceflow.agent.AgentEngine;
import com.serviceflow.agent.AgentProgressEvent;
import com.serviceflow.agent.AgentRunRecord;
import com.serviceflow.agent.AgentTraceRepository;
import com.serviceflow.agent.AgentTurnResult;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import com.serviceflow.confirmation.RescheduleConfirmation;
import com.serviceflow.confirmation.RescheduleService;
import com.serviceflow.redis.RateLimitService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ConversationService {

	private final ConversationRepository conversations;
	private final RescheduleService rescheduleService;
	private final AgentEngine agentEngine;
	private final AgentTraceRepository agentTraces;
	private final RateLimitService rateLimitService;
	private final int chatLimitPerMinute;

	public ConversationService(ConversationRepository conversations, RescheduleService rescheduleService,
			AgentEngine agentEngine, AgentTraceRepository agentTraces, RateLimitService rateLimitService,
			@Value("${serviceflow.rate-limit.chat-per-minute:60}") int chatLimitPerMinute) {
		this.conversations = conversations;
		this.rescheduleService = rescheduleService;
		this.agentEngine = agentEngine;
		this.agentTraces = agentTraces;
		this.rateLimitService = rateLimitService;
		this.chatLimitPerMinute = chatLimitPerMinute;
	}

	public ConversationView createConversation(AuthUser actor) {
		requireCustomer(actor);
		String id = UUID.randomUUID().toString();
		this.conversations.insert(id, actor.id());
		return toView(requireOwned(actor, id));
	}

	public List<ConversationView> listConversations(AuthUser actor) {
		requireCustomer(actor);
		return this.conversations.findByCustomerId(actor.id()).stream().map(this::toView).toList();
	}

	public ConversationHistory getHistory(AuthUser actor, String conversationId) {
		requireCustomer(actor);
		requireOwned(actor, conversationId);
		List<ConversationMessageView> messages = this.conversations.findMessages(conversationId).stream()
				.map(message -> new ConversationMessageView(message.id(), message.role(), message.content(),
						message.createdAt()))
				.toList();
		AgentRunRecord latestRun = this.agentTraces.findLatestByConversationId(conversationId).orElse(null);
		return new ConversationHistory(
				conversationId,
				messages,
				currentPendingConfirmation(conversationId),
				latestRun == null ? null : latestRun.traceId(),
				this.agentTraces.findLatestHandoffTicketId(conversationId).orElse(null));
	}

	public ChatReply sendMessage(AuthUser actor, String conversationId, String content) {
		return sendMessage(actor, conversationId, content, null);
	}

	public ChatReply sendMessage(AuthUser actor, String conversationId, String content,
			Consumer<AgentProgressEvent> progressListener) {
		requireCustomer(actor);
		requireOwned(actor, conversationId);
		String trimmed = (content == null) ? "" : content.trim();
		if (trimmed.isEmpty()) {
			throw ApiException.badRequest("EMPTY_MESSAGE", "Message content must not be blank");
		}
		requireChatRateLimit(actor);
		this.conversations.insertMessage(conversationId, "USER", trimmed);
		AgentTurnResult turn = this.agentEngine.runTurn(actor, conversationId, "MESSAGE", progressListener);
		this.conversations.insertMessage(conversationId, "ASSISTANT", turn.finalText());
		return buildReply(conversationId, turn);
	}

	public ChatReply confirmReschedule(AuthUser actor, String conversationId, String confirmationId) {
		return confirmReschedule(actor, conversationId, confirmationId, null);
	}

	public ChatReply confirmReschedule(AuthUser actor, String conversationId, String confirmationId,
			Consumer<AgentProgressEvent> progressListener) {
		requireCustomer(actor);
		requireOwned(actor, conversationId);
		if (!this.conversations.isConfirmationLinked(conversationId, confirmationId)) {
			throw ApiException.notFound("CONFIRMATION_NOT_IN_CONVERSATION",
					"This confirmation does not belong to the conversation");
		}
		requireChatRateLimit(actor);
		this.rescheduleService.confirm(actor.id(), confirmationId);
		this.conversations.insertMessage(conversationId, "USER", "我已确认按上述方案改约。");
		AgentTurnResult turn = this.agentEngine.runTurn(actor, conversationId, "CONFIRMATION",
				progressListener);
		this.conversations.insertMessage(conversationId, "ASSISTANT", turn.finalText());
		return buildReply(conversationId, turn);
	}

	private ChatReply buildReply(String conversationId, AgentTurnResult turn) {
		return new ChatReply(conversationId, turn.traceId(), turn.finalText(),
				currentPendingConfirmation(conversationId),
				turn.handoffTicketId());
	}

	private PendingConfirmationView currentPendingConfirmation(String conversationId) {
		RescheduleConfirmation latest = this.conversations.findLatestPendingOrConfirmed(conversationId)
				.orElse(null);
		if (latest == null) {
			return null;
		}
		boolean expired = latest.expiresAt() != null && latest.expiresAt().isBefore(LocalDateTime.now());
		return new PendingConfirmationView(latest.id(), latest.orderId(), latest.newSlotId(),
				latest.status(), latest.summary(), latest.expiresAt(), expired);
	}

	private ConversationRecord requireOwned(AuthUser actor, String conversationId) {
		ConversationRecord conversation = this.conversations.findById(conversationId)
				.orElseThrow(() -> ApiException.notFound("CONVERSATION_NOT_FOUND", "Conversation not found"));
		if (conversation.customerId() != actor.id()) {
			throw ApiException.forbidden("CONVERSATION_ACCESS_DENIED",
					"You do not have access to this conversation");
		}
		return conversation;
	}

	private void requireCustomer(AuthUser actor) {
		if (!actor.isCustomer()) {
			throw ApiException.forbidden("CUSTOMER_ONLY", "Conversations are available to customers only");
		}
	}

	private void requireChatRateLimit(AuthUser actor) {
		if (!this.rateLimitService.tryAcquire("chat:" + actor.id(), this.chatLimitPerMinute,
				Duration.ofMinutes(1))) {
			throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
					"Too many chat actions; retry later");
		}
	}

	private ConversationView toView(ConversationRecord conversation) {
		return new ConversationView(conversation.id(), conversation.createdAt(), conversation.updatedAt());
	}

}
