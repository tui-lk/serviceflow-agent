package com.serviceflow.agent;

public record AgentTurnResult(String traceId, String finalText, Long handoffTicketId) {

}
