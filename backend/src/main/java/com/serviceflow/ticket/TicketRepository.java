package com.serviceflow.ticket;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.simple.JdbcClient.StatementSpec;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class TicketRepository {

	private static final String TICKET_COLUMNS = """
			id, customer_id, order_id, type, status, priority, summary, details,
			assignee_id, created_at, updated_at
			""";

	private final JdbcClient jdbc;

	public TicketRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public long insertTicket(long customerId, Long orderId, TicketType type, TicketPriority priority,
			String summary, String details) {
		KeyHolder keyHolder = new GeneratedKeyHolder();
		this.jdbc.sql("""
				INSERT INTO tickets (customer_id, order_id, type, status, priority, summary, details)
				VALUES (?, ?, ?, 'OPEN', ?, ?, ?)
				""")
				.params(customerId, orderId, type.name(), priority.name(), summary, details)
				.update(keyHolder, "id");
		Number key = keyHolder.getKey();
		if (key == null) {
			throw new IllegalStateException("Ticket id was not generated");
		}
		return key.longValue();
	}

	public void insertEvent(long ticketId, String eventType, Long actorUserId, String actorRole,
			String content, String metadataJson) {
		this.jdbc.sql("""
				INSERT INTO ticket_events (ticket_id, event_type, actor_user_id, actor_role, content, metadata_json)
				VALUES (?, ?, ?, ?, ?, ?)
				""")
				.params(ticketId, eventType, actorUserId, actorRole, content, metadataJson)
				.update();
	}

	public Optional<TicketRecord> findById(long ticketId) {
		return this.jdbc.sql("SELECT " + TICKET_COLUMNS + " FROM tickets WHERE id = ?")
				.param(ticketId)
				.query(this::mapTicket)
				.optional();
	}

	public Optional<TicketRecord> findByIdForUpdate(long ticketId) {
		return this.jdbc.sql("SELECT " + TICKET_COLUMNS + " FROM tickets WHERE id = ? FOR UPDATE")
				.param(ticketId)
				.query(this::mapTicket)
				.optional();
	}

	public List<TicketRecord> findTickets(Long customerId, String status, int limit, int offset) {
		List<Object> args = new ArrayList<>();
		StringBuilder sql = new StringBuilder("SELECT " + TICKET_COLUMNS + " FROM tickets WHERE 1 = 1");
		if (customerId != null) {
			sql.append(" AND customer_id = ?");
			args.add(customerId);
		}
		if (status != null) {
			sql.append(" AND status = ?");
			args.add(status);
		}
		sql.append(" ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?");
		args.add(limit);
		args.add(offset);

		StatementSpec spec = this.jdbc.sql(sql.toString());
		for (Object arg : args) {
			spec = spec.param(arg);
		}
		return spec.query(this::mapTicket).list();
	}

	public long countTickets(Long customerId, String status) {
		List<Object> args = new ArrayList<>();
		StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM tickets WHERE 1 = 1");
		if (customerId != null) {
			sql.append(" AND customer_id = ?");
			args.add(customerId);
		}
		if (status != null) {
			sql.append(" AND status = ?");
			args.add(status);
		}
		StatementSpec spec = this.jdbc.sql(sql.toString());
		for (Object arg : args) {
			spec = spec.param(arg);
		}
		List<Long> counts = spec.query((rs, rowNum) -> rs.getLong(1)).list();
		return counts.isEmpty() ? 0L : counts.get(0);
	}

	public List<TicketEventRecord> findEvents(long ticketId) {
		return this.jdbc.sql("""
				SELECT id, ticket_id, event_type, actor_user_id, actor_role, content, metadata_json, created_at
				FROM ticket_events
				WHERE ticket_id = ?
				ORDER BY created_at, id
				""")
				.param(ticketId)
				.query(this::mapEvent)
				.list();
	}

	public void claim(long ticketId, long assigneeId) {
		this.jdbc.sql("UPDATE tickets SET assignee_id = ?, status = 'IN_PROGRESS' WHERE id = ?")
				.params(assigneeId, ticketId)
				.update();
	}

	public void updateStatus(long ticketId, String status) {
		this.jdbc.sql("UPDATE tickets SET status = ? WHERE id = ?")
				.params(status, ticketId)
				.update();
	}

	public void touch(long ticketId) {
		this.jdbc.sql("UPDATE tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?")
				.param(ticketId)
				.update();
	}

	public Optional<Long> findLeastLoadedAgentId() {
		return this.jdbc.sql("""
				SELECT u.id, COUNT(t.id) AS active_count
				FROM app_users u
				LEFT JOIN tickets t ON t.assignee_id = u.id AND t.status IN ('OPEN', 'IN_PROGRESS')
				WHERE u.role = 'AGENT'
				GROUP BY u.id
				ORDER BY active_count ASC, u.id ASC
				LIMIT 1
				""")
				.query((rs, rowNum) -> rs.getLong("id"))
				.optional();
	}

	public int autoAssign(long ticketId, long agentId) {
		return this.jdbc.sql("""
				UPDATE tickets
				SET assignee_id = ?, status = 'IN_PROGRESS'
				WHERE id = ? AND assignee_id IS NULL AND status = 'OPEN'
				""")
				.params(agentId, ticketId)
				.update();
	}

	private TicketRecord mapTicket(ResultSet rs, int rowNum) throws SQLException {
		return new TicketRecord(
				rs.getLong("id"),
				rs.getLong("customer_id"),
				getNullableLong(rs, "order_id"),
				rs.getString("type"),
				rs.getString("status"),
				rs.getString("priority"),
				rs.getString("summary"),
				rs.getString("details"),
				getNullableLong(rs, "assignee_id"),
				toLocalDateTime(rs.getTimestamp("created_at")),
				toLocalDateTime(rs.getTimestamp("updated_at")));
	}

	private TicketEventRecord mapEvent(ResultSet rs, int rowNum) throws SQLException {
		return new TicketEventRecord(
				rs.getLong("id"),
				rs.getLong("ticket_id"),
				rs.getString("event_type"),
				getNullableLong(rs, "actor_user_id"),
				rs.getString("actor_role"),
				rs.getString("content"),
				rs.getString("metadata_json"),
				toLocalDateTime(rs.getTimestamp("created_at")));
	}

	private Long getNullableLong(ResultSet rs, String column) throws SQLException {
		long value = rs.getLong(column);
		return rs.wasNull() ? null : value;
	}

	private LocalDateTime toLocalDateTime(Timestamp value) {
		return (value == null) ? null : value.toLocalDateTime();
	}

}
