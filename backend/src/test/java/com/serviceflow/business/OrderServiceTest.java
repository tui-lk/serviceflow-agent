package com.serviceflow.business;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import com.serviceflow.redis.AvailableSlotsCache;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class OrderServiceTest {

	@Test
	void filtersSlotsThatExpiredWhileTheCacheEntryWasStillAlive() {
		StubBusinessRepository repository = new StubBusinessRepository();
		MemorySlotsCache cache = new MemorySlotsCache();
		OrderService service = new OrderService(repository, cache);
		LocalDateTime now = LocalDateTime.now();
		SlotView expired = slot(6001L, now.minusMinutes(1));
		SlotView upcoming = slot(6002L, now.plusHours(2));
		cache.stored = List.of(expired, upcoming);

		List<SlotView> slots = service.listAvailableSlots(1L, 1001L);

		assertEquals(List.of(upcoming), slots);
		assertEquals(List.of(upcoming), cache.stored);
		assertEquals(0, repository.findAvailableCalls);
	}

	@Test
	void cacheMissQueriesWithTheCurrentTimeAndCachesOnlyReturnedSlots() {
		StubBusinessRepository repository = new StubBusinessRepository();
		MemorySlotsCache cache = new MemorySlotsCache();
		OrderService service = new OrderService(repository, cache);
		SlotView upcoming = slot(6002L, LocalDateTime.now().plusHours(2));
		repository.slots = List.of(upcoming);

		LocalDateTime before = LocalDateTime.now();
		List<SlotView> slots = service.listAvailableSlots(1L, 1001L);
		LocalDateTime after = LocalDateTime.now();

		assertEquals(List.of(upcoming), slots);
		assertEquals(1, repository.findAvailableCalls);
		assertNotNull(repository.requestedNow);
		assertFalse(repository.requestedNow.isBefore(before));
		assertFalse(repository.requestedNow.isAfter(after));
		assertEquals(List.of(upcoming), cache.stored);
	}

	private static SlotView slot(long id, LocalDateTime start) {
		return new SlotView(id, 101L, 201L, "李阿姨", start, start.plusHours(2), "AVAILABLE");
	}

	private static class StubBusinessRepository extends BusinessRepository {

		int findAvailableCalls;
		LocalDateTime requestedNow;
		List<SlotView> slots = List.of();
		private final LocalDateTime now = LocalDateTime.now();
		private final AppointmentView appointment = new AppointmentView(3001L, 1001L, 5001L, 201L, "李阿姨",
				this.now.plusDays(1), this.now.plusDays(1).plusHours(2), "SCHEDULED");
		private final OrderSummary order = new OrderSummary(1001L, 1L, 101L, "日常保洁", "合成地址", "SCHEDULED",
				this.now.minusDays(1), this.appointment);

		StubBusinessRepository() {
			super(null);
		}

		@Override
		public Optional<OrderSummary> findOrderBaseById(long orderId) {
			return Optional.of(this.order);
		}

		@Override
		public Optional<AppointmentView> findAppointmentByOrderId(long orderId) {
			return Optional.of(this.appointment);
		}

		@Override
		public List<SlotView> findAvailableSlots(long serviceItemId, LocalDateTime now) {
			this.findAvailableCalls++;
			this.requestedNow = now;
			return this.slots;
		}

	}

	private static class MemorySlotsCache extends AvailableSlotsCache {

		List<SlotView> stored;

		MemorySlotsCache() {
			super(null, 30);
		}

		@Override
		public Optional<List<SlotView>> get(long serviceItemId) {
			return Optional.ofNullable(this.stored);
		}

		@Override
		public void put(long serviceItemId, List<SlotView> slots) {
			this.stored = List.copyOf(slots);
		}

		@Override
		public void evict(long serviceItemId) {
			this.stored = null;
		}

	}

}
