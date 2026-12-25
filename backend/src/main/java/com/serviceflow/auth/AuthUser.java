package com.serviceflow.auth;

public record AuthUser(Long id, String username, String displayName, String role) {

	public static final String CUSTOMER = "CUSTOMER";
	public static final String AGENT = "AGENT";

	public boolean isCustomer() {
		return CUSTOMER.equals(this.role);
	}

	public boolean isAgent() {
		return AGENT.equals(this.role);
	}

}
