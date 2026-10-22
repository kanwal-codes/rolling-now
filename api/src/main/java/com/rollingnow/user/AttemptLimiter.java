package com.rollingnow.user;

import java.util.ArrayDeque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/** Slows password guessing and mass sign-ups. ponytail: in memory, per instance; move to the database or Redis if the api is ever scaled out. */
@Component
class AttemptLimiter {

	private final ConcurrentHashMap<String, ArrayDeque<Long>> hits = new ConcurrentHashMap<>();

	/** True when this key has already used {@code max} attempts in the last {@code windowMs}. */
	boolean tooMany(String key, int max, long windowMs) {
		var q = hits.get(key);
		if (q == null) {
			return false;
		}
		synchronized (q) {
			long cutoff = System.currentTimeMillis() - windowMs;
			while (!q.isEmpty() && q.peekFirst() < cutoff) {
				q.pollFirst();
			}
			return q.size() >= max;
		}
	}

	void record(String key) {
		var q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
		synchronized (q) {
			q.addLast(System.currentTimeMillis());
		}
	}

	void clear(String key) {
		hits.remove(key);
	}
}
