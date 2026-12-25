package com.serviceflow.confirmation;

import java.time.LocalDateTime;
import java.util.Optional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceflow.business.AppointmentView;
import com.serviceflow.business.BusinessRepository;
import com.serviceflow.common.ApiException;
import com.serviceflow.common.Hashing;
import com.serviceflow.redis.AvailableSlotsCache;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Pure unit tests with hand-written fakes. Mockito's inline mock maker cannot
 * self-attach in this sandboxed JDK 25 environment, so no mocking framework is
 * needed for these focused tests.
 */
class RescheduleServiceTest {

	private RecordingBusinessRepository businessRepository;
	private StubConfirmationRepository confirmationRepository;
	private StubIdempotencyRepository idempotencyRepository;
	private RescheduleService service;
	private ObjectMapper objectMapper;

	@BeforeEach
	void setUp() {
		this.businessRepository = new RecordingBusinessRepository();
		this.confirmationRepository = new StubConfirmationRepository();
		this.idempotencyRepository = new StubIdempotencyRepository();
		this.objectMapper = new ObjectMapper().findAndRegisterModules();
		this.service = new RescheduleService(this.businessRepository, this.confirmationRepository,
				this.idempotencyRepository, 600, new AvailableSlotsCache(null, 30));
	}

	@Test
	void rescheduleRejectsPendingConfirmationBeforeTouchingTheSlot() {
		RescheduleRequest request = new RescheduleRequest(1001L, 5004L, "conf-1", "idem-key-0001");
		this.idempotencyRepository.claimResult = 1;
		LocalDateTime now = LocalDateTime.now();
		this.confirmationRepository.forUpdate = new RescheduleConfirmation("conf-1", 1L, 1001L, 5001L, 5004L,
				"summary", "PENDING", now, now.plusMinutes(5), null, null);

		ApiException ex = assertThrows(ApiException.class, () -> this.service.reschedule(1L, request));

		assertEquals("CONFIRMATION_NOT_CONFIRMED", ex.code());
		assertEquals(0, this.businessRepository.markBookedCalls);
		assertEquals(0, this.businessRepository.markAvailableCalls);
		assertEquals(0, this.businessRepository.updateAppointmentCalls);
	}

	@Test
	void replayWithSameKeyAndSameRequestReturnsStoredResult() throws Exception {
		RescheduleRequest request = new RescheduleRequest(1001L, 5004L, "conf-1", "idem-key-0001");
		AppointmentView previous = new AppointmentView(3001L, 1001L, 5001L, 201L, "李阿姨",
				LocalDateTime.of(2026, 12, 27, 9, 0), LocalDateTime.of(2026, 12, 27, 11, 0), "SCHEDULED");
		AppointmentView next = new AppointmentView(3001L, 1001L, 5004L, 201L, "李阿姨",
				LocalDateTime.of(2026, 12, 28, 9, 0), LocalDateTime.of(2026, 12, 28, 11, 0), "SCHEDULED");
		RescheduleResult original = new RescheduleResult(false, "conf-1", 1001L, previous, next, "ok");
		String hash = Hashing.sha256Hex("1001|5004|conf-1");
		this.idempotencyRepository.claimResult = 0;
		this.idempotencyRepository.record = new IdempotencyRecord("idem-key-0001", 1L,
				"RESCHEDULE_APPOINTMENT", hash, "SUCCEEDED",
				this.objectMapper.writeValueAsString(original));

		RescheduleResult replay = this.service.reschedule(1L, request);

		assertTrue(replay.idempotentReplay());
		assertEquals(original.appointment(), replay.appointment());
		assertEquals(0, this.businessRepository.markBookedCalls);
		assertEquals(0, this.businessRepository.updateAppointmentCalls);
	}

	@Test
	void reusingIdempotencyKeyForDifferentRequestIsRejected() {
		RescheduleRequest request = new RescheduleRequest(1001L, 5004L, "conf-1", "idem-key-0001");
		this.idempotencyRepository.claimResult = 0;
		this.idempotencyRepository.record = new IdempotencyRecord("idem-key-0001", 1L,
				"RESCHEDULE_APPOINTMENT", Hashing.sha256Hex("different-request"),
				"SUCCEEDED", "{}");

		ApiException ex = assertThrows(ApiException.class, () -> this.service.reschedule(1L, request));

		assertEquals("IDEMPOTENCY_KEY_REUSED", ex.code());
	}

	private static class RecordingBusinessRepository extends BusinessRepository {

		int markBookedCalls;
		int markAvailableCalls;
		int updateAppointmentCalls;

		RecordingBusinessRepository() {
			super(null);
		}

		@Override
		public int markSlotBooked(long slotId) {
			this.markBookedCalls++;
			return 1;
		}

		@Override
		public int markSlotAvailable(long slotId) {
			this.markAvailableCalls++;
			return 1;
		}

		@Override
		public int updateAppointment(long appointmentId, long technicianId, long slotId,
				LocalDateTime startTime, LocalDateTime endTime) {
			this.updateAppointmentCalls++;
			return 1;
		}

	}

	private static class StubConfirmationRepository extends ConfirmationRepository {

		RescheduleConfirmation forUpdate;

		StubConfirmationRepository() {
			super(null);
		}

		@Override
		public Optional<RescheduleConfirmation> findByIdForUpdate(String id) {
			return Optional.ofNullable(this.forUpdate);
		}

	}

	private static class StubIdempotencyRepository extends IdempotencyRepository {

		int claimResult;
		IdempotencyRecord record;

		StubIdempotencyRepository() {
			super(null);
		}

		@Override
		public int tryClaim(String key, long customerId, String operation, String requestHash) {
			return this.claimResult;
		}

		@Override
		public Optional<IdempotencyRecord> findByKeyForUpdate(String key) {
			return Optional.ofNullable(this.record);
		}

	}

}
