package com.serviceflow.confirmation;

import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class IdempotencyRepository {

	private final JdbcClient jdbc;

	public IdempotencyRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public int tryClaim(String key, long customerId, String operation, String requestHash) {
		return this.jdbc.sql("""
				INSERT IGNORE INTO idempotency_records
				    (idempotency_key, customer_id, operation, request_hash, status)
				VALUES (?, ?, ?, ?, 'IN_PROGRESS')
				""")
				.params(key, customerId, operation, requestHash)
				.update();
	}

	public Optional<IdempotencyRecord> findByKeyForUpdate(String key) {
		return this.jdbc.sql("""
				SELECT idempotency_key, customer_id, operation, request_hash, status, response_json
				FROM idempotency_records
				WHERE idempotency_key = ?
				FOR UPDATE
				""")
				.param(key)
				.query((rs, rowNum) -> new IdempotencyRecord(
						rs.getString("idempotency_key"),
						rs.getLong("customer_id"),
						rs.getString("operation"),
						rs.getString("request_hash"),
						rs.getString("status"),
						rs.getString("response_json")))
				.optional();
	}

	public void complete(String key, String responseJson) {
		this.jdbc.sql("""
				UPDATE idempotency_records
				SET status = 'SUCCEEDED', response_json = ?
				WHERE idempotency_key = ?
				""")
				.params(responseJson, key)
				.update();
	}

}
