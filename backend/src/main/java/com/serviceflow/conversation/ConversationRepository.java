package com.serviceflow.conversation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import com.serviceflow.confirmation.RescheduleConfirmation;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.core.simple.JdbcClient.StatementSpec;
import org.springframework.stereotype.Repository;

@Repository
public class ConversationRepository {

	private final JdbcClient jdbc;

	public ConversationRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<ConversationRecord> findById(String id) {
		return this.jdbc.sql("""
				SELECT id, customer_id, created_at, updated_at
				FROM conversations
				WHERE id = ?
				""")
				.param(id)
				.query((rs, rowNum) -> mapConversation(rs))
				.optional();
	}

	public List<ConversationRecord> findByCustomerId(long customerId) {
		return this.jdbc.sql("""
				SELECT id, customer_id, created_at, updated_at
				FROM conversations
				WHERE customer_id = ?
				ORDER BY created_at DESC, id DESC
				""")
				.param(customerId)
				.query((rs, rowNum) -> mapConversation(rs))
				.list();
	}

	public void insert(String id, long customerId) {
		this.jdbc.sql("INSERT INTO conversations (id, customer_id) VALUES (?, ?)")
				.params(id, customerId)
				.update();
	}

	public void touch(String conversationId) {
		this.jdbc.sql("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?")
				.param(conversationId)
				.update();
	}

	public void insertMessage(String conversationId, String role, String content) {
		this.jdbc.sql("""
				INSERT INTO conversation_messages (conversation_id, role, content)
				VALUES (?, ?, ?)
				""")
				.params(conversationId, role, content)
				.update();
		this.touch(conversationId);
	}

	public List<ConversationMessageRecord> findMessages(String conversationId) {
		return this.jdbc.sql("""
				SELECT id, conversation_id, role, content, created_at
				FROM conversation_messages
				WHERE conversation_id = ?
				ORDER BY id
				""")
				.param(conversationId)
				.query((rs, rowNum) -> new ConversationMessageRecord(
						rs.getLong("id"),
						rs.getString("conversation_id"),
						rs.getString("role"),
						rs.getString("content"),
						toLocalDateTime(rs.getTimestamp("created_at"))))
				.list();
	}

	public void linkConfirmation(String conversationId, String confirmationId) {
		this.jdbc.sql("""
				INSERT IGNORE INTO conversation_confirmations (conversation_id, confirmation_id)
				VALUES (?, ?)
				""")
				.params(conversationId, confirmationId)
				.update();
	}

	public boolean isConfirmationLinked(String conversationId, String confirmationId) {
		List<Long> count = this.jdbc.sql("""
				SELECT COUNT(*) FROM conversation_confirmations
				WHERE conversation_id = ? AND confirmation_id = ?
				""")
				.params(conversationId, confirmationId)
				.query((rs, rowNum) -> rs.getLong(1))
				.list();
		return !count.isEmpty() && count.get(0) > 0;
	}

	public Optional<RescheduleConfirmation> findLatestConfirmation(String conversationId,
			List<String> statuses) {
		if (statuses == null || statuses.isEmpty()) {
			return Optional.empty();
		}
		List<Object> args = new ArrayList<>();
		args.add(conversationId);
		args.addAll(statuses);
		String placeholders = String.join(", ", statuses.stream().map(s -> "?").toList());
		String sql = """
				SELECT rc.id, rc.customer_id, rc.order_id, rc.old_slot_id, rc.new_slot_id,
				       rc.summary, rc.status, rc.created_at, rc.expires_at, rc.confirmed_at, rc.consumed_at
				FROM conversation_confirmations cc
				JOIN reschedule_confirmations rc ON rc.id = cc.confirmation_id
				WHERE cc.conversation_id = ? AND rc.status IN (""" + placeholders + """
				)
				ORDER BY cc.id DESC
				LIMIT 1
				""";
		StatementSpec spec = this.jdbc.sql(sql);
		for (Object arg : args) {
			spec = spec.param(arg);
		}
		return spec.query(this::mapConfirmation).optional();
	}

	public Optional<RescheduleConfirmation> findLatestPendingOrConfirmed(String conversationId) {
		return findLatestConfirmation(conversationId, List.of("PENDING", "CONFIRMED"));
	}

	public Optional<RescheduleConfirmation> findLatestConfirmed(String conversationId) {
		return findLatestConfirmation(conversationId, List.of("CONFIRMED"));
	}

	private ConversationRecord mapConversation(ResultSet rs) throws SQLException {
		return new ConversationRecord(
				rs.getString("id"),
				rs.getLong("customer_id"),
				toLocalDateTime(rs.getTimestamp("created_at")),
				toLocalDateTime(rs.getTimestamp("updated_at")));
	}

	private RescheduleConfirmation mapConfirmation(ResultSet rs, int rowNum) throws SQLException {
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
