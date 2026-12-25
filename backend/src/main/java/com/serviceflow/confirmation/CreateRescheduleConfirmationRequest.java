package com.serviceflow.confirmation;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record CreateRescheduleConfirmationRequest(
		@NotNull @Positive Long orderId,
		@NotNull @Positive Long newSlotId) {

}
