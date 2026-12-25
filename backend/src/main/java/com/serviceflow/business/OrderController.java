package com.serviceflow.business;

import java.util.List;

import com.serviceflow.auth.AuthInterceptor;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

	private final OrderService orderService;

	public OrderController(OrderService orderService) {
		this.orderService = orderService;
	}

	@GetMapping
	public List<OrderSummary> listMyOrders(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user) {
		requireCustomer(user);
		return this.orderService.listOrders(user.id());
	}

	@GetMapping("/{orderId}")
	public OrderSummary getOrder(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long orderId) {
		requireCustomer(user);
		return this.orderService.getOrder(user.id(), orderId);
	}

	@GetMapping("/{orderId}/available-slots")
	public List<SlotView> availableSlots(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable long orderId) {
		requireCustomer(user);
		return this.orderService.listAvailableSlots(user.id(), orderId);
	}

	private void requireCustomer(AuthUser user) {
		if (!user.isCustomer()) {
			throw ApiException.forbidden("CUSTOMER_ONLY", "This endpoint is for customers only");
		}
	}

}
