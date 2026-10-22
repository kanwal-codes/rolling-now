package com.rollingnow.chat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs the golden questions through the real chat (real Claude, real catalogue) and checks every hard constraint against the catalogue.
 * "Good enough" for the soft parts (does this feel right?) is a human judgement, so the report keeps every answer for reading.
 */
@Service
public class ChatEval {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final ChatService chat;
	private final JdbcClient db;

	public ChatEval(ChatService chat, JdbcClient db) {
		this.chat = chat;
		this.db = db;
	}

	public String run(Path golden, Path report) throws java.io.IOException {
		JsonNode cases = JSON.readTree(Files.readString(golden));
		var rows = new ArrayList<Map<String, Object>>();
		int hardPass = 0;
		int hardTotal = 0;
		int empty = 0;
		long ms = 0;
		for (JsonNode c : cases) {
			String q = c.path("q").asString();
			long t0 = System.currentTimeMillis();
			var res = chat.handle(new ChatService.Request(q, null, null));
			long took = System.currentTimeMillis() - t0;
			ms += took;
			var failures = new ArrayList<String>();
			var films = new ArrayList<Map<String, Object>>();
			for (var r : res.results()) {
				var f = r.film();
				var row = db.sql("select original_language, runtime, extract(year from release_date)::int as year, genres, certifications ->> 'CA' as ca, certifications ->> 'US' as us from movie where id = :id")
						.param("id", Integer.parseInt(f.id())).query((rs, i) -> Map.<String, Object>of("lang", rs.getString(1), "runtime", rs.getObject(2) == null ? -1 : rs.getInt(2), "year", rs.getInt(3),
								"genres", List.of((String[]) rs.getArray(4).getArray()), "cert", rs.getString(5) != null ? rs.getString(5) : rs.getString(6) == null ? "" : rs.getString(6)))
						.single();
				check(c.path("expect"), f.title(), row, failures);
				films.add(Map.of("title", f.title(), "year", f.year(), "runtime", f.runtime() == null ? 0 : f.runtime(), "why", r.explanation(), "moods", r.moods()));
			}
			if (res.results().isEmpty()) {
				empty++;
			}
			hardTotal++;
			if (failures.isEmpty()) {
				hardPass++;
			}
			var out = new LinkedHashMap<String, Object>();
			out.put("q", q);
			out.put("reply", res.reply());
			out.put("notes", res.notes());
			out.put("criteria", res.criteria());
			out.put("hardFailures", failures);
			out.put("ms", took);
			out.put("results", films);
			rows.add(out);
		}
		Files.writeString(report, JSON.writerWithDefaultPrettyPrinter().writeValueAsString(rows));
		return "EVAL queries=%d hardConstraintsOk=%d empty=%d avgMs=%d report=%s".formatted(hardTotal, hardPass, empty, ms / Math.max(1, hardTotal), report);
	}

	private static void check(JsonNode e, String title, Map<String, Object> row, List<String> failures) {
		if (e.has("languages") && !contains(e.path("languages"), (String) row.get("lang"))) failures.add(title + ": language " + row.get("lang"));
		int runtime = (int) row.get("runtime");
		if (e.has("runtimeMaxAtMost") && (runtime < 0 || runtime > e.path("runtimeMaxAtMost").asInt())) failures.add(title + ": runtime " + runtime);
		int year = (int) row.get("year");
		if (e.has("yearMinAtLeast") && year < e.path("yearMinAtLeast").asInt()) failures.add(title + ": year " + year);
		if (e.has("yearMaxAtMost") && year > e.path("yearMaxAtMost").asInt()) failures.add(title + ": year " + year);
		@SuppressWarnings("unchecked")
		var genres = (List<String>) row.get("genres");
		if (e.has("genres") && !e.path("genres").valueStream().anyMatch(g -> genres.contains(g.asString()))) failures.add(title + ": genres " + genres);
		if (e.has("certMax") && !List.of("G", "PG").contains(row.get("cert"))) failures.add(title + ": rated " + row.get("cert"));
		if (e.has("excludeTitle") && title.equalsIgnoreCase(e.path("excludeTitle").asString())) failures.add(title + ": returned the film asked about");
	}

	private static boolean contains(JsonNode arr, String v) {
		return arr.valueStream().anyMatch(x -> x.asString().equals(v));
	}
}
