package com.serviceflow.ticket;

import com.serviceflow.auth.AuthInterceptor;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import java.util.List;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tickets")
public class TicketController {

	private final TicketService ticketService;

	public TicketController(TicketService ticketService) {
		this.ticketService = ticketService;
	}

	@GetMapping
	public TicketPage listTickets(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@RequestParam(required = false) String status,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {
		return this.ticketService.listTickets(user, status, page, size);
	}

	@GetMapping("/{ticketId}")
	public TicketDetail getTicket(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long ticketId) {
		return this.ticketService.getTicket(user, ticketId);
	}

	@GetMapping("/{ticketId}/similar")
	public List<SimilarTicketView> similarTickets(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long ticketId,
			@RequestParam(defaultValue = "5") int limit) {
		return this.ticketService.findSimilarTickets(user, ticketId, limit);
	}

	@PostMapping
	public ResponseEntity<TicketDetail> createTicket(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@Valid @RequestBody CreateTicketRequest request) {
		if (!user.isCustomer()) {
			throw ApiException.forbidden("CUSTOMER_ONLY", "Only a customer can create a ticket through this endpoint");
		}
		return ResponseEntity.status(HttpStatus.CREATED)
				.body(this.ticketService.createTicket(user.id(), user.role(), request));
	}

	@PostMapping("/{ticketId}/claim")
	public TicketDetail claimTicket(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long ticketId) {
		return this.ticketService.claimTicket(user, ticketId);
	}

	@PostMapping("/{ticketId}/notes")
	public TicketDetail addNote(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long ticketId,
			@Valid @RequestBody AddTicketNoteRequest request) {
		return this.ticketService.addNote(user, ticketId, request.content());
	}

	@PatchMapping("/{ticketId}/status")
	public TicketDetail updateStatus(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long ticketId,
			@Valid @RequestBody UpdateTicketStatusRequest request) {
		return this.ticketService.updateStatus(user, ticketId, request.status(), request.note());
	}

}
