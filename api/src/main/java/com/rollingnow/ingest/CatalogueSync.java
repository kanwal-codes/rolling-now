package com.rollingnow.ingest;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** The ingest jobs. Idempotent and resumable: films synced recently are skipped, so a failed run can simply be re-run. */
@Service
public class CatalogueSync {

	private static final Logger log = LoggerFactory.getLogger(CatalogueSync.class);
	private static final int TMDB_PAGE_CAP = 500;
	private static final Set<String> LANGUAGES = Set.of("en", "hi");

	private final TmdbClient tmdb;
	private final CatalogueWriter writer;
	private final Set<String> regions;

	public CatalogueSync(TmdbClient tmdb, CatalogueWriter writer, IngestProperties props) {
		this.tmdb = tmdb;
		this.writer = writer;
		this.regions = Set.copyOf(props.regions());
	}

	/**
	 * @param limit maximum films to fetch in this run
	 * @param minYear oldest release year to include
	 * @param perSlice cap on films per (language, year) slice, so one busy year does not use the whole limit
	 * @param force refetch films even if synced within the last 7 days
	 */
	public record Options(int limit, int minYear, int perSlice, int minVotesEn, int minVotesHi, boolean force) {
		public static Options defaults() {
			return new Options(Integer.MAX_VALUE, 1950, 250, 300, 30, false);
		}
	}

	/** Slices discover by language and release year (past TMDB's 500-page cap), then fetches each film once. */
	public int syncCatalogue(Options o) {
		var ids = new LinkedHashSet<Integer>();
		int thisYear = LocalDate.now().getYear();
		slices:
		for (int year = thisYear; year >= o.minYear(); year--) {
			for (String lang : List.of("en", "hi")) {
				var sliceIds = new ArrayList<Integer>();
				for (int page = 1; page <= TMDB_PAGE_CAP && sliceIds.size() < o.perSlice(); page++) {
					var res = tmdb.discover(Map.of("with_original_language", lang, "primary_release_year", Integer.toString(year),
							"vote_count.gte", Integer.toString("hi".equals(lang) ? o.minVotesHi() : o.minVotesEn()),
							"sort_by", "popularity.desc", "include_adult", "false"), page);
					res.results().forEach(s -> sliceIds.add(s.id()));
					if (page >= res.totalPages()) {
						break;
					}
				}
				sliceIds.stream().limit(o.perSlice()).forEach(ids::add);
				if (ids.size() >= o.limit()) {
					break slices;
				}
			}
			log.info("Collected {} ids through {}", ids.size(), year);
		}
		return fetch(ids.stream().limit(o.limit()).toList(), o.force() ? 0 : 7);
	}

	/** Upcoming, now playing and recent releases in hi/en, refreshed daily. */
	public int syncNew() {
		var ids = new LinkedHashSet<Integer>();
		for (String region : regions) {
			for (int page = 1; page <= 3; page++) {
				tmdb.nowPlaying(region, page).results().forEach(s -> ids.add(s.id()));
				tmdb.upcoming(region, page).results().forEach(s -> ids.add(s.id()));
			}
		}
		for (int page = 1; page <= 5; page++) {
			tmdb.discover(Map.of("with_original_language", "en|hi", "primary_release_date.gte", LocalDate.now().minusDays(90).toString(),
					"primary_release_date.lte", LocalDate.now().plusDays(120).toString(), "sort_by", "popularity.desc",
					"include_adult", "false"), page).results().forEach(s -> ids.add(s.id()));
		}
		return fetch(List.copyOf(ids), 1);
	}

	/** Which streaming services exist in each region, in TMDB's display order. */
	public void syncProviders() {
		for (String region : regions) {
			writer.upsertRegionProviders(region, tmdb.providers(region).results());
			log.info("Providers synced for {}", region);
		}
	}

	private int fetch(List<Integer> ids, int freshDays) {
		Set<Integer> skip = freshDays > 0 ? writer.freshIds(ids, freshDays) : Set.of();
		var todo = ids.stream().filter(id -> !skip.contains(id)).toList();
		log.info("{} films to fetch ({} already fresh)", todo.size(), skip.size());
		int done = 0;
		for (int id : todo) {
			try {
				var movie = tmdb.movie(id);
				if (movie.isPresent() && LANGUAGES.contains(movie.get().originalLanguage())) {
					writer.upsert(MovieMapper.map(movie.get(), regions));
					done++;
				}
			}
			catch (RuntimeException e) {
				log.warn("Skipping film {}: {}", id, e.getMessage());
			}
			if ((done + 1) % 100 == 0) {
				log.info("{} / {} films stored", done, todo.size());
			}
		}
		log.info("Stored {} films", done);
		return done;
	}
}
