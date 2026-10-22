package com.rollingnow.ingest;

import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.RestClient;

/** Thin TMDB v3 client: bearer auth, a request-rate throttle, and retries on 429 and 5xx. The token is never logged. */
@Component
public class TmdbClient {

	private static final Logger log = LoggerFactory.getLogger(TmdbClient.class);
	private static final int ATTEMPTS = 4;

	private final RestClient http;
	private final TmdbProperties props;
	private final long minIntervalNanos;
	private long nextSlot = System.nanoTime();

	@Autowired
	public TmdbClient(TmdbProperties props) {
		this(props, RestClient.builder());
	}

	/** Tests pass a builder bound to a MockRestServiceServer. */
	public TmdbClient(TmdbProperties props, RestClient.Builder builder) {
		this.props = props;
		this.minIntervalNanos = props.requestsPerSecond() > 0 ? 1_000_000_000L / props.requestsPerSecond() : 0;
		this.http = builder.baseUrl(props.baseUrl())
				.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + (props.readToken() == null ? "" : props.readToken()))
				.defaultHeader(HttpHeaders.ACCEPT, "application/json").build();
	}

	public boolean enabled() {
		return props.hasToken();
	}

	public Tmdb.Page<Tmdb.Summary> discover(Map<String, String> params, int page) {
		return get("/discover/movie", withPage(params, page), new ParameterizedTypeReference<Tmdb.Page<Tmdb.Summary>>() {
		}).orElseThrow();
	}

	public Tmdb.Page<Tmdb.Summary> nowPlaying(String region, int page) {
		return get("/movie/now_playing", withPage(Map.of("region", region), page), new ParameterizedTypeReference<Tmdb.Page<Tmdb.Summary>>() {
		}).orElseThrow();
	}

	public Tmdb.Page<Tmdb.Summary> upcoming(String region, int page) {
		return get("/movie/upcoming", withPage(Map.of("region", region), page), new ParameterizedTypeReference<Tmdb.Page<Tmdb.Summary>>() {
		}).orElseThrow();
	}

	/** One call with everything the catalogue stores. Empty when TMDB has no such film. */
	public Optional<Tmdb.Movie> movie(int id) {
		return get("/movie/" + id, Map.of("append_to_response", "credits,keywords,release_dates,watch/providers,images",
				"include_image_language", "en,null"), new ParameterizedTypeReference<Tmdb.Movie>() {
				});
	}

	public Optional<Tmdb.Person> person(int id) {
		return get("/person/" + id, Map.of(), new ParameterizedTypeReference<Tmdb.Person>() {
		});
	}

	public Tmdb.ProviderList providers(String region) {
		return get("/watch/providers/movie", Map.of("watch_region", region), new ParameterizedTypeReference<Tmdb.ProviderList>() {
		}).orElseThrow();
	}

	private static Map<String, String> withPage(Map<String, String> params, int page) {
		var all = new java.util.HashMap<>(params);
		all.put("page", Integer.toString(page));
		return all;
	}

	private <T> Optional<T> get(String path, Map<String, String> params, ParameterizedTypeReference<T> type) {
		for (int attempt = 1;; attempt++) {
			throttle();
			try {
				return Optional.ofNullable(http.get().uri(b -> {
					b.path(path);
					params.forEach(b::queryParam);
					return b.build();
				}).retrieve().body(type));
			}
			catch (HttpClientErrorException.NotFound e) {
				return Optional.empty();
			}
			catch (HttpClientErrorException.TooManyRequests e) {
				if (attempt == ATTEMPTS) {
					throw e;
				}
				var retryAfter = e.getResponseHeaders() == null ? null : e.getResponseHeaders().getFirst(HttpHeaders.RETRY_AFTER);
				pause(retryAfter != null ? Long.parseLong(retryAfter) * 1000 : backoff(attempt));
			}
			catch (HttpServerErrorException e) {
				if (attempt == ATTEMPTS) {
					throw e;
				}
				log.warn("TMDB {} returned {}, retrying", path, e.getStatusCode().value());
				pause(backoff(attempt));
			}
		}
	}

	private static long backoff(int attempt) {
		return 500L * (1L << (attempt - 1));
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

	/** Spaces requests evenly. Single-threaded use, so a simple slot counter is enough. */
	private synchronized void throttle() {
		if (minIntervalNanos == 0) {
			return;
		}
		long now = System.nanoTime();
		long wait = nextSlot - now;
		nextSlot = Math.max(now, nextSlot) + minIntervalNanos;
		if (wait > 0) {
			pause(wait / 1_000_000);
		}
	}
}
