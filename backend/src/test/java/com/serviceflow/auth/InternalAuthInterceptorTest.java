package com.serviceflow.auth;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class InternalAuthInterceptorTest {

	@Test
	void rejectsMissingShortOrBlankInternalServiceTokens() {
		assertThrows(IllegalStateException.class, () -> new InternalAuthInterceptor(null, null));
		assertThrows(IllegalStateException.class, () -> new InternalAuthInterceptor("too-short", null));
		assertThrows(IllegalStateException.class, () -> new InternalAuthInterceptor(" ".repeat(32), null));
		assertDoesNotThrow(() -> new InternalAuthInterceptor("x".repeat(24), null));
	}

}
