package com.serviceflow.auth;

import java.time.Duration;
import java.util.Locale;
import java.util.Optional;

import com.serviceflow.common.ApiException;
import com.serviceflow.common.Hashing;
import com.serviceflow.redis.RateLimitService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

	private final JdbcClient jdbc;
	private final JwtService jwtService;
	private final PasswordEncoder passwordEncoder;
	private final RateLimitService rateLimitService;
	private final int loginLimitPerMinute;

	public AuthService(JdbcClient jdbc, JwtService jwtService, PasswordEncoder passwordEncoder,
			RateLimitService rateLimitService,
			@Value("${serviceflow.rate-limit.login-per-minute:20}") int loginLimitPerMinute) {
		this.jdbc = jdbc;
		this.jwtService = jwtService;
		this.passwordEncoder = passwordEncoder;
		this.rateLimitService = rateLimitService;
		this.loginLimitPerMinute = loginLimitPerMinute;
	}

	public AuthUser authenticate(String authorizationHeader) {
		if (authorizationHeader == null || !authorizationHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
			throw ApiException.unauthorized("UNAUTHORIZED", "Missing or invalid Authorization header");
		}
		String token = authorizationHeader.substring(7).trim();
		if (token.isEmpty()) {
			throw ApiException.unauthorized("UNAUTHORIZED", "Bearer token is empty");
		}
		Optional<Long> jwtUserId = this.jwtService.verifyAndGetUserId(token);
		if (jwtUserId.isPresent()) {
			return findById(jwtUserId.get())
					.orElseThrow(() -> ApiException.unauthorized("INVALID_TOKEN", "JWT subject does not exist"));
		}
		String tokenHash = Hashing.sha256Hex(token);
		return findByTokenHash(tokenHash)
				.orElseThrow(() -> ApiException.unauthorized("INVALID_TOKEN", "Invalid bearer token"));
	}

	public LoginResponse login(String username, String password) {
		String name = (username == null) ? "" : username.trim();
		String rawPassword = (password == null) ? "" : password;
		if (!this.rateLimitService.tryAcquire("login:" + name.toLowerCase(Locale.ROOT),
				this.loginLimitPerMinute, Duration.ofMinutes(1))) {
			throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
					"Too many login attempts; retry later");
		}
		UserCredential credential = this.jdbc.sql("""
				SELECT id, username, display_name, role, password_hash
				FROM app_users
				WHERE username = ?
				""")
				.param(name)
				.query((rs, rowNum) -> new UserCredential(
						new AuthUser(rs.getLong("id"), rs.getString("username"),
								rs.getString("display_name"), rs.getString("role")),
						rs.getString("password_hash")))
				.optional()
				.orElse(null);
		if (credential == null || credential.passwordHash() == null
				|| !this.passwordEncoder.matches(rawPassword, credential.passwordHash())) {
			// Deliberately identical error for unknown user and wrong password.
			throw ApiException.unauthorized("INVALID_CREDENTIALS", "Invalid username or password");
		}
		AuthUser user = credential.user();
		JwtService.IssuedToken issued = this.jwtService.issue(user);
		return new LoginResponse(issued.token(), "Bearer", issued.expiresInSeconds(), issued.expiresAt(),
				AuthUserView.from(user));
	}

	public Optional<AuthUser> findByTokenHash(String tokenHash) {
		return this.jdbc.sql("""
				SELECT id, username, display_name, role
				FROM app_users
				WHERE token_hash = ?
				""")
				.param(tokenHash)
				.query((rs, rowNum) -> new AuthUser(rs.getLong("id"), rs.getString("username"),
						rs.getString("display_name"), rs.getString("role")))
				.optional();
	}

	public AuthUser findCustomerById(long userId) {
		AuthUser user = findById(userId)
				.orElseThrow(() -> ApiException.unauthorized("INVALID_ACTOR", "Unknown actor user"));
		if (!user.isCustomer()) {
			throw ApiException.forbidden("ACTOR_NOT_CUSTOMER", "Actor must be a customer");
		}
		return user;
	}

	public Optional<AuthUser> findById(long userId) {
		return this.jdbc.sql("SELECT id, username, display_name, role FROM app_users WHERE id = ?")
				.param(userId)
				.query((rs, rowNum) -> new AuthUser(rs.getLong("id"), rs.getString("username"),
						rs.getString("display_name"), rs.getString("role")))
				.optional();
	}

	private record UserCredential(AuthUser user, String passwordHash) {

	}

}
