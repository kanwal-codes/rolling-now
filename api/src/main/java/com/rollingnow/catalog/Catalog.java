package com.rollingnow.catalog;

import com.rollingnow.catalog.Views.Availability;
import com.rollingnow.catalog.Views.Credit;
import com.rollingnow.catalog.Views.Film;
import com.rollingnow.catalog.Views.FilmDetail;
import com.rollingnow.catalog.Views.Home;
import com.rollingnow.catalog.Views.NewFilms;
import com.rollingnow.catalog.Views.Person;
import com.rollingnow.catalog.Views.PersonDetail;
import com.rollingnow.catalog.Views.Provider;
import com.rollingnow.ingest.TmdbClient;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Read side of the catalogue. Everything the web shows about a film comes from here. */
@Service
public class Catalog {

	private static final Logger log = LoggerFactory.getLogger(Catalog.class);
	private static final String COLS = "m.id, m.title, m.release_date, m.runtime, m.overview, m.tagline, m.poster_path, m.backdrop_path, m.logo_path";
	/** A film is in a mood by its tags when it has them, by its genres otherwise. Needs "left join movie_tag t". */
	private static final String MOOD_MATCH = "((t.movie_id is not null and t.moods && cast(:tm as text[])) or (t.movie_id is null and m.genres && cast(:g as text[])))";
	private static final int PAGE_SIZE = 60;
	private static final List<String> STREAMING = List.of("flatrate", "free", "ads");

	private final JdbcClient db;
	private final TmdbClient tmdb;

	public Catalog(JdbcClient db, TmdbClient tmdb) {
		this.db = db;
		this.tmdb = tmdb;
	}

	private static Film film(ResultSet rs, String date, String job) throws SQLException {
		var released = rs.getDate("release_date");
		int runtime = rs.getInt("runtime");
		return new Film(Integer.toString(rs.getInt("id")), rs.getString("title"), released == null ? 0 : released.toLocalDate().getYear(),
				rs.wasNull() ? null : runtime, orEmpty(rs.getString("overview")), orEmpty(rs.getString("tagline")),
				Img.url(rs.getString("poster_path"), "w500"), Img.url(rs.getString("backdrop_path"), "w1280"),
				Img.url(rs.getString("backdrop_path"), "w780"), Img.url(rs.getString("logo_path"), "w500"), date, job);
	}

	private static final RowMapper<Film> FILM = (rs, i) -> film(rs, null, null);
	private static final RowMapper<Film> FILM_DATED = (rs, i) -> film(rs, rs.getString("d"), null);
	private static final RowMapper<Film> FILM_JOB = (rs, i) -> film(rs, null, rs.getString("job"));

	private static String orEmpty(String s) {
		return s == null ? "" : s;
	}

	public Home home() {
		var picks = db.sql("select " + COLS + " from movie m where m.backdrop_path is not null and coalesce(m.overview, '') <> '' and m.vote_count >= 200 order by m.popularity desc nulls last limit 6")
				.query(FILM).list();
		var trending = db.sql("select " + COLS + " from movie m where m.poster_path is not null order by m.popularity desc nulls last limit 24")
				.query(FILM).list();
		var moods = new LinkedHashMap<String, List<Film>>();
		Moods.GENRES.forEach((mood, genres) -> moods.put(mood, db.sql("select " + COLS + " from movie m left join movie_tag t on t.movie_id = m.id where m.poster_path is not null and " + MOOD_MATCH + " and m.vote_count >= 400 and m.vote_average >= 6.5 order by m.popularity desc nulls last limit 20")
				.param("g", genres.toArray(String[]::new)).param("tm", Moods.TAGS.get(mood).toArray(String[]::new)).query(FILM).list()));
		return new Home("tmdb", picks, trending, moods);
	}

	/** Cards for the given ids, in the order given. Ids that no longer exist are skipped. */
	public List<Film> films(List<Integer> ids) {
		if (ids.isEmpty()) {
			return List.of();
		}
		var byId = new HashMap<String, Film>();
		db.sql("select " + COLS + " from movie m where m.id in (:ids)").param("ids", ids).query(FILM).list().forEach(f -> byId.put(f.id(), f));
		return ids.stream().map(i -> byId.get(Integer.toString(i))).filter(java.util.Objects::nonNull).toList();
	}

