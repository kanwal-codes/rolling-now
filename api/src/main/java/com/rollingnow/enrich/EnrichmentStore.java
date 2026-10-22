package com.rollingnow.enrich;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class EnrichmentStore {

	private static final String INPUT_COLS = "m.id, m.title, extract(year from m.release_date)::int as year, m.original_language, m.genres, m.keywords, m.tagline, m.overview";

	private final JdbcClient db;

	public EnrichmentStore(JdbcClient db) {
		this.db = db;
	}

	private static List<String> list(ResultSet rs, String col) throws SQLException {
		Array a = rs.getArray(col);
		return a == null ? List.of() : List.of((String[]) a.getArray());
	}

	private static TagInput input(ResultSet rs) throws SQLException {
		int year = rs.getInt("year");
		return new TagInput(rs.getInt("id"), rs.getString("title"), rs.wasNull() ? null : year, rs.getString("original_language"), list(rs, "genres"),
				list(rs, "keywords"), rs.getString("tagline"), rs.getString("overview"));
	}

	/** Films with an overview that have no tags from this prompt version yet, most popular first. */
	public List<TagInput> pending(int limit, boolean force) {
		return db.sql("select " + INPUT_COLS + " from movie m left join movie_tag t on t.movie_id = m.id where coalesce(m.overview, '') <> '' and (:force or t.movie_id is null or t.prompt_version is distinct from :pv) order by m.popularity desc nulls last limit :limit")
				.param("force", force).param("pv", Vocabulary.PROMPT_VERSION).param("limit", limit).query((rs, i) -> input(rs)).list();
	}

	/** A fixed, stratified sample for comparing providers: mostly normal overviews plus some thin ones, English and Hindi. */
	public List<TagInput> pilotSample(int n) {
		int hi = n / 2;
		int en = n - hi;
		String sql = "(select " + INPUT_COLS + " from movie m where m.original_language = :lang and coalesce(m.overview, '') <> '' and %s order by md5(m.id::text) limit :n)";
		var out = new java.util.ArrayList<TagInput>();
		for (var part : new Object[][] { { "en", en * 4 / 5, ">=" }, { "en", en - en * 4 / 5, "<" }, { "hi", hi / 2, ">=" }, { "hi", hi - hi / 2, "<" } }) {
			out.addAll(db.sql(sql.formatted("length(m.overview) " + part[2] + " 150")).param("lang", part[0]).param("n", part[1]).query((rs, i) -> input(rs)).list());
		}
		return out;
	}

	public void saveTags(int movieId, TagResult t, String model) {
		db.sql("""
				insert into movie_tag (movie_id, moods, energy, emotional_intensity, pacing, romance_level, humor, suspense, ending, contexts, summary,
				  confidence, source, model, prompt_version, updated_at)
				values (:id, cast(:moods as text[]), :energy, :intensity, :pacing, :romance, cast(:humor as text[]), :suspense, :ending, cast(:contexts as text[]),
				  :summary, :confidence, 'llm', :model, :pv, now())
				on conflict (movie_id) do update set moods = excluded.moods, energy = excluded.energy, emotional_intensity = excluded.emotional_intensity,
				  pacing = excluded.pacing, romance_level = excluded.romance_level, humor = excluded.humor, suspense = excluded.suspense, ending = excluded.ending,
				  contexts = excluded.contexts, summary = excluded.summary, confidence = excluded.confidence, source = 'llm', model = excluded.model,
				  prompt_version = excluded.prompt_version, updated_at = now()
				where not movie_tag.reviewed
				""")
				.param("id", movieId).param("moods", t.moods().toArray(String[]::new)).param("energy", t.energy()).param("intensity", t.emotionalIntensity())
				.param("pacing", t.pacing()).param("romance", t.romanceLevel()).param("humor", t.humor().toArray(String[]::new)).param("suspense", t.suspense())
				.param("ending", t.ending()).param("contexts", t.contexts().toArray(String[]::new)).param("summary", t.summary())
				.param("confidence", t.confidence()).param("model", model).param("pv", Vocabulary.PROMPT_VERSION).update();
	}

	public record EmbedRow(int id, String text, String hash, String currentHash) {
	}

	/** Films whose embedding is missing or was built from different text. Untagged films are included (their text just has no summary or moods); when tags arrive the text changes and they are re-embedded. */
	public List<EmbedRow> needingEmbedding(int limit) {
		var rows = db.sql("select " + INPUT_COLS + ", t.summary, t.moods, e.input_hash from movie m left join movie_tag t on t.movie_id = m.id left join movie_embedding e on e.movie_id = m.id order by m.popularity desc nulls last")
				.query((rs, i) -> {
					var in = input(rs);
					String text = EmbedText.of(in.title(), in.year(), in.genres(), in.keywords(), in.tagline(), in.overview(), rs.getString("summary"), rs.getArray("moods") == null ? List.of() : list(rs, "moods"));
					return new EmbedRow(in.id(), text, EmbedText.hash(text), rs.getString("input_hash"));
				}).list();
		return rows.stream().filter(r -> !r.hash().equals(r.currentHash())).limit(limit).collect(Collectors.toList());
	}

	public void saveEmbedding(int movieId, float[] vector, String hash) {
		var sb = new StringBuilder("[");
		for (int i = 0; i < vector.length; i++) {
			sb.append(i == 0 ? "" : ",").append(vector[i]);
		}
		db.sql("insert into movie_embedding (movie_id, embedding, input_hash) values (:id, cast(:v as vector), :h) on conflict (movie_id) do update set embedding = excluded.embedding, input_hash = excluded.input_hash")
				.param("id", movieId).param("v", sb.append("]").toString()).param("h", hash).update();
	}
}
