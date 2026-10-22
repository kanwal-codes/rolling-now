package com.rollingnow.ingest;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Component;

/**
 * Runs an ingest job from the command line, then exits:
 * {@code java -jar api.jar --job=sync-catalogue --limit=2000 --min-year=2015 --spring.main.web-application-type=none}
 * Jobs: sync-catalogue, sync-new, sync-providers.
 */
@Component
class JobRunner implements ApplicationRunner {

	private final ApplicationContext ctx;
	private final TmdbClient tmdb;
	private final CatalogueSync sync;

	JobRunner(ApplicationContext ctx, TmdbClient tmdb, CatalogueSync sync) {
		this.ctx = ctx;
		this.tmdb = tmdb;
		this.sync = sync;
	}

	@Override
	public void run(ApplicationArguments args) {
		var job = args.getOptionValues("job");
		if (job == null) {
			return;
		}
		int code = 0;
		if (!tmdb.enabled()) {
			System.err.println("TMDB_READ_TOKEN is not set. Export it or add it to your environment, then run the job again.");
			code = 2;
		}
		else {
			try {
				switch (job.get(0)) {
					case "sync-catalogue" -> sync.syncCatalogue(options(args));
					case "sync-new" -> sync.syncNew();
					case "sync-providers" -> sync.syncProviders();
					default -> {
						System.err.println("Unknown job '" + job.get(0) + "'. Use sync-catalogue, sync-new or sync-providers.");
						code = 2;
					}
				}
			}
			catch (RuntimeException e) {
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

	private static int num(ApplicationArguments a, String name, int fallback) {
		var v = a.getOptionValues(name);
		return v == null ? fallback : Integer.parseInt(v.get(0));
	}
}
