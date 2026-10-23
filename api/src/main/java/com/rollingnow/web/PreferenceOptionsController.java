package com.rollingnow.web;

import com.rollingnow.chat.CriteriaValidator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** What the preferences screen needs to offer choices: the genres, the countries films come from, and a way to find an actor or director by name. */
@RestController
@RequestMapping("/api")
class PreferenceOptionsController {

	private final JdbcClient db;

	PreferenceOptionsController(JdbcClient db) {
		this.db = db;
	}

	@GetMapping("/preferences/options")
	Map<String, Object> options() {
		var countries = db.sql("select c as name, count(*) as films from (select unnest(countries) c from movie where poster_path is not null) x group by c having count(*) >= 40 order by count(*) desc limit 20")
				.query((rs, i) -> Map.<String, Object>of("name", rs.getString("name"), "films", rs.getInt("films"))).list();
		var out = new LinkedHashMap<String, Object>();
		out.put("genres", CriteriaValidator.GENRES.stream().filter(g -> !g.equals("TV Movie")).toList());
		out.put("countries", countries);
		return out;
	}

	/** Up to 8 people matching what was typed, the most credited first. */
	@GetMapping("/people/search")
	List<Map<String, Object>> people(@RequestParam String q) {
		String text = q.trim();
		if (text.length() < 2 || text.length() > 60) {
			return List.of();
		}
		String prefix = text.toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
		return db.sql("select p.id, p.name, p.known_for, p.profile_path from person p where lower(p.name) like :prefix escape '\\' or similarity(p.name, :q) > 0.35 "
				+ "order by (select count(*) from movie_person mp where mp.person_id = p.id) desc limit 8").param("prefix", prefix).param("q", text).query((rs, i) -> {
					Map<String, Object> m = new LinkedHashMap<>();
					m.put("id", rs.getInt("id"));
					m.put("name", rs.getString("name"));
					m.put("known", rs.getString("known_for"));
					String path = rs.getString("profile_path");
					m.put("photo", path == null ? null : "https://image.tmdb.org/t/p/w185" + path);
					return m;
				}).list();
	}
}
