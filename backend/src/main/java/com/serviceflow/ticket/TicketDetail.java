package com.serviceflow.ticket;

import java.util.List;

public record TicketDetail(TicketRecord ticket, List<TicketEventRecord> events) {

}
