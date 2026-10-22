package com.rollingnow.ingest;

import com.rollingnow.ingest.MovieBundle.MovieRow;
import java.sql.Date;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class CatalogueWriter {

	private final JdbcTemplate jdbc;

	public CatalogueWriter(JdbcTemplate jdbc) {
		this.jdbc = jdbc;
	}

	/** Idempotent: replaces everything stored for the film. */
	@Transactional
	public void upsert(MovieBundle b) {
		MovieRow m = b.movie();
		jdbc.update("""
				insert into movie (id, title, original_title, overview, tagline, release_date, runtime, original_language,
				  popularity, vote_average, vote_count, poster_path, backdrop_path, logo_path, genres, keywords, countries,
				  certifications, synced_at)
				values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::text[], ?::text[], ?::text[], ?::jsonb, now())
				on conflict (id) do update set title = excluded.title, original_title = excluded.original_title,
				  overview = excluded.overview, tagline = excluded.tagline, release_date = excluded.release_date,
				  runtime = excluded.runtime, original_language = excluded.original_language, popularity = excluded.popularity,
				  vote_average = excluded.vote_average, vote_count = excluded.vote_count, poster_path = excluded.poster_path,
				  backdrop_path = excluded.backdrop_path, logo_path = excluded.logo_path, genres = excluded.genres,
				  keywords = excluded.keywords, countries = excluded.countries, certifications = excluded.certifications,
				  synced_at = now()
				""", m.id(), m.title(), m.originalTitle(), m.overview(), m.tagline(),
				m.releaseDate() == null ? null : Date.valueOf(m.releaseDate()), m.runtime(), m.originalLanguage(), m.popularity(),
				m.voteAverage(), m.voteCount(), m.posterPath(), m.backdropPath(), m.logoPath(), pgArray(m.genres()),
				pgArray(m.keywords()), pgArray(m.countries()), json(m.certifications()));

		jdbc.batchUpdate("""
				insert into person (id, name, profile_path) values (?, ?, ?)
				on conflict (id) do update set name = excluded.name, profile_path = coalesce(excluded.profile_path, person.profile_path)
				""", b.people(), 100, (ps, p) -> {
			ps.setInt(1, p.id());
			ps.setString(2, p.name());
			ps.setString(3, p.profilePath());
		});
		jdbc.update("delete from movie_person where movie_id = ?", m.id());
		jdbc.batchUpdate("insert into movie_person (movie_id, person_id, role, character, billing) values (?, ?, ?, ?, ?)",
				b.credits(), 100, (ps, c) -> {
					ps.setInt(1, m.id());
					ps.setInt(2, c.personId());
					ps.setString(3, c.role());
					ps.setString(4, c.character());
					ps.setObject(5, c.billing());
				});

		jdbc.batchUpdate("""
				insert into provider (id, name, logo_path) values (?, ?, ?)
				on conflict (id) do update set name = excluded.name, logo_path = coalesce(excluded.logo_path, provider.logo_path)
				""", b.offers().stream().map(MovieBundle.OfferRow::provider).distinct().toList(), 100, (ps, p) -> {
			ps.setInt(1, p.id());
			ps.setString(2, p.name());
			ps.setString(3, p.logoPath());
		});
		jdbc.update("delete from movie_provider where movie_id = ?", m.id());
		jdbc.batchUpdate("""
				insert into movie_provider (movie_id, region, provider_id, kind) values (?, ?, ?, ?)
				on conflict do nothing
				""", b.offers(), 100, (ps, o) -> {
			ps.setInt(1, m.id());
			ps.setString(2, o.region());
			ps.setInt(3, o.provider().id());
			ps.setString(4, o.kind());
		});

		jdbc.update("delete from movie_release where movie_id = ?", m.id());
		jdbc.batchUpdate("insert into movie_release (movie_id, region, type, release_date) values (?, ?, ?, ?) on conflict do nothing",
				b.releases(), 100, (ps, r) -> {
					ps.setInt(1, m.id());
					ps.setString(2, r.region());
					ps.setInt(3, r.type());
					ps.setDate(4, Date.valueOf(r.date()));
				});
	}

	/** The provider catalogue for one region, in TMDB's display order. */
	@Transactional
	public void upsertRegionProviders(String region, List<Tmdb.Provider> providers) {
		jdbc.batchUpdate("""
				insert into provider (id, name, logo_path) values (?, ?, ?)
				on conflict (id) do update set name = excluded.name, logo_path = coalesce(excluded.logo_path, provider.logo_path)
				""", providers, 100, (ps, p) -> {
			ps.setInt(1, p.id());
			ps.setString(2, p.name());
			ps.setString(3, p.logoPath());
		});
		jdbc.batchUpdate("""
				insert into provider_region (provider_id, region, display_priority) values (?, ?, ?)
				on conflict (provider_id, region) do update set display_priority = excluded.display_priority
				""", providers, 100, (ps, p) -> {
			ps.setInt(1, p.id());
			ps.setString(2, region);
			ps.setObject(3, p.displayPriority());
		});
	}

	/** Ids from the list that were synced within the last {@code days} days. */
	public java.util.Set<Integer> freshIds(List<Integer> ids, int days) {
		if (ids.isEmpty()) {
			return java.util.Set.of();
		}
		return new java.util.HashSet<>(jdbc.queryForList(
				"select id from movie where id = any(?) and synced_at > now() - make_interval(days => ?)",
				Integer.class, ids.toArray(Integer[]::new), days));
	}

	private static String pgArray(List<String> l) {
		return l.stream().map(s -> "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"").collect(Collectors.joining(",", "{", "}"));
	}

	private static String json(java.util.Map<String, String> m) {
		return m.entrySet().stream().map(e -> "\"" + esc(e.getKey()) + "\":\"" + esc(e.getValue()) + "\"")
				.collect(Collectors.joining(",", "{", "}"));
	}

	private static String esc(String s) {
		return s.replace("\\", "\\\\").replace("\"", "\\\"");
	}
}
