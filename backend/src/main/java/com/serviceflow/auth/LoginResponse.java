package com.serviceflow.auth;

import java.time.Instant;

public record LoginResponse(
		String token,
		String tokenType,
		long expiresInSeconds,
		Instant expiresAt,
		AuthUserView user) {

}
