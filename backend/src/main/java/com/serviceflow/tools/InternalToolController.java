package com.serviceflow.tools;

import java.util.List;

import com.serviceflow.auth.AuthUser;
import com.serviceflow.auth.InternalAuthInterceptor;
import com.serviceflow.business.OrderService;
import com.serviceflow.business.OrderSummary;
import com.serviceflow.business.SlotView;
import com.serviceflow.confirmation.CreateRescheduleConfirmationRequest;
import com.serviceflow.confirmation.RescheduleConfirmation;
import com.serviceflow.confirmation.RescheduleRequest;
import com.serviceflow.confirmation.RescheduleResult;
import com.serviceflow.confirmation.RescheduleService;
import com.serviceflow.ticket.CreateTicketRequest;
import com.serviceflow.ticket.HandoffRequest;
import com.serviceflow.ticket.TicketDetail;
import com.serviceflow.ticket.TicketPage;
import com.serviceflow.ticket.TicketService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Internal API used by the Python FastMCP tool adapter.
 *
 * The caller is authenticated as an internal service, and the actor customer
 * is supplied by the trusted Java host (in M3: from the authenticated
 * conversation session, never from model-generated tool arguments).
 */
@RestController
@RequestMapping("/internal/tools")
public class InternalToolController {

	private final OrderService orderService;
	private final RescheduleService rescheduleService;
	private final TicketService ticketService;

	public InternalToolController(OrderService orderService, RescheduleService rescheduleService,
			TicketService ticketService) {
		this.orderService = orderService;
		this.rescheduleService = rescheduleService;
		this.ticketService = ticketService;
	}

	@GetMapping("/orders")
	public List<OrderSummary> listOrders(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor) {
		return this.orderService.listOrders(actor.id());
	}

	@GetMapping("/orders/{orderId}")
	public OrderSummary getOrder(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@PathVariable long orderId) {
		return this.orderService.getOrder(actor.id(), orderId);
	}

	@GetMapping("/orders/{orderId}/available-slots")
	public List<SlotView> listAvailableSlots(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@PathVariable long orderId) {
		return this.orderService.listAvailableSlots(actor.id(), orderId);
	}

	@PostMapping("/reschedule-confirmations")
	public RescheduleConfirmation createRescheduleConfirmation(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@Valid @RequestBody CreateRescheduleConfirmationRequest request) {
		return this.rescheduleService.createConfirmation(actor.id(), request.orderId(), request.newSlotId());
	}

	@PostMapping("/reschedule")
	public RescheduleResult reschedule(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@Valid @RequestBody RescheduleRequest request) {
		return this.rescheduleService.reschedule(actor.id(), request);
	}

	@PostMapping("/tickets")
	public TicketDetail createTicket(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@Valid @RequestBody CreateTicketRequest request) {
		return this.ticketService.createTicket(actor.id(), actor.role(), request);
	}

	@GetMapping("/tickets")
	public TicketPage listTickets(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {
		return this.ticketService.listTickets(actor, status, page, size);
	}

	@GetMapping("/tickets/{ticketId}")
	public TicketDetail getTicket(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@PathVariable long ticketId) {
		return this.ticketService.getTicket(actor, ticketId);
	}

	@PostMapping("/handoffs")
	public TicketDetail requestHumanHandoff(
			@RequestAttribute(InternalAuthInterceptor.ACTOR_USER_ATTRIBUTE) AuthUser actor,
			@Valid @RequestBody HandoffRequest request) {
		return this.ticketService.requestHumanHandoff(actor.id(), actor.role(), request);
	}

}
