package com.serviceflow.auth;

import java.util.Optional;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtServiceTest {

	private static final String SECRET = "unit-test-jwt-secret-that-is-at-least-32-chars";

	@Test
	void issuesThreePartHmacJwtAndVerifiesSubject() {
		JwtService service = new JwtService(SECRET, 3600);
		AuthUser user = new AuthUser(1L, "customer_lin", "林女士", AuthUser.CUSTOMER);
		JwtService.IssuedToken issued = service.issue(user);

		assertEquals(3, issued.token().split("\\.").length);
		assertEquals(3600, issued.expiresInSeconds());
		assertEquals(Optional.of(1L), service.verifyAndGetUserId(issued.token()));
	}

	@Test
	void rejectsTamperedOrWrongSecretTokens() {
		JwtService service = new JwtService(SECRET, 3600);
		JwtService other = new JwtService(SECRET + "-other", 3600);
		AuthUser user = new AuthUser(3L, "agent_chen", "陈坐席", AuthUser.AGENT);
		String token = service.issue(user).token();

		assertTrue(other.verifyAndGetUserId(token).isEmpty());
		char last = token.charAt(token.length() - 1);
		String tampered = token.substring(0, token.length() - 1) + (last == 'A' ? 'B' : 'A');
		assertTrue(service.verifyAndGetUserId(tampered).isEmpty());
		assertNotEquals(token, tampered);
	}

	@Test
	void rejectsSecretsShorterThan32Characters() {
		assertThrows(IllegalStateException.class, () -> new JwtService("too-short", 3600));
	}

}
