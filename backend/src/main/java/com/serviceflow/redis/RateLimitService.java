package com.serviceflow.redis;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * Fixed-window rate limiting backed by Redis. If Redis is unreachable it falls back to
 * an in-process window; the limiter is an operational guard, not part of business state.
 */
@Service
public class RateLimitService {

	private static final Logger log = LoggerFactory.getLogger(RateLimitService.class);
	private static final String KEY_PREFIX = "serviceflow:rate:";

	private final StringRedisTemplate redis;
	private final Map<String, LocalWindow> localWindows = new ConcurrentHashMap<>();

	public RateLimitService(StringRedisTemplate redis) {
		this.redis = redis;
	}

	public boolean tryAcquire(String key, int limit, Duration window) {
		if (limit <= 0) {
			return true;
		}
		if (this.redis != null) {
			try {
				Long count = this.redis.opsForValue().increment(KEY_PREFIX + key);
				if (count != null && count == 1L) {
					this.redis.expire(KEY_PREFIX + key, window);
				}
				return count == null || count <= limit;
			}
			catch (RuntimeException ex) {
				log.debug("Redis rate limiter unavailable; using local fallback: {}", ex.getClass().getSimpleName());
			}
		}
		return tryLocal(key, limit, window.toMillis());
	}

	private boolean tryLocal(String key, int limit, long windowMillis) {
		long now = System.currentTimeMillis();
		LocalWindow updated = this.localWindows.compute(key, (k, existing) -> {
			if (existing == null || now >= existing.resetAt()) {
				return new LocalWindow(1, now + windowMillis);
			}
			return new LocalWindow(existing.count() + 1, existing.resetAt());
		});
		return updated.count() <= limit;
	}

	private record LocalWindow(int count, long resetAt) {

	}

}
