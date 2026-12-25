package com.serviceflow.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

@Component
public class AuthInterceptor implements HandlerInterceptor {

	public static final String AUTH_USER_ATTRIBUTE = "authUser";

	private final AuthService authService;

	public AuthInterceptor(AuthService authService) {
		this.authService = authService;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		AuthUser user = this.authService.authenticate(request.getHeader("Authorization"));
		request.setAttribute(AUTH_USER_ATTRIBUTE, user);
		return true;
	}

}
