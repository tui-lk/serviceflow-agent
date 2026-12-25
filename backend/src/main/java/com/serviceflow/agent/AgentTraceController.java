package com.serviceflow.agent;

import com.serviceflow.auth.AuthInterceptor;
import com.serviceflow.auth.AuthUser;
import com.serviceflow.common.ApiException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/traces")
public class AgentTraceController {

	private final AgentTraceRepository traceRepository;

	public AgentTraceController(AgentTraceRepository traceRepository) {
		this.traceRepository = traceRepository;
	}

	@GetMapping("/{traceId}")
	public AgentRunDetail getTrace(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user,
			@PathVariable String traceId) {
		AgentRunRecord run = this.traceRepository.findByTraceId(traceId)
				.orElseThrow(() -> ApiException.notFound("TRACE_NOT_FOUND", "Agent trace not found"));
		if (user.isCustomer() && run.customerId() != user.id()) {
			throw ApiException.forbidden("TRACE_ACCESS_DENIED", "You do not have access to this trace");
		}
		if (!user.isCustomer() && !user.isAgent()) {
			throw ApiException.forbidden("TRACE_ACCESS_DENIED", "Role cannot access this trace");
		}
		return new AgentRunDetail(run, this.traceRepository.findSteps(run.id()));
	}

}
