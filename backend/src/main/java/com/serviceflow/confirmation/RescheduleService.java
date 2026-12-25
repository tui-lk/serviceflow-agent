package com.serviceflow.confirmation;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceflow.business.AppointmentView;
import com.serviceflow.business.BusinessRepository;
import com.serviceflow.business.OrderSummary;
import com.serviceflow.business.SlotView;
import com.serviceflow.common.ApiException;
import com.serviceflow.common.Hashing;
import com.serviceflow.redis.AvailableSlotsCache;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RescheduleService {

	private static final String OPERATION = "RESCHEDULE_APPOINTMENT";
	private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
	private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

	private final BusinessRepository businessRepository;
	private final ConfirmationRepository confirmationRepository;
	private final IdempotencyRepository idempotencyRepository;
	private final ObjectMapper objectMapper;
	private final long confirmationTtlSeconds;
	private final AvailableSlotsCache availableSlotsCache;

	public RescheduleService(BusinessRepository businessRepository,
			ConfirmationRepository confirmationRepository,
			IdempotencyRepository idempotencyRepository,
			@Value("${serviceflow.confirmation-ttl-seconds:600}") long confirmationTtlSeconds,
			AvailableSlotsCache availableSlotsCache) {
		this.businessRepository = businessRepository;
		this.confirmationRepository = confirmationRepository;
		this.idempotencyRepository = idempotencyRepository;
		this.confirmationTtlSeconds = confirmationTtlSeconds;
		this.availableSlotsCache = availableSlotsCache;
		this.objectMapper = new ObjectMapper().findAndRegisterModules();
	}

	@Transactional
	public RescheduleConfirmation createConfirmation(long customerId, long orderId, long newSlotId) {
		RescheduleContext context = requireReschedulable(customerId, orderId, newSlotId, false, false);
		LocalDateTime now = LocalDateTime.now();
		RescheduleConfirmation confirmation = new RescheduleConfirmation(
				UUID.randomUUID().toString(),
				customerId,
				orderId,
				context.appointment().slotId(),
				newSlotId,
				buildSummary(context),
				ConfirmationStatus.PENDING.name(),
				now,
				now.plusSeconds(this.confirmationTtlSeconds),
				null,
				null);
		this.confirmationRepository.insert(confirmation);
		return confirmation;
	}

	public RescheduleConfirmation getConfirmation(long customerId, String confirmationId) {
		RescheduleConfirmation confirmation = this.confirmationRepository.findById(confirmationId)
				.orElseThrow(() -> ApiException.notFound("CONFIRMATION_NOT_FOUND",
						"Reschedule confirmation not found"));
		if (confirmation.customerId() != customerId) {
			throw ApiException.forbidden("CONFIRMATION_ACCESS_DENIED",
					"You do not have access to this confirmation");
		}
		return confirmation;
	}

	@Transactional
	public RescheduleConfirmation confirm(long customerId, String confirmationId) {
		LocalDateTime now = LocalDateTime.now();
		RescheduleConfirmation confirmation = this.confirmationRepository.findByIdForUpdate(confirmationId)
				.orElseThrow(() -> ApiException.notFound("CONFIRMATION_NOT_FOUND",
						"Reschedule confirmation not found"));
		if (confirmation.customerId() != customerId) {
			throw ApiException.forbidden("CONFIRMATION_ACCESS_DENIED",
					"You do not have access to this confirmation");
		}
		if (!ConfirmationStatus.PENDING.name().equals(confirmation.status())) {
			throw ApiException.conflict("CONFIRMATION_NOT_PENDING",
					"Confirmation is not pending (current status: " + confirmation.status() + ")");
		}
		if (now.isAfter(confirmation.expiresAt())) {
			throw ApiException.conflict("CONFIRMATION_EXPIRED", "Confirmation has expired; prepare a new one");
		}

		RescheduleContext context = requireReschedulable(customerId, confirmation.orderId(),
				confirmation.newSlotId(), false, false);
		if (context.appointment().slotId() != confirmation.oldSlotId()) {
			throw ApiException.conflict("CONFIRMATION_STALE",
					"The appointment has changed since this confirmation was prepared");
		}

		int updated = this.confirmationRepository.markConfirmed(confirmationId, now);
		if (updated != 1) {
			throw ApiException.conflict("CONFIRMATION_NOT_PENDING",
					"Confirmation could not be marked as confirmed");
		}
		return this.confirmationRepository.findById(confirmationId)
				.orElseThrow(() -> new IllegalStateException("Confirmation disappeared after update"));
	}

	@Transactional
	public RescheduleResult reschedule(long customerId, RescheduleRequest request) {
		String key = request.idempotencyKey();
		String requestHash = Hashing.sha256Hex(request.orderId() + "|" + request.newSlotId() + "|"
				+ request.confirmationId());

		int claimed = this.idempotencyRepository.tryClaim(key, customerId, OPERATION, requestHash);
		if (claimed == 0) {
			return replayOrConflict(customerId, requestHash, key);
		}

		LocalDateTime now = LocalDateTime.now();
		RescheduleConfirmation confirmation = this.confirmationRepository
				.findByIdForUpdate(request.confirmationId())
				.orElseThrow(() -> ApiException.notFound("CONFIRMATION_NOT_FOUND",
						"Reschedule confirmation not found"));
		if (confirmation.customerId() != customerId) {
			throw ApiException.forbidden("CONFIRMATION_ACCESS_DENIED",
					"You do not have access to this confirmation");
		}
		if (ConfirmationStatus.CONSUMED.name().equals(confirmation.status())) {
			throw ApiException.conflict("CONFIRMATION_ALREADY_USED",
					"This confirmation has already been used for a reschedule");
		}
		if (!ConfirmationStatus.CONFIRMED.name().equals(confirmation.status())) {
			throw ApiException.conflict("CONFIRMATION_NOT_CONFIRMED",
					"Confirmation must be CONFIRMED before rescheduling (current status: "
							+ confirmation.status() + ")");
		}
		if (now.isAfter(confirmation.expiresAt())) {
			throw ApiException.conflict("CONFIRMATION_EXPIRED", "Confirmation has expired; prepare a new one");
		}
		if (confirmation.orderId() != request.orderId()
				|| confirmation.newSlotId() != request.newSlotId()) {
			throw ApiException.badRequest("CONFIRMATION_MISMATCH",
					"Reschedule request does not match the confirmed action");
		}

		RescheduleContext context = requireReschedulable(customerId, request.orderId(),
				request.newSlotId(), true, true);
		if (context.appointment().slotId() != confirmation.oldSlotId()) {
			throw ApiException.conflict("CONFIRMATION_STALE",
					"The appointment has changed since this confirmation was prepared");
		}

		AppointmentView previous = context.appointment();
		SlotView newSlot = context.slot();
		if (this.businessRepository.markSlotBooked(newSlot.id()) != 1) {
			throw ApiException.conflict("SLOT_UNAVAILABLE", "The requested slot is no longer available");
		}
		this.businessRepository.markSlotAvailable(previous.slotId());
		int updated = this.businessRepository.updateAppointment(previous.id(),
				newSlot.technicianId(), newSlot.id(), newSlot.startTime(), newSlot.endTime());
		if (updated != 1) {
			throw new IllegalStateException("Failed to update the appointment");
		}
		this.availableSlotsCache.evict(context.order().serviceItemId());
		if (this.confirmationRepository.markConsumed(confirmation.id(), now) != 1) {
			throw ApiException.conflict("CONFIRMATION_NOT_CONFIRMED",
					"Confirmation could not be consumed");
		}

		AppointmentView appointment = new AppointmentView(
				previous.id(),
				previous.orderId(),
				newSlot.id(),
				newSlot.technicianId(),
				newSlot.technicianName(),
				newSlot.startTime(),
				newSlot.endTime(),
				"SCHEDULED");
		String message = String.format("订单 #%d 的预约已改到 %s（%s）。", request.orderId(),
				formatRange(newSlot.startTime(), newSlot.endTime()), newSlot.technicianName());
		RescheduleResult result = new RescheduleResult(false, confirmation.id(), request.orderId(),
				previous, appointment, message);
		this.idempotencyRepository.complete(key, toJson(result));
		return result;
	}

	private RescheduleResult replayOrConflict(long customerId, String requestHash, String key) {
		IdempotencyRecord record = this.idempotencyRepository.findByKeyForUpdate(key)
				.orElseThrow(() -> new IllegalStateException("Idempotency record disappeared"));
		if (record.customerId() != customerId || !OPERATION.equals(record.operation())
				|| !requestHash.equals(record.requestHash())) {
			throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED",
					"This idempotency key was already used for a different request");
		}
		if ("SUCCEEDED".equals(record.status()) && record.responseJson() != null) {
			try {
				return this.objectMapper.readValue(record.responseJson(), RescheduleResult.class).asReplay();
			}
			catch (Exception ex) {
				throw new IllegalStateException("Could not deserialize idempotent response", ex);
			}
		}
		throw ApiException.conflict("REQUEST_IN_PROGRESS",
				"An identical request is being processed; retry with the same idempotency key later");
	}

	private RescheduleContext requireReschedulable(long customerId, long orderId, long newSlotId,
			boolean lockAppointment, boolean lockSlot) {
		OrderSummary order = this.businessRepository.findOrderBaseById(orderId)
				.orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND", "Order not found: " + orderId));
		if (order.customerId() != customerId) {
			throw ApiException.forbidden("ORDER_ACCESS_DENIED", "You do not have access to this order");
		}
		AppointmentView appointment = (lockAppointment
				? this.businessRepository.findAppointmentByOrderIdForUpdate(orderId)
				: this.businessRepository.findAppointmentByOrderId(orderId))
				.orElseThrow(() -> ApiException.conflict("NO_ACTIVE_APPOINTMENT",
						"Order has no appointment to reschedule"));
		if (!"SCHEDULED".equals(appointment.status())) {
			throw ApiException.conflict("NO_ACTIVE_APPOINTMENT", "Order has no active appointment");
		}
		SlotView slot = (lockSlot
				? this.businessRepository.findSlotByIdForUpdate(newSlotId)
				: this.businessRepository.findSlotById(newSlotId))
				.orElseThrow(() -> ApiException.notFound("SLOT_NOT_FOUND", "Slot not found: " + newSlotId));
		if (slot.serviceItemId() != order.serviceItemId()) {
			throw ApiException.badRequest("SLOT_SERVICE_MISMATCH",
					"The slot does not match the service of this order");
		}
		if (!"AVAILABLE".equals(slot.status())) {
			throw ApiException.conflict("SLOT_UNAVAILABLE", "The requested slot is no longer available");
		}
		if (!slot.startTime().isAfter(LocalDateTime.now())) {
			throw ApiException.conflict("SLOT_EXPIRED", "The requested slot has already started or passed");
		}
		return new RescheduleContext(order, appointment, slot);
	}

	private String buildSummary(RescheduleContext context) {
		return String.format("订单 #%d（%s）的预约：%s（%s）→ %s（%s）。确认后才会生效。",
				context.order().id(), context.order().serviceName(),
				formatRange(context.appointment().startTime(), context.appointment().endTime()),
				context.appointment().technicianName(),
				formatRange(context.slot().startTime(), context.slot().endTime()),
				context.slot().technicianName());
	}

	private String formatRange(LocalDateTime start, LocalDateTime end) {
		String endPart = end.toLocalDate().equals(start.toLocalDate())
				? TIME.format(end)
				: DATE_TIME.format(end);
		return DATE_TIME.format(start) + "–" + endPart;
	}

	private String toJson(RescheduleResult result) {
		try {
			return this.objectMapper.writeValueAsString(result);
		}
		catch (Exception ex) {
			throw new IllegalStateException("Could not serialize reschedule result", ex);
		}
	}

	private record RescheduleContext(OrderSummary order, AppointmentView appointment, SlotView slot) {
	}

}
