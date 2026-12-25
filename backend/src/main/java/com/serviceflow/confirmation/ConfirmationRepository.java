package com.serviceflow.confirmation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ConfirmationRepository {

	private static final String COLUMNS = """
			id, customer_id, order_id, old_slot_id, new_slot_id, summary, status,
			created_at, expires_at, confirmed_at, consumed_at
			""";

	private final JdbcClient jdbc;

	public ConfirmationRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public void insert(RescheduleConfirmation confirmation) {
		this.jdbc.sql("""
				INSERT INTO reschedule_confirmations
				    (id, customer_id, order_id, old_slot_id, new_slot_id, summary, status, created_at, expires_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
				""")
				.params(confirmation.id(), confirmation.customerId(), confirmation.orderId(),
						confirmation.oldSlotId(), confirmation.newSlotId(), confirmation.summary(),
						confirmation.status(), confirmation.createdAt(), confirmation.expiresAt())
				.update();
	}

	public Optional<RescheduleConfirmation> findById(String id) {
		return find(id, false);
	}

	public Optional<RescheduleConfirmation> findByIdForUpdate(String id) {
		return find(id, true);
	}

	private Optional<RescheduleConfirmation> find(String id, boolean forUpdate) {
		String sql = "SELECT " + COLUMNS + " FROM reschedule_confirmations WHERE id = ?"
				+ (forUpdate ? " FOR UPDATE" : "");
		return this.jdbc.sql(sql)
				.param(id)
				.query(this::map)
				.optional();
	}

	public int markConfirmed(String id, LocalDateTime now) {
		return this.jdbc.sql("""
				UPDATE reschedule_confirmations
				SET status = 'CONFIRMED', confirmed_at = ?
				WHERE id = ? AND status = 'PENDING'
				""")
				.params(now, id)
				.update();
	}

	public int markConsumed(String id, LocalDateTime now) {
		return this.jdbc.sql("""
				UPDATE reschedule_confirmations
				SET status = 'CONSUMED', consumed_at = ?
				WHERE id = ? AND status = 'CONFIRMED'
				""")
				.params(now, id)
				.update();
	}

	private RescheduleConfirmation map(ResultSet rs, int rowNum) throws SQLException {
		return new RescheduleConfirmation(
				rs.getString("id"),
				rs.getLong("customer_id"),
				rs.getLong("order_id"),
				rs.getLong("old_slot_id"),
				rs.getLong("new_slot_id"),
				rs.getString("summary"),
				rs.getString("status"),
				toLocalDateTime(rs.getTimestamp("created_at")),
				toLocalDateTime(rs.getTimestamp("expires_at")),
				toLocalDateTime(rs.getTimestamp("confirmed_at")),
				toLocalDateTime(rs.getTimestamp("consumed_at")));
	}

	private LocalDateTime toLocalDateTime(Timestamp value) {
		return (value == null) ? null : value.toLocalDateTime();
	}

}
