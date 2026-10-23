package com.rollingnow.personalize;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Candidate pools for the feed: film ids that pass simple filters, ordered by popularity, rating, release date or closeness to a vector. */
@Repository
public class FeedStore {

	public record Pool(List<String> languages, Integer minVotes, Integer maxVotes, Double minAvg, Integer maxRuntime, LocalDate since, List<String> genresAny, List<String> genresNot,
			List<String> tagMoodsAny, List<Integer> exclude, String order, float[] vector, int limit) {

		public static Pool popular(List<String> languages, List<Integer> exclude, int limit) {
			return new Pool(languages, 300, null, null, null, null, List.of(), List.of(), List.of(), exclude, "popularity", null, limit);
		}

		public Pool with(java.util.function.UnaryOperator<PoolBuilder> f) {
			return f.apply(new PoolBuilder(this)).build();
		}
	}

	/** Small helper so call sites read as "popular, but only..." instead of a thirteen-argument constructor. */
	public static final class PoolBuilder {
		Pool p;

		PoolBuilder(Pool p) {
			this.p = p;
		}

		public PoolBuilder votes(Integer min, Integer max) {
			p = new Pool(p.languages(), min, max, p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder avg(double min) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), min, p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder runtime(int max) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), max, p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder since(LocalDate d) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), d, p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder genres(List<String> any) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), any, p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder notGenres(List<String> not) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), not, p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder tagMoods(List<String> any) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), any, p.exclude(), p.order(), p.vector(), p.limit());
			return this;
		}

		public PoolBuilder order(String order) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), order, p.vector(), p.limit());
			return this;
		}

		public PoolBuilder nearest(float[] v) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), "vector", v, p.limit());
			return this;
		}

		public PoolBuilder limit(int n) {
			p = new Pool(p.languages(), p.minVotes(), p.maxVotes(), p.minAvg(), p.maxRuntime(), p.since(), p.genresAny(), p.genresNot(), p.tagMoodsAny(), p.exclude(), p.order(), p.vector(), n);
			return this;
		}

		Pool build() {
			return p;
		}
	}

	private final JdbcClient db;

	public FeedStore(JdbcClient db) {
		this.db = db;
	}

	public List<Integer> ids(Pool p) {
		return ids(p, Preferences.NONE, null, null);
	}

	/**
	 * @param prefs a person's standing preferences, applied on top of the pool: avoided genres, earliest year, rating and length caps
	 * @param people when set, only films featuring one of these people
	 * @param country when set, only films from this country
	 */
	public List<Integer> ids(Pool p, Preferences prefs, List<Integer> people, String country) {
		var sql = new StringBuilder("select m.id from movie m ");
		var params = new HashMap<String, Object>();
		boolean vector = "vector".equals(p.order()) && p.vector() != null;
		if (vector) {
			sql.append("join movie_embedding e on e.movie_id = m.id ");
			params.put("v", TasteStore.literal(p.vector()));
		}
		if (!p.tagMoodsAny().isEmpty()) {
			sql.append("join movie_tag t on t.movie_id = m.id ");
		}
		sql.append("where m.poster_path is not null and m.release_date <= current_date and m.runtime >= 40");
		if (p.languages() != null && !p.languages().isEmpty()) {
			sql.append(" and m.original_language in (:langs)");
			params.put("langs", p.languages());
		}
		if (p.minVotes() != null) {
			sql.append(" and m.vote_count >= :minv");
			params.put("minv", p.minVotes());
		}
		if (p.maxVotes() != null) {
			sql.append(" and m.vote_count <= :maxv");
			params.put("maxv", p.maxVotes());
		}
		if (p.minAvg() != null) {
			sql.append(" and m.vote_average >= :mina");
			params.put("mina", p.minAvg());
		}
		if (p.maxRuntime() != null) {
			sql.append(" and m.runtime <= :maxr");
			params.put("maxr", p.maxRuntime());
		}
		if (p.since() != null) {
			sql.append(" and m.release_date >= :since");
			params.put("since", p.since());
		}
		if (!p.genresAny().isEmpty()) {
			sql.append(" and m.genres && cast(:ga as text[])");
			params.put("ga", p.genresAny().toArray(String[]::new));
		}
		if (!p.genresNot().isEmpty()) {
			sql.append(" and not (m.genres && cast(:gn as text[]))");
			params.put("gn", p.genresNot().toArray(String[]::new));
		}
		if (!p.tagMoodsAny().isEmpty()) {
			sql.append(" and t.moods && cast(:tm as text[])");
			params.put("tm", p.tagMoodsAny().toArray(String[]::new));
		}
		if (!p.exclude().isEmpty()) {
			sql.append(" and m.id not in (:ex)");
			params.put("ex", p.exclude());
		}
		if (prefs != null) {
			if (!prefs.avoidGenres().isEmpty()) {
				sql.append(" and not (m.genres && cast(:pag as text[]))");
				params.put("pag", prefs.avoidGenres().toArray(String[]::new));
			}
			if (prefs.yearMin() != null) {
				sql.append(" and m.release_date >= make_date(:pym, 1, 1)");
				params.put("pym", prefs.yearMin());
			}
			if (prefs.runtimeMax() != null) {
				sql.append(" and m.runtime <= :prm");
				params.put("prm", prefs.runtimeMax());
			}
			if (prefs.certificationMax() != null) {
				sql.append(" and coalesce(array_position(cast(:pcerts as text[]), m.certifications ->> 'CA'), array_position(cast(:pcerts as text[]), m.certifications ->> 'US')) <= :pcmax");
				params.put("pcerts", com.rollingnow.chat.CriteriaValidator.CERTIFICATIONS.toArray(String[]::new));
				params.put("pcmax", com.rollingnow.chat.CriteriaValidator.CERTIFICATIONS.indexOf(prefs.certificationMax()) + 1);
			}
		}
		if (people != null && !people.isEmpty()) {
			sql.append(" and exists (select 1 from movie_person mp where mp.movie_id = m.id and mp.person_id in (:pp))");
			params.put("pp", people);
		}
		if (country != null) {
			sql.append(" and :pcountry = any(m.countries)");
			params.put("pcountry", country);
		}
		sql.append(switch (p.order()) {
			case "vector" -> vector ? " order by e.embedding <=> cast(:v as vector)" : " order by m.popularity desc nulls last";
			case "rating" -> " order by m.vote_average desc nulls last, m.vote_count desc";
			case "newest" -> " order by m.release_date desc";
			default -> " order by m.popularity desc nulls last";
		});
		sql.append(" limit ").append(p.limit());
		return db.sql(sql.toString()).params(params).query(Integer.class).list();
	}
}
