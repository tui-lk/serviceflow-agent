package com.serviceflow.redis;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.serviceflow.business.SlotView;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * Short-TTL Redis cache for available slots. The database stays the source of truth;
 * any Redis outage simply means we read MySQL and continue.
 */
@Service
public class AvailableSlotsCache {

	private static final Logger log = LoggerFactory.getLogger(AvailableSlotsCache.class);
	private static final String KEY_PREFIX = "serviceflow:slots:";

	private final StringRedisTemplate redis;
	private final ObjectMapper objectMapper;
	private final Duration ttl;

	public AvailableSlotsCache(StringRedisTemplate redis,
			@Value("${serviceflow.redis.slot-cache-ttl-seconds:30}") long ttlSeconds) {
		this.redis = redis;
		this.objectMapper = new ObjectMapper().findAndRegisterModules();
		this.ttl = Duration.ofSeconds(Math.max(1, ttlSeconds));
	}

	public Optional<List<SlotView>> get(long serviceItemId) {
		if (this.redis == null) {
			return Optional.empty();
		}
		try {
			String json = this.redis.opsForValue().get(key(serviceItemId));
			if (json == null) {
				return Optional.empty();
			}
			List<SlotView> slots = this.objectMapper.readValue(json, new TypeReference<List<SlotView>>() {
			});
			return Optional.ofNullable(slots);
		}
		catch (Exception ex) {
			log.debug("Available slots cache read failed; using database instead: {}", ex.getClass().getSimpleName());
			return Optional.empty();
		}
	}

	public void put(long serviceItemId, List<SlotView> slots) {
		if (this.redis == null) {
			return;
		}
		try {
			this.redis.opsForValue().set(key(serviceItemId), this.objectMapper.writeValueAsString(slots), this.ttl);
		}
		catch (Exception ex) {
			log.debug("Available slots cache write failed: {}", ex.getClass().getSimpleName());
		}
	}

	public void evict(long serviceItemId) {
		if (this.redis == null) {
			return;
		}
		try {
			this.redis.delete(key(serviceItemId));
		}
		catch (Exception ex) {
			log.debug("Available slots cache eviction failed: {}", ex.getClass().getSimpleName());
		}
	}

	private String key(long serviceItemId) {
		return KEY_PREFIX + serviceItemId;
	}

}