	public Optional<FilmDetail> detail(int id) {
		return db.sql("select m.*, " + COLS.replace("m.id, ", "") + " from movie m where m.id = :id").param("id", id).query((rs, i) -> {
			var f = film(rs, null, null);
			var genres = list(rs, "genres");
			var vibe = vibe(id);
			var released = rs.getDate("release_date");
			int votes = rs.getInt("vote_count");
			double avg = rs.getDouble("vote_average");
			return new FilmDetail(f.id(), f.title(), f.year(), f.runtime(), f.overview(), f.tagline(), f.poster(), f.backdrop(), f.thumb(), f.logo(),
					genres, directors(id), cast(id), votes > 0 ? Math.round(avg * 10) / 10.0 : null, votes > 0 ? votes : null,
					certification(rs.getString("certifications")), released == null ? null : released.toString(),
					languageName(rs.getString("original_language")), list(rs, "countries"), vibe != null ? Moods.fromTags(vibe.moods()) : Moods.of(genres),
					similar(id, genres, list(rs, "keywords"), rs.getString("original_language")), availability(id), vibe);
		}).optional();
	}

	private List<Credit> directors(int id) {
		return db.sql("select p.id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = :id and mp.role = 'director' order by p.name")
				.param("id", id).query((rs, i) -> new Credit(Integer.toString(rs.getInt("id")), rs.getString("name"))).list();
	}

	private List<Person> cast(int id) {
		return db.sql("select p.id, p.name, p.profile_path, mp.character from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = :id and mp.role = 'cast' order by mp.billing limit 9")
				.param("id", id).query((rs, i) -> new Person(Integer.toString(rs.getInt("id")), rs.getString("name"), orEmpty(rs.getString("character")),
						Img.url(rs.getString("profile_path"), "w185"))).list();
	}

	private Views.Vibe vibe(int id) {
		return db.sql("select summary, moods, energy, emotional_intensity, pacing, romance_level, suspense, humor, contexts, confidence from movie_tag where movie_id = :id")
				.param("id", id).query((rs, i) -> new Views.Vibe(rs.getString("summary"), list(rs, "moods"), (Integer) rs.getObject("energy"), (Integer) rs.getObject("emotional_intensity"),
						rs.getString("pacing"), (Integer) rs.getObject("romance_level"), (Integer) rs.getObject("suspense"), list(rs, "humor"), list(rs, "contexts"), rs.getDouble("confidence")))
				.optional().orElse(null);
	}

	/** Nearest films by embedding when the film has one; otherwise same language, then shared genres, then shared keywords. */
	private List<Film> similar(int id, List<String> genres, List<String> keywords, String language) {
		var byVector = db.sql("select " + COLS + " from movie_embedding e join movie m on m.id = e.movie_id where e.movie_id <> :id and m.poster_path is not null and m.vote_count >= 50 order by e.embedding <=> (select embedding from movie_embedding where movie_id = :id) limit 10")
				.param("id", id).query(FILM).list();
		if (!byVector.isEmpty()) {
			return byVector;
		}
		if (genres.isEmpty()) {
			return List.of();
		}
		return db.sql("select " + COLS + " from movie m where m.id <> :id and m.poster_path is not null and m.genres && cast(:g as text[]) order by (m.original_language = :lang) desc, cardinality(array(select unnest(m.genres) intersect select unnest(cast(:g as text[])))) desc, cardinality(array(select unnest(m.keywords) intersect select unnest(cast(:k as text[])))) desc, m.popularity desc nulls last limit 10")
				.param("id", id).param("g", genres.toArray(String[]::new)).param("k", keywords.toArray(String[]::new)).param("lang", language).query(FILM).list();
	}

	private Map<String, Availability> availability(int id) {
		var byRegion = new LinkedHashMap<String, Map<String, List<Provider>>>();
		db.sql("select mp.region, mp.kind, p.id, p.name, p.logo_path from movie_provider mp join provider p on p.id = mp.provider_id where mp.movie_id = :id order by mp.region, p.name")
				.param("id", id).query((rs, i) -> {
					byRegion.computeIfAbsent(rs.getString("region"), r -> new HashMap<>()).computeIfAbsent(rs.getString("kind"), k -> new ArrayList<>())
							.add(new Provider(rs.getInt("id"), rs.getString("name"), Img.url(rs.getString("logo_path"), "w92")));
					return 0;
				}).list();
		var out = new LinkedHashMap<String, Availability>();
		byRegion.forEach((region, kinds) -> out.put(region, new Availability(kinds.getOrDefault("flatrate", List.of()), kinds.getOrDefault("free", List.of()),
				kinds.getOrDefault("ads", List.of()), kinds.getOrDefault("rent", List.of()), kinds.getOrDefault("buy", List.of()))));
		return out;
	}

