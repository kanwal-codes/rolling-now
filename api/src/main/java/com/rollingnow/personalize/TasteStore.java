package com.rollingnow.personalize;

import com.rollingnow.personalize.TasteModel.Signal;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** Reads what the taste model needs from the database, and keeps the stored profile in step. */
@Repository
public class TasteStore {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final JdbcClient db;

	public TasteStore(JdbcClient db) {
		this.db = db;
	}

	private static List<String> list(ResultSet rs, String col) throws SQLException {
		Array a = rs.getArray(col);
		return a == null ? List.of() : List.of((String[]) a.getArray());
	}

	/** Features for the given films. Films that no longer exist are simply absent. */
	public Map<Integer, MovieFeatures> features(List<Integer> ids) {
		var out = new HashMap<Integer, MovieFeatures>();
		if (ids.isEmpty()) {
			return out;
		}
		var directors = new HashMap<Integer, List<String>>();
		db.sql("select mp.movie_id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.role = 'director' and mp.movie_id in (:ids)").param("ids", ids)
				.query((rs, i) -> directors.computeIfAbsent(rs.getInt(1), k -> new ArrayList<>()).add(rs.getString(2))).list();
		db.sql("select m.id, m.original_language, m.genres, t.moods, coalesce(t.confidence, 0) as conf, extract(year from m.release_date)::int as year, m.runtime, "
				+ "coalesce(m.vote_average, 0) as va, coalesce(m.vote_count, 0) as vc, e.embedding::text as emb from movie m left join movie_tag t on t.movie_id = m.id "
				+ "left join movie_embedding e on e.movie_id = m.id where m.id in (:ids)").param("ids", ids).query((rs, i) -> {
					int year = rs.getInt("year");
					int decade = rs.wasNull() ? 0 : year / 10 * 10;
					int runtime = rs.getInt("runtime");
					Integer rt = rs.wasNull() ? null : runtime;
					String emb = rs.getString("emb");
					int id = rs.getInt("id");
					out.put(id, new MovieFeatures(id, rs.getString("original_language"), list(rs, "genres"), list(rs, "moods"), rs.getDouble("conf"), decade, rt,
							directors.getOrDefault(id, List.of()), rs.getDouble("va"), rs.getInt("vc"), emb == null ? null : parse(emb)));
					return 0;
				}).list();
		return out;
	}

	/** Everything this person has reacted to, as weighted signals. Love +1, Worth it +0.6, saved +0.3, Not for me -0.8. Watched alone counts for nothing. */
	public List<Signal> signals(UUID user) {
		record Row(int id, double weight, double ageDays) {
		}
		var rows = db.sql("""
				select tmdb_id,
				  (case rating when 'love' then 1.0 when 'pass' then -0.8 else 0 end) + (case when verdict = 2 then 0.6 else 0 end) + (case when saved then 0.3 else 0 end) as w,
				  extract(epoch from (now() - updated_at)) / 86400.0 as age
				from user_title where user_id = :u and media_type = 'movie'
				""").param("u", user).query((rs, i) -> new Row(rs.getInt(1), rs.getDouble(2), rs.getDouble(3))).list();
		var feats = features(rows.stream().map(Row::id).toList());
		var out = new ArrayList<Signal>();
		for (var r : rows) {
			var f = feats.get(r.id());
			if (f != null && r.weight() != 0) {
				out.add(new Signal(f, r.weight(), r.ageDays()));
			}
		}
		return out;
	}

	/** Films a feed must never show again: watched, passed, or given Not for me. */
	public List<Integer> seen(UUID user) {
		return db.sql("select tmdb_id from user_title where user_id = :u and media_type = 'movie' and (watched or rating = 'pass')").param("u", user).query(Integer.class).list();
	}

	public List<String> muted(UUID user) {
		return db.sql("select muted from user_taste where user_id = :u").param("u", user).query((rs, i) -> List.of((String[]) rs.getArray(1).getArray())).optional().orElse(List.of());
	}

	public void setMuted(UUID user, List<String> muted) {
		db.sql("insert into user_taste (user_id, profile, muted) values (:u, '{}'::jsonb, cast(:m as text[])) on conflict (user_id) do update set muted = excluded.muted, updated_at = now()")
				.param("u", user).param("m", muted.toArray(String[]::new)).update();
	}

	public void save(UUID user, Taste taste) {
		var features = new java.util.TreeMap<String, Object>();
		taste.features().forEach((k, f) -> features.put(k, Map.of("affinity", Math.round(f.affinity() * 1000) / 1000.0, "confidence", Math.round(f.confidence() * 1000) / 1000.0)));
		String profile = JSON.writeValueAsString(Map.of("features", features, "runtimeMedian", taste.runtimeMedian() == null ? 0 : taste.runtimeMedian()));
		String vector = taste.vector() == null ? null : literal(taste.vector());
		db.sql("""
				insert into user_taste (user_id, profile, taste_vector, n_events) values (:u, cast(:p as jsonb), cast(:v as vector), :n)
				on conflict (user_id) do update set profile = excluded.profile, taste_vector = excluded.taste_vector, n_events = excluded.n_events, updated_at = now()
				""").param("u", user).param("p", profile).param("v", vector).param("n", taste.observed()).update();
	}

	public static String literal(float[] v) {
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
