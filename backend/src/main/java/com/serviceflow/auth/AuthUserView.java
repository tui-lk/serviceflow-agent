package com.serviceflow.auth;

public record AuthUserView(Long id, String username, String displayName, String role) {

	public static AuthUserView from(AuthUser user) {
		return new AuthUserView(user.id(), user.username(), user.displayName(), user.role());
	}

}
