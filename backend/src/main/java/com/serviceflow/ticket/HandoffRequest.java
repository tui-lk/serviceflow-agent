package com.serviceflow.ticket;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record HandoffRequest(
		Long orderId,
		@Size(max = 30) String type,
		@NotBlank @Size(max = 500) String summary,
		@Size(max = 2000) String details) {

}
