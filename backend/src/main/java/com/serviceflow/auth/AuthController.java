package com.serviceflow.auth;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final AuthService authService;

	public AuthController(AuthService authService) {
		this.authService = authService;
	}

	@PostMapping("/login")
	public LoginResponse login(@Valid @RequestBody LoginRequest request) {
		return this.authService.login(request.username(), request.password());
	}

	@GetMapping("/me")
	public AuthUserView me(
			@RequestAttribute(AuthInterceptor.AUTH_USER_ATTRIBUTE) AuthUser user) {
		return AuthUserView.from(user);
	}

}
