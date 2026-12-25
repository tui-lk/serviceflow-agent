package com.serviceflow.ticket;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateTicketStatusRequest(@NotBlank String status, @Size(max = 1000) String note) {

}
