package com.rollingnow.enrich;

import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;

/** Retries 429 and 5xx with exponential backoff (honouring Retry-After). Everything else fails straight away. */
final class HttpRetry {

	private static final Logger log = LoggerFactory.getLogger(HttpRetry.class);
	private static final int ATTEMPTS = 5;

	private HttpRetry() {
	}

	static <T> T call(String what, Supplier<T> request) {
		for (int attempt = 1;; attempt++) {
			try {
				return request.get();
			}
			catch (HttpClientErrorException.TooManyRequests e) {
				if (attempt == ATTEMPTS) {
					throw e;
				}
				var header = e.getResponseHeaders() == null ? null : e.getResponseHeaders().getFirst("Retry-After");
				long wait = header != null && header.matches("\\d+") ? Long.parseLong(header) * 1000 : backoff(attempt);
				log.warn("{} rate limited, waiting {} ms", what, wait);
				pause(wait);
			}
			catch (HttpServerErrorException e) {
				if (attempt == ATTEMPTS) {
					throw e;
				}
				pause(backoff(attempt));
			}
		}
	}

	private static long backoff(int attempt) {
		return 1000L * (1L << (attempt - 1));
	}

	private static void pause(long millis) {
		try {
			Thread.sleep(millis);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}
}
