package com.serviceflow.business;

import java.time.LocalDateTime;

public record SlotView(
		long id,
		long serviceItemId,
		long technicianId,
		String technicianName,
		LocalDateTime startTime,
		LocalDateTime endTime,
		String status) {

}
