package com.rollingnow.chat;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Hard filters in SQL, then either nearest by embedding (when there is a feeling to match) or most popular. Soft preferences are the ranker's job. */
@Repository
public class Retrieval {

	static final int CANDIDATES = 200;
	private static final int MIN_VOTES = 50;
	private static final int FEATURE_FLOOR = 40;
	private static final double TITLE_MATCH = 0.4;

	private final JdbcClient db;
	private volatile double mean = 0;
	private volatile long meanAt = 0;

	public Retrieval(JdbcClient db) {
		this.db = db;
	}

	/** Only films streaming (subscription, free or with ads) on one of these services in this region. */
	public record Availability(String region, List<Integer> providers) {
	}

	public List<Candidate> candidates(Criteria c, List<Integer> personIds, float[] queryVector, Set<Integer> exclude, boolean anyGenre, boolean random) {
		return candidates(c, personIds, queryVector, exclude, anyGenre, random, null);
	}

	/** @param queryVector when set, candidates are the nearest films to it; films without an embedding are skipped */
	public List<Candidate> candidates(Criteria c, List<Integer> personIds, float[] queryVector, Set<Integer> exclude, boolean anyGenre, boolean random, Availability avail) {
		var sql = new StringBuilder("select m.id, m.title, extract(year from m.release_date)::int as year, m.runtime, m.original_language, m.genres, t.moods, t.energy, "
				+ "t.emotional_intensity, t.romance_level, t.humor, t.suspense, t.ending, t.contexts, coalesce(t.confidence, 0) as confidence, t.summary, "
				+ "coalesce(m.vote_average, 0) as vote_average, coalesce(m.vote_count, 0) as vote_count, coalesce(m.popularity, 0) as popularity, m.countries");
		var params = new HashMap<String, Object>();
		if (queryVector != null) {
			sql.append(", 1 - (e.embedding <=> cast(:qv as vector)) as sim from movie m join movie_embedding e on e.movie_id = m.id");
			params.put("qv", literal(queryVector));
		}
		else {
			sql.append(", null::float8 as sim from movie m");
		}
		sql.append(" left join movie_tag t on t.movie_id = m.id where m.poster_path is not null and m.release_date <= current_date and m.vote_count >= :minVotes");
		params.put("minVotes", random ? 300 : MIN_VOTES);
		if (!c.languages().isEmpty()) {
			sql.append(" and m.original_language in (:langs)");
			params.put("langs", c.languages());
		}
		if (!c.genresInclude().isEmpty()) {
			sql.append(anyGenre ? " and m.genres && cast(:gi as text[])" : " and m.genres @> cast(:gi as text[])");
			params.put("gi", c.genresInclude().toArray(String[]::new));
		}
		if (!c.genresExclude().isEmpty()) {
			sql.append(" and not (m.genres && cast(:ge as text[]))");
			params.put("ge", c.genresExclude().toArray(String[]::new));
		}
		// Shorts are not what "a movie" means, so there is a 40 minute floor unless the person asks for something shorter.
		int floor = c.runtimeMin() != null ? Math.min(c.runtimeMin(), FEATURE_FLOOR) : c.runtimeMax() != null && c.runtimeMax() <= 45 ? 0 : FEATURE_FLOOR;
		sql.append(" and (m.runtime is null or m.runtime >= :rmin)");
		params.put("rmin", floor);
		if (c.runtimeMin() != null && c.runtimeMin() > FEATURE_FLOOR) {
			sql.append(" and m.runtime >= :rminReq");
			params.put("rminReq", c.runtimeMin());
		}
		if (c.runtimeMax() != null) {
			sql.append(" and m.runtime <= :rmax");
			params.put("rmax", c.runtimeMax());
		}
		if (c.yearMin() != null) {
			sql.append(" and extract(year from m.release_date) >= :ymin");
			params.put("ymin", c.yearMin());
		}
		if (c.yearMax() != null) {
			sql.append(" and extract(year from m.release_date) <= :ymax");
			params.put("ymax", c.yearMax());
		}
		if (c.certificationMax() != null) {
			// A film with no known certification is excluded: "family friendly" must not mean "unrated".
			sql.append(" and coalesce(array_position(cast(:certs as text[]), m.certifications ->> 'CA'), array_position(cast(:certs as text[]), m.certifications ->> 'US')) <= :cmax");
			params.put("certs", CriteriaValidator.CERTIFICATIONS.toArray(String[]::new));
			params.put("cmax", CriteriaValidator.CERTIFICATIONS.indexOf(c.certificationMax()) + 1);
		}
		if (!personIds.isEmpty()) {
			sql.append(" and exists (select 1 from movie_person mp where mp.movie_id = m.id and mp.person_id in (:pids))");
			params.put("pids", personIds);
		}
		if (avail != null && !avail.providers().isEmpty()) {
			sql.append(" and exists (select 1 from movie_provider mp where mp.movie_id = m.id and mp.region = :availRegion and mp.provider_id in (:availIds) and mp.kind in ('flatrate', 'free', 'ads'))");
			params.put("availRegion", avail.region());
			params.put("availIds", avail.providers());
		}
		if (!exclude.isEmpty()) {
			sql.append(" and m.id not in (:ex)");
			params.put("ex", exclude);
		}
		sql.append(queryVector != null ? " order by e.embedding <=> cast(:qv as vector)" : random ? " order by random()" : " order by m.popularity desc nulls last");
		sql.append(" limit ").append(CANDIDATES);
		return db.sql(sql.toString()).params(params).query((rs, i) -> candidate(rs)).list();
	}

