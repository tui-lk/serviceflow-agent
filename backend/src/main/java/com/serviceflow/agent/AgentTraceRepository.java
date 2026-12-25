package com.serviceflow.agent;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class AgentTraceRepository {

	private static final String RUN_COLUMNS = """
			id, trace_id, conversation_id, customer_id, trigger_type, model_name, status,
			started_at, finished_at, latency_ms, prompt_tokens, completion_tokens, total_tokens,
			finish_reason, handoff_ticket_id, error_code, error_message
			""";

	private final JdbcClient jdbc;

	public AgentTraceRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public long startRun(String traceId, String conversationId, long customerId, String triggerType,
			String modelName) {
		KeyHolder keyHolder = new GeneratedKeyHolder();
		this.jdbc.sql("""
				INSERT INTO agent_runs
				    (trace_id, conversation_id, customer_id, trigger_type, model_name, status, started_at)
				VALUES (?, ?, ?, ?, ?, 'RUNNING', ?)
				""")
				.params(traceId, conversationId, customerId, triggerType, truncate(modelName, 80),
						LocalDateTime.now())
				.update(keyHolder, "id");
		Number key = keyHolder.getKey();
		if (key == null) {
			throw new IllegalStateException("Agent run id was not generated");
		}
		return key.longValue();
	}

	public void addModelStep(long runId, int stepNo, String content, Integer promptTokens,
			Integer completionTokens, long durationMs) {
		this.jdbc.sql("""
				INSERT INTO agent_steps
				    (run_id, step_no, step_type, content, duration_ms, prompt_tokens, completion_tokens)
				VALUES (?, ?, 'LLM_CALL', ?, ?, ?, ?)
				""")
				.params(runId, stepNo, truncate(content, 8000), durationMs, promptTokens, completionTokens)
				.update();
	}

	public void addToolStep(long runId, int stepNo, String toolName, String argumentsJson,
			String resultText, boolean isError, long durationMs) {
		this.jdbc.sql("""
				INSERT INTO agent_steps
				    (run_id, step_no, step_type, tool_name, arguments_json, result_text, is_error, duration_ms)
				VALUES (?, ?, 'TOOL_CALL', ?, ?, ?, ?, ?)
				""")
				.params(runId, stepNo, truncate(toolName, 100), truncate(argumentsJson, 8000),
						truncate(resultText, 16000), isError ? 1 : 0, durationMs)
				.update();
	}

	public void finishRun(long runId, String status, long latencyMs, Integer promptTokens,
			Integer completionTokens, Integer totalTokens, String finishReason, Long handoffTicketId,
			String errorCode, String errorMessage) {
		this.jdbc.sql("""
				UPDATE agent_runs
				SET status = ?, finished_at = ?, latency_ms = ?, prompt_tokens = ?, completion_tokens = ?,
				    total_tokens = ?, finish_reason = ?, handoff_ticket_id = ?, error_code = ?, error_message = ?
				WHERE id = ?
				""")
				.params(status, LocalDateTime.now(), latencyMs, promptTokens, completionTokens, totalTokens,
						truncate(finishReason, 40), handoffTicketId, truncate(errorCode, 80),
						truncate(errorMessage, 500), runId)
				.update();
	}

	public Optional<AgentRunRecord> findByTraceId(String traceId) {
		return this.jdbc.sql("SELECT " + RUN_COLUMNS + " FROM agent_runs WHERE trace_id = ?")
				.param(traceId)
				.query(this::mapRun)
				.optional();
	}

	public Optional<AgentRunRecord> findById(long runId) {
		return this.jdbc.sql("SELECT " + RUN_COLUMNS + " FROM agent_runs WHERE id = ?")
				.param(runId)
				.query(this::mapRun)
				.optional();
	}

	public Optional<AgentRunRecord> findLatestByConversationId(String conversationId) {
		return this.jdbc.sql("SELECT " + RUN_COLUMNS + """
				 FROM agent_runs
				WHERE conversation_id = ?
				ORDER BY id DESC
				LIMIT 1
				""")
				.param(conversationId)
				.query(this::mapRun)
				.optional();
	}

	public Optional<Long> findLatestHandoffTicketId(String conversationId) {
		return this.jdbc.sql("""
				SELECT handoff_ticket_id
				FROM agent_runs
				WHERE conversation_id = ? AND handoff_ticket_id IS NOT NULL
				ORDER BY id DESC
				LIMIT 1
				""")
				.param(conversationId)
				.query((rs, rowNum) -> rs.getLong(1))
				.optional();
	}

	public List<AgentStepRecord> findSteps(long runId) {
		return this.jdbc.sql("""
				SELECT id, run_id, step_no, step_type, tool_name, arguments_json, content, result_text,
				       is_error, duration_ms, prompt_tokens, completion_tokens, created_at
				FROM agent_steps
				WHERE run_id = ?
				ORDER BY step_no, id
				""")
				.param(runId)
				.query((rs, rowNum) -> mapStep(rs))
				.list();
	}

	private AgentRunRecord mapRun(ResultSet rs, int rowNum) throws SQLException {
		return new AgentRunRecord(
				rs.getLong("id"),
				rs.getString("trace_id"),
				rs.getString("conversation_id"),
				rs.getLong("customer_id"),
				rs.getString("trigger_type"),
				rs.getString("model_name"),
				rs.getString("status"),
				toLocalDateTime(rs.getTimestamp("started_at")),
				toLocalDateTime(rs.getTimestamp("finished_at")),
				getNullableLong(rs, "latency_ms"),
				getNullableInt(rs, "prompt_tokens"),
				getNullableInt(rs, "completion_tokens"),
				getNullableInt(rs, "total_tokens"),
				rs.getString("finish_reason"),
				getNullableLong(rs, "handoff_ticket_id"),
				rs.getString("error_code"),
				rs.getString("error_message"));
	}

	private AgentStepRecord mapStep(ResultSet rs) throws SQLException {
		return new AgentStepRecord(
				rs.getLong("id"),
				rs.getLong("run_id"),
				rs.getInt("step_no"),
				rs.getString("step_type"),
				rs.getString("tool_name"),
				rs.getString("arguments_json"),
				rs.getString("content"),
				rs.getString("result_text"),
				getNullableBoolean(rs, "is_error"),
				getNullableLong(rs, "duration_ms"),
				getNullableInt(rs, "prompt_tokens"),
				getNullableInt(rs, "completion_tokens"),
				toLocalDateTime(rs.getTimestamp("created_at")));
	}

	private Long getNullableLong(ResultSet rs, String column) throws SQLException {
		long value = rs.getLong(column);
		return rs.wasNull() ? null : value;
	}

	private Integer getNullableInt(ResultSet rs, String column) throws SQLException {
		int value = rs.getInt(column);
		return rs.wasNull() ? null : value;
	}

	private Boolean getNullableBoolean(ResultSet rs, String column) throws SQLException {
		boolean value = rs.getBoolean(column);
		return rs.wasNull() ? null : value;
	}

	private LocalDateTime toLocalDateTime(Timestamp value) {
		return (value == null) ? null : value.toLocalDateTime();
	}

	private String truncate(String value, int maxLength) {
		if (value == null || value.length() <= maxLength) {
			return value;
		}
		return value.substring(0, maxLength);
	}

}
