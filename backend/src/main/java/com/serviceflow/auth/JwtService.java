package com.serviceflow.auth;

import java.time.Instant;
import java.util.Date;
import java.util.Optional;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.JWTVerificationException;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.auth0.jwt.interfaces.JWTVerifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

	private static final String ISSUER = "serviceflow";

	private final Algorithm algorithm;
	private final JWTVerifier verifier;
	private final long ttlSeconds;

	public JwtService(@Value("${serviceflow.jwt.secret}") String secret,
			@Value("${serviceflow.jwt.ttl-seconds}") long ttlSeconds) {
		if (secret == null || secret.length() < 32) {
			throw new IllegalStateException("serviceflow.jwt.secret must be at least 32 characters");
		}
		if (ttlSeconds <= 0) {
			throw new IllegalStateException("serviceflow.jwt.ttl-seconds must be positive");
		}
		this.algorithm = Algorithm.HMAC256(secret);
		this.verifier = JWT.require(this.algorithm).withIssuer(ISSUER).build();
		this.ttlSeconds = ttlSeconds;
	}

	public IssuedToken issue(AuthUser user) {
		Instant now = Instant.now();
		Instant expiresAt = now.plusSeconds(this.ttlSeconds);
		String token = JWT.create()
				.withIssuer(ISSUER)
				.withSubject(String.valueOf(user.id()))
				.withClaim("username", user.username())
				.withClaim("role", user.role())
				.withIssuedAt(Date.from(now))
				.withExpiresAt(Date.from(expiresAt))
				.sign(this.algorithm);
		return new IssuedToken(token, expiresAt, this.ttlSeconds);
	}

	public Optional<Long> verifyAndGetUserId(String token) {
		try {
			DecodedJWT decoded = this.verifier.verify(token);
			return Optional.of(Long.parseLong(decoded.getSubject()));
		}
		catch (JWTVerificationException | NumberFormatException ex) {
			return Optional.empty();
		}
	}

	public record IssuedToken(String token, Instant expiresAt, long expiresInSeconds) {

	}

}
