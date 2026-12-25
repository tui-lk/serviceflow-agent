package com.serviceflow.confirmation;

public record IdempotencyRecord(
		String idempotencyKey,
		long customerId,
		String operation,
		String requestHash,
		String status,
		String responseJson) {

}
