package com.serviceflow.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import com.serviceflow.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Protects the internal tool API used by the Python FastMCP adapter.
 *
 * The adapter is an internal component. In M3 the Java agent host must set
 * X-Actor-User-Id from the authenticated conversation session (never from
 * model-generated arguments). The public /api endpoints enforce the same
 * ownership checks with the customer's own bearer token.
 */
@Component
public class InternalAuthInterceptor implements HandlerInterceptor {

	public static final String ACTOR_USER_ATTRIBUTE = "actorUser";

	private final String expectedToken;
	private final AuthService authService;

	public InternalAuthInterceptor(@Value("${serviceflow.internal-token}") String expectedToken,
			AuthService authService) {
		if (expectedToken == null || expectedToken.isBlank() || expectedToken.length() < 24) {
			throw new IllegalStateException("serviceflow.internal-token must be at least 24 characters");
		}
		this.expectedToken = expectedToken;
		this.authService = authService;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		String suppliedToken = request.getHeader("X-Internal-Token");
		boolean matches = suppliedToken != null
				&& MessageDigest.isEqual(suppliedToken.getBytes(StandardCharsets.UTF_8),
						this.expectedToken.getBytes(StandardCharsets.UTF_8));
		if (!matches) {
			throw ApiException.unauthorized("INVALID_INTERNAL_TOKEN", "Invalid internal service token");
		}
		String actorHeader = request.getHeader("X-Actor-User-Id");
		if (actorHeader == null || actorHeader.isBlank()) {
			throw ApiException.unauthorized("MISSING_ACTOR", "Missing X-Actor-User-Id header");
		}
		long actorId;
		try {
			actorId = Long.parseLong(actorHeader.trim());
		}
		catch (NumberFormatException ex) {
			throw ApiException.unauthorized("INVALID_ACTOR", "X-Actor-User-Id must be a number");
		}
		AuthUser actor = this.authService.findCustomerById(actorId);
		request.setAttribute(ACTOR_USER_ATTRIBUTE, actor);
		return true;
	}

}
