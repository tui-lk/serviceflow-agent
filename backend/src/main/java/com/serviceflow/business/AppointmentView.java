package com.serviceflow.business;

import java.time.LocalDateTime;

public record AppointmentView(
		long id,
		long orderId,
		long slotId,
		long technicianId,
		String technicianName,
		LocalDateTime startTime,
		LocalDateTime endTime,
		String status) {

}
