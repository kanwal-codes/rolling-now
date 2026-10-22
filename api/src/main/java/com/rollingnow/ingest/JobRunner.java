package com.rollingnow.ingest;

import com.rollingnow.chat.ChatEval;
import com.rollingnow.enrich.EnrichJobs;
import java.nio.file.Path;
import java.util.Arrays;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Component;

/**
 * Runs a job from the command line, then exits:
 * {@code java -jar api.jar --job=sync-catalogue --limit=2000 --min-year=2015 --spring.main.web-application-type=none}
 * Ingest jobs (need TMDB_READ_TOKEN): sync-catalogue, sync-new, sync-providers.
 * Enrichment jobs (need LLM keys): pilot-tags, tag-movies, embed-movies.
 */
@Component
class JobRunner implements ApplicationRunner {

	private final ApplicationContext ctx;
	private final TmdbClient tmdb;
	private final CatalogueSync sync;
	private final EnrichJobs enrich;
	private final ChatEval chatEval;

	JobRunner(ApplicationContext ctx, TmdbClient tmdb, CatalogueSync sync, EnrichJobs enrich, ChatEval chatEval) {
		this.chatEval = chatEval;
		this.ctx = ctx;
		this.tmdb = tmdb;
		this.sync = sync;
		this.enrich = enrich;
	}

	@Override
	public void run(ApplicationArguments args) {
		var job = args.getOptionValues("job");
		if (job == null) {
			return;
		}
		int code = 0;
		if (job.get(0).startsWith("sync-") && !tmdb.enabled()) {
			System.err.println("TMDB_READ_TOKEN is not set. Export it or add it to your environment, then run the job again.");
			code = 2;
		}
		else {
			try {
				switch (job.get(0)) {
					case "sync-catalogue" -> sync.syncCatalogue(options(args));
					case "sync-new" -> sync.syncNew();
					case "sync-providers" -> sync.syncProviders();
					case "pilot-tags" -> {
						var file = Path.of(str(args, "out", "/tmp/pilot-tags.json"));
						var taggers = Arrays.stream(str(args, "providers", "anthropic,cerebras").split(",")).map(enrich::tagger).toList();
						enrich.pilot(taggers, num(args, "n", 100), num(args, "concurrency", 6), file)
								.forEach((model, st) -> System.out.println("PILOT " + model + " " + st));
						System.out.println("PILOT wrote " + file);
					}
					case "tag-movies" -> System.out.println("TAGGED " + enrich.tagMovies(enrich.tagger(str(args, "provider", "anthropic")),
							num(args, "limit", Integer.MAX_VALUE), num(args, "concurrency", 8), args.containsOption("force")));
					case "eval-chat" -> System.out.println(chatEval.run(Path.of(str(args, "golden", "eval/golden.json")), Path.of(str(args, "out", "/tmp/eval-chat.json"))));
					case "embed-movies" -> System.out.println("EMBEDDED " + enrich.embedMovies(num(args, "limit", Integer.MAX_VALUE)));
					default -> {
						System.err.println("Unknown job '" + job.get(0) + "'. Use sync-catalogue, sync-new, sync-providers, pilot-tags, tag-movies, embed-movies or eval-chat.");
						code = 2;
					}
				}
			}
			catch (Exception e) {
				e.printStackTrace();
				code = 1;
			}
		}
		int exit = code;
		System.exit(SpringApplication.exit(ctx, () -> exit));
	}

	private static CatalogueSync.Options options(ApplicationArguments a) {
		var d = CatalogueSync.Options.defaults();
		return new CatalogueSync.Options(num(a, "limit", d.limit()), num(a, "min-year", d.minYear()), num(a, "per-slice", d.perSlice()),
				num(a, "min-votes-en", d.minVotesEn()), num(a, "min-votes-hi", d.minVotesHi()), a.containsOption("force"));
	}

	private static String str(ApplicationArguments a, String name, String fallback) {
		var v = a.getOptionValues(name);
		return v == null ? fallback : v.get(0);
	}

	private static int num(ApplicationArguments a, String name, int fallback) {
		var v = a.getOptionValues(name);
		return v == null ? fallback : Integer.parseInt(v.get(0));
	}
}