	private static Candidate candidate(ResultSet rs) throws SQLException {
		double sim = rs.getDouble("sim");
		boolean hasSim = !rs.wasNull();
		return new Candidate(rs.getInt("id"), rs.getString("title"), rs.getInt("year"), (Integer) rs.getObject("runtime"), rs.getString("original_language"),
				strings(rs, "genres"), rs.getArray("moods") == null ? null : strings(rs, "moods"), (Integer) rs.getObject("energy"), (Integer) rs.getObject("emotional_intensity"),
				(Integer) rs.getObject("romance_level"), rs.getArray("humor") == null ? null : strings(rs, "humor"), (Integer) rs.getObject("suspense"), rs.getString("ending"),
				rs.getArray("contexts") == null ? null : strings(rs, "contexts"), rs.getDouble("confidence"), rs.getDouble("vote_average"), rs.getInt("vote_count"),
				rs.getDouble("popularity"), hasSim ? sim : null, null, rs.getString("summary"), strings(rs, "countries"));
	}

	private static List<String> strings(ResultSet rs, String col) throws SQLException {
		Array a = rs.getArray(col);
		return a == null ? List.of() : List.of((String[]) a.getArray());
	}

	/** Which of these films feature any of these people (as cast or director). */
	public Set<Integer> filmsWithPeople(List<Integer> personIds, List<Integer> filmIds) {
		if (personIds.isEmpty() || filmIds.isEmpty()) {
			return Set.of();
		}
		return new java.util.HashSet<>(db.sql("select distinct movie_id from movie_person where person_id in (:p) and movie_id in (:f)").param("p", personIds).param("f", filmIds).query(Integer.class).list());
	}

	/** Best-matching person for each name (trigram similarity, most credited wins ties). Names that match nothing are skipped. */
	public List<Integer> resolvePeople(List<String> names) {
		var ids = new ArrayList<Integer>();
		for (String name : names) {
			db.sql("select p.id from person p where similarity(p.name, :n) > :t order by similarity(p.name, :n) desc, (select count(*) from movie_person mp where mp.person_id = p.id) desc limit 1")
					.param("n", name).param("t", TITLE_MATCH).query(Integer.class).optional().ifPresent(ids::add);
		}
		return ids;
	}

	public List<String> unresolvedPeople(List<String> names, List<Integer> resolved) {
		if (names.size() == resolved.size()) {
			return List.of();
		}
		var missing = new ArrayList<String>();
		for (String name : names) {
			if (resolvePeople(List.of(name)).isEmpty()) {
				missing.add(name);
			}
		}
		return missing;
	}

	/** The catalogue film a title most likely refers to, or empty. */
	public Optional<Integer> resolveTitle(String title) {
		return db.sql("select id from movie where title % :t or title ilike :like order by greatest(similarity(title, :t), case when title ilike :like then 0.6 else 0 end) desc, popularity desc nulls last limit 1")
				.param("t", title).param("like", title).query(Integer.class).optional();
	}

	public Optional<float[]> embeddingOf(int movieId) {
		return db.sql("select embedding::text from movie_embedding where movie_id = :id").param("id", movieId).query(String.class).optional().map(Retrieval::parse);
	}

	public Map<Integer, float[]> embeddings(List<Integer> ids) {
		var out = new HashMap<Integer, float[]>();
		if (!ids.isEmpty()) {
			db.sql("select movie_id, embedding::text as v from movie_embedding where movie_id in (:ids)").param("ids", ids)
					.query((rs, i) -> out.put(rs.getInt("movie_id"), parse(rs.getString("v")))).list();
		}
		return out;
	}

	/** Average rating of the catalogue, the prior for the Bayesian quality term. Cached for an hour. */
	public double catalogueMean() {
		if (System.currentTimeMillis() - meanAt > 3_600_000) {
			mean = db.sql("select coalesce(avg(vote_average), 6.5) from movie where vote_count >= :v").param("v", MIN_VOTES).query(Double.class).single();
			meanAt = System.currentTimeMillis();
		}
		return mean;
	}

	static String literal(float[] v) {
		var sb = new StringBuilder("[");
		for (int i = 0; i < v.length; i++) {
			sb.append(i == 0 ? "" : ",").append(v[i]);
		}
		return sb.append("]").toString();
	}

	static float[] parse(String text) {
		String[] parts = text.substring(1, text.length() - 1).split(",");
		float[] v = new float[parts.length];
		for (int i = 0; i < v.length; i++) {
			v[i] = Float.parseFloat(parts[i]);
		}
		return v;
	}
}