	public List<Film> search(SearchQuery s) {
		var sql = new StringBuilder("select " + COLS + " from movie m left join movie_tag t on t.movie_id = m.id where m.poster_path is not null");
		var params = new HashMap<String, Object>();
		boolean text = s.q() != null && !s.q().isBlank();
		if (text) {
			sql.append(" and (m.title ilike :like or m.title % :q or exists (select 1 from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = m.id and p.name ilike :like))");
			params.put("q", s.q().trim());
			params.put("like", "%" + s.q().trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
		}
		if (s.mood() != null && Moods.GENRES.containsKey(s.mood())) {
			sql.append(" and ").append(MOOD_MATCH);
			params.put("g", Moods.GENRES.get(s.mood()).toArray(String[]::new));
			params.put("tm", Moods.TAGS.get(s.mood()).toArray(String[]::new));
		}
		if (s.runtimeMax() != null) {
			sql.append(" and m.runtime <= :rt");
			params.put("rt", s.runtimeMax());
		}
		if (s.decade() != null) {
			sql.append(" and m.release_date >= :d0 and m.release_date < :d1");
			params.put("d0", LocalDate.of(s.decade(), 1, 1));
			params.put("d1", LocalDate.of(s.decade() + 10, 1, 1));
		}
		if (s.providers() != null && !s.providers().isEmpty()) {
			sql.append(" and exists (select 1 from movie_provider mpv where mpv.movie_id = m.id and mpv.region = :region and mpv.provider_id in (:pids) and mpv.kind in (:kinds))");
			params.put("region", s.region() == null ? "CA" : s.region());
			params.put("pids", s.providers());
			params.put("kinds", STREAMING);
		}
		String sort = s.sort() == null ? "popular" : s.sort();
		if ("rating".equals(sort)) {
			sql.append(" and m.vote_count >= 1000 order by m.vote_average desc nulls last, m.vote_count desc");
		}
		else if ("newest".equals(sort)) {
			sql.append(" order by m.release_date desc nulls last");
		}
		else if (text) {
			sql.append(" order by greatest(similarity(m.title, :q), case when m.title ilike :like then 0.5 else 0 end) desc, m.popularity desc nulls last");
		}
		else {
			sql.append(" order by m.popularity desc nulls last");
		}
		sql.append(" limit ").append(PAGE_SIZE).append(" offset ").append(Math.max(0, s.page()) * PAGE_SIZE);
		return db.sql(sql.toString()).params(params).query(FILM).list();
	}

	/** Films whose feel is closest to a free-text description, e.g. "a warm hug after a terrible day". */
	public List<Film> vibe(float[] query, int limit) {
		var sb = new StringBuilder("[");
		for (int i = 0; i < query.length; i++) {
			sb.append(i == 0 ? "" : ",").append(query[i]);
		}
		return db.sql("select " + COLS + " from movie_embedding e join movie m on m.id = e.movie_id where m.poster_path is not null and m.vote_count >= 100 order by e.embedding <=> cast(:v as vector) limit :limit")
				.param("v", sb.append("]").toString()).param("limit", limit).query(FILM).list();
	}

	public NewFilms news(String region, List<Integer> providers) {
		var today = LocalDate.now();
		String theatrical = "select " + COLS + ", min(r.release_date)::text as d from movie m join movie_release r on r.movie_id = m.id where r.region = :region and r.type in (2, 3) and m.poster_path is not null and ";
		var nowPlaying = db.sql(theatrical + "r.release_date between :from and :today group by m.id order by m.popularity desc nulls last limit 20")
				.param("region", region).param("from", today.minusDays(45)).param("today", today).query(FILM_DATED).list();
		var upcoming = db.sql(theatrical + "r.release_date > :today group by m.id order by min(r.release_date), m.popularity desc nulls last limit 36")
				.param("region", region).param("today", today).query(FILM_DATED).list();
		List<Film> landed = providers.isEmpty() ? List.of() : db.sql("select " + COLS + ", m.release_date::text as d from movie m where m.poster_path is not null and m.release_date between :from and :today and exists (select 1 from movie_provider mpv where mpv.movie_id = m.id and mpv.region = :region and mpv.provider_id in (:pids) and mpv.kind in (:kinds)) order by m.release_date desc limit 24")
				.param("region", region).param("from", today.minusDays(150)).param("today", today).param("pids", providers).param("kinds", STREAMING)
				.query(FILM_DATED).list();
		return new NewFilms("tmdb", nowPlaying, upcoming, landed);
	}

	public Optional<PersonDetail> person(int id) {
		var row = db.sql("select id, name, profile_path, biography, birthday::text as birthday, place_of_birth, known_for, detail_synced_at from person where id = :id")
				.param("id", id).query((rs, i) -> new Object[] { rs.getString("name"), rs.getString("profile_path"), rs.getString("biography"),
						rs.getString("birthday"), rs.getString("place_of_birth"), rs.getString("known_for"), rs.getTimestamp("detail_synced_at") })
				.optional();
		if (row.isEmpty()) {
			return Optional.empty();
		}
		if (row.get()[6] == null && tmdb.enabled()) {
			fetchDetails(id);
			row = db.sql("select name, profile_path, biography, birthday::text as birthday, place_of_birth, known_for, detail_synced_at from person where id = :id")
					.param("id", id).query((rs, i) -> new Object[] { rs.getString("name"), rs.getString("profile_path"), rs.getString("biography"),
							rs.getString("birthday"), rs.getString("place_of_birth"), rs.getString("known_for"), rs.getTimestamp("detail_synced_at") })
					.optional();
		}
		var p = row.orElseThrow();
		var films = db.sql("select " + COLS + ", string_agg(distinct case when mp.role = 'director' then 'Director' else coalesce(nullif(mp.character, ''), 'Actor') end, ', ') as job from movie_person mp join movie m on m.id = mp.movie_id where mp.person_id = :id and m.poster_path is not null group by m.id order by m.popularity desc nulls last limit 36")
				.param("id", id).query(FILM_JOB).list();
		boolean mostlyDirected = films.stream().filter(f -> "Director".equals(f.job())).count() * 2 > films.size();
		String known = mostlyDirected ? "Directing" : p[5] != null ? (String) p[5] : "Acting";
		return Optional.of(new PersonDetail(Integer.toString(id), (String) p[0], Img.url((String) p[1], "w500"), known, orEmpty((String) p[2]),
				(String) p[3], (String) p[4], films, "tmdb"));
	}

	/** Biographies are fetched on first view, then kept. */
	private void fetchDetails(int id) {
		try {
			tmdb.person(id).ifPresent(t -> db.sql("update person set biography = :bio, birthday = cast(nullif(:birthday, '') as date), place_of_birth = :place, known_for = :known, profile_path = coalesce(:photo, profile_path), detail_synced_at = now() where id = :id")
					.param("bio", t.biography()).param("birthday", t.birthday() == null ? "" : t.birthday()).param("place", t.placeOfBirth())
					.param("known", t.knownForDepartment()).param("photo", t.profilePath()).param("id", id).update());
		}
		catch (RuntimeException e) {
			log.warn("Could not fetch person {}: {}", id, e.getMessage());
		}
	}

	public List<Provider> providers(String region) {
		return db.sql("select p.id, p.name, p.logo_path from provider p join provider_region pr on pr.provider_id = p.id where pr.region = :region order by pr.display_priority nulls last, p.name limit 36")
				.param("region", region).query((rs, i) -> new Provider(rs.getInt("id"), rs.getString("name"), Img.url(rs.getString("logo_path"), "w92"))).list();
	}

	private static List<String> list(ResultSet rs, String column) throws SQLException {
		var a = rs.getArray(column);
		return a == null ? List.of() : List.of((String[]) a.getArray());
	}

	private static String certification(String json) {
		if (json == null) {
			return null;
		}
		for (String region : List.of("CA", "US", "GB", "IN")) {
			var m = java.util.regex.Pattern.compile("\"" + region + "\"\\s*:\\s*\"([^\"]*)\"").matcher(json);
			if (m.find() && !m.group(1).isBlank()) {
				return m.group(1);
			}
		}
		return null;
	}

	private static String languageName(String code) {
		var name = Locale.forLanguageTag(code).getDisplayLanguage(Locale.ENGLISH);
		return name.isBlank() ? code : name;
	}
}
