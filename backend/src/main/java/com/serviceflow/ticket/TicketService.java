package com.serviceflow.ticket;

import java.util.List;
import java.util.Locale;
import java.util.ArrayList;
import java.util.Comparator;

import com.serviceflow.auth.AuthUser;
import com.serviceflow.business.BusinessRepository;
import com.serviceflow.business.OrderSummary;
import com.serviceflow.common.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TicketService {

	private final TicketRepository ticketRepository;
	private final BusinessRepository businessRepository;

	public TicketService(TicketRepository ticketRepository, BusinessRepository businessRepository) {
		this.ticketRepository = ticketRepository;
		this.businessRepository = businessRepository;
	}

	@Transactional
	public TicketDetail createTicket(long customerId, String actorRole, CreateTicketRequest request) {
		if (!AuthUser.CUSTOMER.equals(actorRole)) {
			throw ApiException.forbidden("CUSTOMER_ONLY", "Only a customer can create a customer ticket");
		}
		if (request.orderId() != null) {
			OrderSummary order = this.businessRepository.findOrderBaseById(request.orderId())
					.orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND",
							"Order not found: " + request.orderId()));
			if (order.customerId() != customerId) {
				throw ApiException.forbidden("ORDER_ACCESS_DENIED", "You do not have access to this order");
			}
		}

		TicketType type = parseType(request.type());
		TicketPriority priority = parsePriorityOrDefault(request.priority(), defaultPriority(type));
		String summary = request.summary().trim();
		String details = (request.details() == null) ? null : request.details().trim();

		long ticketId = this.ticketRepository.insertTicket(customerId, request.orderId(), type, priority,
				summary, details);
		this.ticketRepository.insertEvent(ticketId, "CREATED", customerId, AuthUser.CUSTOMER,
				"工单已创建：" + summary, null);
		if (type == TicketType.AFTER_SALES || type == TicketType.INQUIRY) {
			this.ticketRepository.findLeastLoadedAgentId().ifPresent(agentId -> {
				if (this.ticketRepository.autoAssign(ticketId, agentId) == 1) {
					this.ticketRepository.insertEvent(ticketId, "AUTO_ASSIGNED", null, "SYSTEM",
							"按当前在办工单数量自动分派给坐席 #" + agentId, null);
				}
			});
		}
		return loadDetail(ticketId);
	}

	public List<SimilarTicketView> findSimilarTickets(AuthUser actor, long ticketId, int limit) {
		if (limit < 1 || limit > 10) {
			throw ApiException.badRequest("INVALID_LIMIT", "limit must be between 1 and 10");
		}
		TicketDetail base = getTicket(actor, ticketId);
		Long customerFilter = actor.isCustomer() ? actor.id() : null;
		List<TicketRecord> candidates = this.ticketRepository.findTickets(customerFilter, null, 300, 0);
		String baseText = (base.ticket().summary() == null ? "" : base.ticket().summary()) + " "
				+ (base.ticket().details() == null ? "" : base.ticket().details());
		List<SimilarTicketView> similar = new ArrayList<>();
		for (TicketRecord candidate : candidates) {
			if (candidate.id() == base.ticket().id()) {
				continue;
			}
			String candidateText = (candidate.summary() == null ? "" : candidate.summary()) + " "
					+ (candidate.details() == null ? "" : candidate.details());
			double textScore = TicketSimilarity.cosine(baseText, candidateText);
			boolean sameOrder = base.ticket().orderId() != null
					&& base.ticket().orderId().equals(candidate.orderId());
			boolean sameType = base.ticket().type().equals(candidate.type());
			double score = textScore + (sameOrder ? 0.25 : 0.0) + (sameType ? 0.10 : 0.0);
			if (score < 0.12 && !sameOrder) {
				continue;
			}
			List<String> reasons = new ArrayList<>();
			if (sameOrder) {
				reasons.add("同一订单");
			}
			if (sameType) {
				reasons.add("同一类型");
			}
			if (textScore >= 0.12) {
				reasons.add("内容相似");
			}
			similar.add(new SimilarTicketView(candidate.id(), candidate.type(), candidate.status(),
					candidate.priority(), candidate.summary(),
					Math.round(Math.min(0.99, score) * 1000.0) / 1000.0,
					String.join("、", reasons)));
		}
		similar.sort(Comparator.comparingDouble(SimilarTicketView::score).reversed()
				.thenComparing(SimilarTicketView::id));
		return similar.subList(0, Math.min(limit, similar.size()));
	}

	@Transactional
	public TicketDetail requestHumanHandoff(long customerId, String actorRole, HandoffRequest request) {
		String type = (request.type() == null || request.type().isBlank()) ? TicketType.OTHER.name()
				: request.type();
		TicketDetail created = createTicket(customerId, actorRole,
				new CreateTicketRequest(request.orderId(), type, request.summary(), request.details(), "HIGH"));
		this.ticketRepository.insertEvent(created.ticket().id(), "HANDOFF_REQUESTED", customerId, actorRole,
				"客户请求转人工：" + request.summary().trim(), null);
		return loadDetail(created.ticket().id());
	}

	public TicketDetail getTicket(AuthUser actor, long ticketId) {
		TicketDetail detail = loadDetail(ticketId);
		if (actor.isAgent() || (actor.isCustomer() && detail.ticket().customerId() == actor.id())) {
			return detail;
		}
		throw ApiException.forbidden("TICKET_ACCESS_DENIED", "You do not have access to this ticket");
	}

	public TicketPage listTickets(AuthUser actor, String status, int page, int size) {
		if (page < 0 || size < 1 || size > 100) {
			throw ApiException.badRequest("INVALID_PAGE", "page must be >= 0 and size must be between 1 and 100");
		}
		TicketStatus statusFilter = (status == null || status.isBlank()) ? null : parseStatus(status);
		Long customerFilter = null;
		if (actor.isCustomer()) {
			customerFilter = actor.id();
		}
		else if (!actor.isAgent()) {
			throw ApiException.forbidden("ROLE_NOT_ALLOWED", "Role cannot list tickets");
		}
		String statusName = (statusFilter == null) ? null : statusFilter.name();
		long total = this.ticketRepository.countTickets(customerFilter, statusName);
		List<TicketRecord> items = this.ticketRepository.findTickets(customerFilter, statusName,
				size, page * size);
		return new TicketPage(items, total, page, size);
	}

	@Transactional
	public TicketDetail claimTicket(AuthUser agent, long ticketId) {
		requireAgent(agent);
		TicketRecord ticket = lockTicket(ticketId);
		if (ticket.assigneeId() != null && !ticket.assigneeId().equals(agent.id())) {
			throw ApiException.conflict("TICKET_ALREADY_ASSIGNED", "Ticket is already assigned to another agent");
		}
		if (TicketStatus.OPEN.name().equals(ticket.status())) {
			this.ticketRepository.claim(ticketId, agent.id());
			this.ticketRepository.insertEvent(ticketId, "ASSIGNED", agent.id(), agent.role(),
					agent.displayName() + " 认领了工单", null);
			return loadDetail(ticketId);
		}
		if (TicketStatus.IN_PROGRESS.name().equals(ticket.status()) && ticket.assigneeId() != null
				&& ticket.assigneeId().equals(agent.id())) {
			return loadDetail(ticketId);
		}
		throw ApiException.conflict("TICKET_NOT_CLAIMABLE", "Ticket cannot be claimed in its current state");
	}

	@Transactional
	public TicketDetail addNote(AuthUser agent, long ticketId, String content) {
		requireAgent(agent);
		TicketRecord ticket = lockTicket(ticketId);
		if (TicketStatus.CLOSED.name().equals(ticket.status())) {
			throw ApiException.conflict("TICKET_CLOSED", "Cannot add a note to a closed ticket");
		}
		this.ticketRepository.insertEvent(ticketId, "NOTE_ADDED", agent.id(), agent.role(),
				content.trim(), null);
		this.ticketRepository.touch(ticketId);
		return loadDetail(ticketId);
	}

	@Transactional
	public TicketDetail updateStatus(AuthUser agent, long ticketId, String rawStatus, String note) {
		requireAgent(agent);
		TicketRecord ticket = lockTicket(ticketId);
		if (ticket.assigneeId() == null) {
			throw ApiException.conflict("TICKET_NOT_CLAIMED", "Claim the ticket before changing its status");
		}
		if (!ticket.assigneeId().equals(agent.id())) {
			throw ApiException.forbidden("TICKET_ASSIGNED_TO_ANOTHER_AGENT",
					"Only the assigned agent can change this ticket's status");
		}
		TicketStatus current = parseStatus(ticket.status());
		TicketStatus target = parseStatus(rawStatus);
		if (current == target) {
			return loadDetail(ticketId);
		}
		if (!current.canTransitionTo(target)) {
			throw ApiException.conflict("INVALID_TICKET_TRANSITION",
					"Ticket status cannot change from " + current + " to " + target);
		}
		this.ticketRepository.updateStatus(ticketId, target.name());
		StringBuilder content = new StringBuilder(current.name()).append(" -> ").append(target.name());
		if (note != null && !note.isBlank()) {
			content.append("：").append(note.trim());
		}
		this.ticketRepository.insertEvent(ticketId, "STATUS_CHANGED", agent.id(), agent.role(),
				content.toString(), null);
		return loadDetail(ticketId);
	}

	private TicketDetail loadDetail(long ticketId) {
		TicketRecord ticket = this.ticketRepository.findById(ticketId)
				.orElseThrow(() -> ApiException.notFound("TICKET_NOT_FOUND", "Ticket not found: " + ticketId));
		return new TicketDetail(ticket, this.ticketRepository.findEvents(ticketId));
	}

	private TicketRecord lockTicket(long ticketId) {
		return this.ticketRepository.findByIdForUpdate(ticketId)
				.orElseThrow(() -> ApiException.notFound("TICKET_NOT_FOUND", "Ticket not found: " + ticketId));
	}

	private void requireAgent(AuthUser actor) {
		if (!actor.isAgent()) {
			throw ApiException.forbidden("AGENT_ONLY", "This operation requires an agent account");
		}
	}

	private TicketType parseType(String raw) {
		try {
			return TicketType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
		}
		catch (Exception ex) {
			throw ApiException.badRequest("INVALID_TICKET_TYPE", "Unsupported ticket type: " + raw);
		}
	}

	private TicketStatus parseStatus(String raw) {
		try {
			return TicketStatus.valueOf(raw.trim().toUpperCase(Locale.ROOT));
		}
		catch (Exception ex) {
			throw ApiException.badRequest("INVALID_TICKET_STATUS", "Unsupported ticket status: " + raw);
		}
	}

	private TicketPriority parsePriorityOrDefault(String raw, TicketPriority defaultValue) {
		if (raw == null || raw.isBlank()) {
			return defaultValue;
		}
		try {
			return TicketPriority.valueOf(raw.trim().toUpperCase(Locale.ROOT));
		}
		catch (Exception ex) {
			throw ApiException.badRequest("INVALID_TICKET_PRIORITY", "Unsupported ticket priority: " + raw);
		}
	}

	private TicketPriority defaultPriority(TicketType type) {
		return switch (type) {
			case COMPLAINT, AFTER_SALES -> TicketPriority.HIGH;
			case INQUIRY -> TicketPriority.LOW;
			default -> TicketPriority.MEDIUM;
		};
	}

}
