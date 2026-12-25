package com.serviceflow.confirmation;

import com.serviceflow.auth.AuthInterceptor;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/confirmations")
public class ConfirmationController {

	private final RescheduleService rescheduleService;

	public ConfirmationController(RescheduleService rescheduleService) {
		this.rescheduleService = rescheduleService;
	}

	@PostMapping("/reschedule")
	public ResponseEntity<RescheduleConfirmation> createRescheduleConfirmation(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@Valid @RequestBody CreateRescheduleConfirmationRequest request) {
		requireCustomer(user);
		RescheduleConfirmation confirmation = this.rescheduleService.createConfirmation(user.id(),
				request.orderId(), request.newSlotId());
		return ResponseEntity.status(HttpStatus.CREATED).body(confirmation);
	}

	@GetMapping("/{confirmationId}")
	public RescheduleConfirmation getConfirmation(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String confirmationId) {
		requireCustomer(user);
		return this.rescheduleService.getConfirmation(user.id(), confirmationId);
	}

	@PostMapping("/{confirmationId}/confirm")
	public RescheduleConfirmation confirm(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String confirmationId) {
		requireCustomer(user);
		return this.rescheduleService.confirm(user.id(), confirmationId);
	}

	private void requireCustomer(AuthUser user) {
		if (!user.isCustomer()) {
			throw ApiException.forbidden("CUSTOMER_ONLY", "This endpoint is for customers only");
		}
	}

}
