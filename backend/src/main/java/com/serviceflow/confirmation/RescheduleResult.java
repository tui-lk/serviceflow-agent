package com.serviceflow.confirmation;

import com.serviceflow.business.AppointmentView;

public record RescheduleResult(
		boolean idempotentReplay,
		String confirmationId,
		long orderId,
		AppointmentView previousAppointment,
		AppointmentView appointment,
		String message) {

	public RescheduleResult asReplay() {
		return new RescheduleResult(true, this.confirmationId, this.orderId,
				this.previousAppointment, this.appointment, this.message);
	}

}
