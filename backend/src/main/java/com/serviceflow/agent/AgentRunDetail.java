package com.serviceflow.agent;

import java.util.List;

public record AgentRunDetail(AgentRunRecord run, List<AgentStepRecord> steps) {

}
