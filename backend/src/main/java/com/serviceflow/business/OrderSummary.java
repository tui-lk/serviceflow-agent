package com.serviceflow.business;

import java.time.LocalDateTime;

public record OrderSummary(
		long id,
		long customerId,
		long serviceItemId,
		String serviceName,
		String serviceAddress,
		String orderStatus,
		LocalDateTime createdAt,
		AppointmentView appointment) {

}
