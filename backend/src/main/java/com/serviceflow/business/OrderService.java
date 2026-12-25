package com.serviceflow.business;

import java.time.LocalDateTime;
import java.util.List;

import com.serviceflow.common.ApiException;
import com.serviceflow.redis.AvailableSlotsCache;
import org.springframework.stereotype.Service;

@Service
public class OrderService {

	private final BusinessRepository repository;
	private final AvailableSlotsCache availableSlotsCache;

	public OrderService(BusinessRepository repository, AvailableSlotsCache availableSlotsCache) {
		this.repository = repository;
		this.availableSlotsCache = availableSlotsCache;
	}

	public List<OrderSummary> listOrders(long customerId) {
		return this.repository.findOrdersByCustomerId(customerId).stream()
				.map(order -> withAppointment(order,
						this.repository.findAppointmentByOrderId(order.id()).orElse(null)))
				.toList();
	}

	public OrderSummary getOrder(long customerId, long orderId) {
		OrderSummary base = this.repository.findOrderBaseById(orderId)
				.orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND", "Order not found: " + orderId));
		if (base.customerId() != customerId) {
			throw ApiException.forbidden("ORDER_ACCESS_DENIED", "You do not have access to this order");
		}
		return withAppointment(base, this.repository.findAppointmentByOrderId(orderId).orElse(null));
	}

	public List<SlotView> listAvailableSlots(long customerId, long orderId) {
		OrderSummary order = getOrder(customerId, orderId);
		if (order.appointment() == null || !"SCHEDULED".equals(order.appointment().status())) {
			throw ApiException.conflict("NO_ACTIVE_APPOINTMENT", "Order has no active appointment");
		}
		LocalDateTime now = LocalDateTime.now();
		List<SlotView> cached = this.availableSlotsCache.get(order.serviceItemId()).orElse(null);
		if (cached != null) {
			// A slot can cross its start time while the 30s cache entry is still alive.
			// Never return a cached slot whose start time is no longer in the future.
			List<SlotView> active = cached.stream()
					.filter(slot -> slot.startTime() != null && slot.startTime().isAfter(now))
					.toList();
			if (active.size() != cached.size()) {
				this.availableSlotsCache.put(order.serviceItemId(), active);
			}
			return active;
		}
		List<SlotView> slots = this.repository.findAvailableSlots(order.serviceItemId(), now);
		this.availableSlotsCache.put(order.serviceItemId(), slots);
		return slots;
	}

	private OrderSummary withAppointment(OrderSummary order, AppointmentView appointment) {
		return new OrderSummary(order.id(), order.customerId(), order.serviceItemId(),
				order.serviceName(), order.serviceAddress(), order.orderStatus(),
				order.createdAt(), appointment);
	}

}
