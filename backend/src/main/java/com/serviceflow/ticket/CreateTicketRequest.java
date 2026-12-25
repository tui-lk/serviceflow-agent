package com.serviceflow.ticket;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateTicketRequest(
		Long orderId,
		@NotBlank @Size(max = 30) String type,
		@NotBlank @Size(max = 500) String summary,
		@Size(max = 4000) String details,
		@Size(max = 20) String priority) {

}
