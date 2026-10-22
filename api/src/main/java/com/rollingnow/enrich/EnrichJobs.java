package com.rollingnow.enrich;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
public class EnrichJobs {

	private static final Logger log = LoggerFactory.getLogger(EnrichJobs.class);
	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final int EMBED_BATCH = 100;

	private final EnrichmentStore store;
	private final LlmProperties llm;
	private final EmbeddingClient embeddings;

	public EnrichJobs(EnrichmentStore store, LlmProperties llm, EmbeddingClient embeddings) {
		this.store = store;
		this.llm = llm;
		this.embeddings = embeddings;
	}

	public Tagger tagger(String provider) {
		return switch (provider) {
			case "anthropic" -> require(llm.anthropic(), provider, AnthropicTagger::new);
			case "cerebras" -> require(llm.cerebras(), provider, OpenAiCompatTagger::new);
			default -> throw new IllegalArgumentException("Unknown provider '" + provider + "'. Use anthropic or cerebras.");
		};
	}

	private static Tagger require(LlmProperties.Provider p, String name, java.util.function.Function<LlmProperties.Provider, Tagger> make) {
		if (p == null || !p.configured()) {
			throw new IllegalStateException("No API key for " + name + " (set " + (name.equals("anthropic") ? "ANTHROPIC_API_KEY" : "CEREBRAS_API_KEY") + ")");
		}
		return make.apply(p);
	}

	public record Stats(int done, int failed, long inputTokens, long outputTokens, long millis) {
	}

	/** Tags films and stores the result. Failures are counted and logged per film; they do not stop the run. */
	public Stats tagMovies(Tagger tagger, int limit, int concurrency, boolean force) {
		var films = store.pending(limit, force);
		log.info("Tagging {} films with {} (concurrency {})", films.size(), tagger.model(), concurrency);
		var done = new AtomicInteger();
		var failed = new AtomicInteger();
		var in = new AtomicLong();
		var out = new AtomicLong();
		long start = System.currentTimeMillis();
		run(films, concurrency, film -> {
			try {
				var r = tagger.tag(film);
				store.saveTags(film.id(), r.tags(), tagger.model());
				in.addAndGet(r.inputTokens());
				out.addAndGet(r.outputTokens());
				int n = done.incrementAndGet();
				if (n % 200 == 0) {
					log.info("{} / {} tagged ({} failed)", n, films.size(), failed.get());
				}
			}
			catch (RuntimeException e) {
				failed.incrementAndGet();
				log.warn("Film {} not tagged: {}", film.id(), e.getMessage());
			}
		});
		return new Stats(done.get(), failed.get(), in.get(), out.get(), System.currentTimeMillis() - start);
	}

	/** Runs every provider over the same stratified sample and writes the answers to a file. Nothing is stored in the database. */
	public Map<String, Stats> pilot(List<Tagger> taggers, int n, int concurrency, Path file) throws java.io.IOException {
		var sample = store.pilotSample(n);
		var rows = new LinkedHashMap<Integer, Map<String, Object>>();
		for (var f : sample) {
			var row = new LinkedHashMap<String, Object>();
			row.put("id", f.id());
			row.put("title", f.title());
			row.put("year", f.year());
			row.put("language", f.language());
			row.put("genres", f.genres());
			row.put("keywords", f.keywords());
			row.put("overview", f.overview());
			row.put("results", new java.util.concurrent.ConcurrentHashMap<String, Object>());
			rows.put(f.id(), row);
		}
		var stats = new LinkedHashMap<String, Stats>();
		for (var tagger : taggers) {
			var done = new AtomicInteger();
			var failed = new AtomicInteger();
			var in = new AtomicLong();
			var out = new AtomicLong();
			long start = System.currentTimeMillis();
			run(sample, concurrency, film -> {
				@SuppressWarnings("unchecked")
				var results = (Map<String, Object>) rows.get(film.id()).get("results");
				try {
					var r = tagger.tag(film);
					results.put(tagger.model(), Map.of("tags", r.tags(), "inputTokens", r.inputTokens(), "outputTokens", r.outputTokens()));
					in.addAndGet(r.inputTokens());
					out.addAndGet(r.outputTokens());
					done.incrementAndGet();
				}
				catch (RuntimeException e) {
					results.put(tagger.model(), Map.of("error", String.valueOf(e.getMessage())));
					failed.incrementAndGet();
				}
			});
			stats.put(tagger.model(), new Stats(done.get(), failed.get(), in.get(), out.get(), System.currentTimeMillis() - start));
		}
		Files.writeString(file, JSON.writerWithDefaultPrettyPrinter().writeValueAsString(new ArrayList<>(rows.values())));
		return stats;
	}

	/** Embeds tagged films whose embedding is missing or stale. */
	public int embedMovies(int limit) {
		if (!embeddings.enabled()) {
			throw new IllegalStateException("No OPENAI_API_KEY set");
		}
		var rows = store.needingEmbedding(limit);
		log.info("Embedding {} films", rows.size());
		int done = 0;
		for (int i = 0; i < rows.size(); i += EMBED_BATCH) {
			var batch = rows.subList(i, Math.min(rows.size(), i + EMBED_BATCH));
			var vectors = embeddings.embed(batch.stream().map(EnrichmentStore.EmbedRow::text).toList());
			for (int j = 0; j < batch.size(); j++) {
				store.saveEmbedding(batch.get(j).id(), vectors.get(j), batch.get(j).hash());
			}
			done += batch.size();
			log.info("{} / {} embedded", done, rows.size());
		}
		return done;
	}

	private static <T> void run(List<T> items, int concurrency, java.util.function.Consumer<T> task) {
		var gate = new Semaphore(Math.max(1, concurrency));
		try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
			var futures = new ArrayList<Future<?>>();
			for (T item : items) {
				gate.acquireUninterruptibly();
				futures.add(pool.submit(() -> {
					try {
						task.accept(item);
					}
					finally {
						gate.release();
					}
				}));
			}
			for (var f : futures) {
				try {
					f.get();
				}
				catch (Exception e) {
					throw new IllegalStateException(e);
				}
			}
		}
	}
}
