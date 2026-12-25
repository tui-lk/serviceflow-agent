package com.serviceflow.business;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class BusinessRepository {

	private final JdbcClient jdbc;

	public BusinessRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public List<OrderSummary> findOrdersByCustomerId(long customerId) {
		return this.jdbc.sql("""
				SELECT o.id, o.customer_id, o.service_item_id, si.name AS service_name,
				       o.service_address, o.order_status, o.created_at
				FROM service_orders o
				JOIN service_items si ON si.id = o.service_item_id
				WHERE o.customer_id = ?
				ORDER BY o.id
				""")
				.param(customerId)
				.query((rs, rowNum) -> mapOrder(rs))
				.list();
	}

	public Optional<OrderSummary> findOrderBaseById(long orderId) {
		return this.jdbc.sql("""
				SELECT o.id, o.customer_id, o.service_item_id, si.name AS service_name,
				       o.service_address, o.order_status, o.created_at
				FROM service_orders o
				JOIN service_items si ON si.id = o.service_item_id
				WHERE o.id = ?
				""")
				.param(orderId)
				.query((rs, rowNum) -> mapOrder(rs))
				.optional();
	}

	public Optional<AppointmentView> findAppointmentByOrderId(long orderId) {
		return findAppointment(orderId, false);
	}

	public Optional<AppointmentView> findAppointmentByOrderIdForUpdate(long orderId) {
		return findAppointment(orderId, true);
	}

	private Optional<AppointmentView> findAppointment(long orderId, boolean forUpdate) {
		String sql = """
				SELECT a.id, a.order_id, a.slot_id, a.technician_id, t.name AS technician_name,
				       a.start_time, a.end_time, a.status
				FROM appointments a
				JOIN technicians t ON t.id = a.technician_id
				WHERE a.order_id = ?
				""" + (forUpdate ? " FOR UPDATE" : "");
		return this.jdbc.sql(sql)
				.param(orderId)
				.query((rs, rowNum) -> mapAppointment(rs))
				.optional();
	}

	public List<SlotView> findAvailableSlots(long serviceItemId, LocalDateTime now) {
		return this.jdbc.sql("""
				SELECT s.id, s.service_item_id, s.technician_id, t.name AS technician_name,
				       s.start_time, s.end_time, s.status
				FROM service_slots s
				JOIN technicians t ON t.id = s.technician_id
				WHERE s.service_item_id = ? AND s.status = 'AVAILABLE' AND s.start_time > ?
				ORDER BY s.start_time, s.id
				""")
				.param(serviceItemId)
				.param(now)
				.query((rs, rowNum) -> mapSlot(rs))
				.list();
	}

	public Optional<SlotView> findSlotById(long slotId) {
		return findSlot(slotId, false);
	}

	public Optional<SlotView> findSlotByIdForUpdate(long slotId) {
		return findSlot(slotId, true);
	}

	private Optional<SlotView> findSlot(long slotId, boolean forUpdate) {
		String sql = """
				SELECT s.id, s.service_item_id, s.technician_id, t.name AS technician_name,
				       s.start_time, s.end_time, s.status
				FROM service_slots s
				JOIN technicians t ON t.id = s.technician_id
				WHERE s.id = ?
				""" + (forUpdate ? " FOR UPDATE" : "");
		return this.jdbc.sql(sql)
				.param(slotId)
				.query((rs, rowNum) -> mapSlot(rs))
				.optional();
	}

	public int markSlotBooked(long slotId) {
		return this.jdbc.sql("UPDATE service_slots SET status = 'BOOKED' WHERE id = ? AND status = 'AVAILABLE'")
				.param(slotId)
				.update();
	}

	public int markSlotAvailable(long slotId) {
		return this.jdbc.sql("UPDATE service_slots SET status = 'AVAILABLE' WHERE id = ?")
				.param(slotId)
				.update();
	}

	public int updateAppointment(long appointmentId, long technicianId, long slotId,
			LocalDateTime startTime, LocalDateTime endTime) {
		return this.jdbc.sql("""
				UPDATE appointments
				SET technician_id = ?, slot_id = ?, start_time = ?, end_time = ?
				WHERE id = ?
				""")
				.param(technicianId)
				.param(slotId)
				.param(startTime)
				.param(endTime)
				.param(appointmentId)
				.update();
	}

	private OrderSummary mapOrder(ResultSet rs) throws SQLException {
		return new OrderSummary(
				rs.getLong("id"),
				rs.getLong("customer_id"),
				rs.getLong("service_item_id"),
				rs.getString("service_name"),
				rs.getString("service_address"),
				rs.getString("order_status"),
				toLocalDateTime(rs.getTimestamp("created_at")),
				null);
	}

	private AppointmentView mapAppointment(ResultSet rs) throws SQLException {
		return new AppointmentView(
				rs.getLong("id"),
				rs.getLong("order_id"),
				rs.getLong("slot_id"),
				rs.getLong("technician_id"),
				rs.getString("technician_name"),
				toLocalDateTime(rs.getTimestamp("start_time")),
				toLocalDateTime(rs.getTimestamp("end_time")),
				rs.getString("status"));
	}

	private SlotView mapSlot(ResultSet rs) throws SQLException {
		return new SlotView(
				rs.getLong("id"),
				rs.getLong("service_item_id"),
				rs.getLong("technician_id"),
				rs.getString("technician_name"),
				toLocalDateTime(rs.getTimestamp("start_time")),
				toLocalDateTime(rs.getTimestamp("end_time")),
				rs.getString("status"));
	}

	private LocalDateTime toLocalDateTime(Timestamp value) {
		return (value == null) ? null : value.toLocalDateTime();
	}

}
