package com.rollingnow.user;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** The rules for how often someone may try to sign in or sign up. */
@Component
public class AttemptGate {

	private static final long WINDOW = 15 * 60 * 1000L;
	private final AttemptLimiter limiter;

	AttemptGate(AttemptLimiter limiter) {
		this.limiter = limiter;
	}

	/** At most 8 wrong passwords per address and email in 15 minutes. */
	public void beforeLogin(String key) {
		if (limiter.tooMany("login|" + key, 8, WINDOW)) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many tries. Wait a few minutes and try again.");
		}
	}

	public void failedLogin(String key) {
		limiter.record("login|" + key);
	}

	public void succeeded(String key) {
		limiter.clear("login|" + key);
	}

	/** At most 10 new accounts per address per hour. */
	public void beforeRegister(String ip) {
		if (limiter.tooMany("register|" + ip, 10, 60 * 60 * 1000L)) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many accounts created from here. Try again later.");
		}
		limiter.record("register|" + ip);
	}
}
