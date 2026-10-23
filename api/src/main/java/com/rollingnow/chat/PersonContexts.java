package com.rollingnow.chat;

import com.rollingnow.personalize.Preferences;
import com.rollingnow.personalize.TasteModel;
import com.rollingnow.personalize.TasteService;
import com.rollingnow.personalize.TasteModel.Signal;
import com.rollingnow.personalize.TasteStore;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Turns what the browser sent into a PersonContext. Uses the same signal weights as accounts (love +1, worth it +0.6, saved +0.3, not for me -0.8). */
@Component
public class PersonContexts {

	private static final int MAX_REACTIONS = 600;

	private final TasteStore store;
	private final TasteService tasteService;
	private final JdbcClient db;

	public PersonContexts(TasteStore store, TasteService tasteService, JdbcClient db) {
		this.store = store;
		this.tasteService = tasteService;
		this.db = db;
	}

	/**
	 * A signed-in person, from what the database holds about them rather than what the browser says: everything they saved, watched and rated on any device,
	 * their country and services, and their taste with the preferences they muted left out.
	 */
	public PersonContext forUser(UUID user) {
		var library = db.sql("select tmdb_id, saved, watched, verdict, rating, (extract(epoch from updated_at) * 1000)::bigint as at from user_title where user_id = :u and media_type = 'movie'")
				.param("u", user).query((rs, i) -> new Person.Reaction(rs.getInt(1), rs.getBoolean(2), rs.getBoolean(3), (Integer) rs.getObject(4), rs.getString(5), rs.getLong(6))).list();
		var region = db.sql("select region from app_user where id = :u").param("u", user).query(String.class).optional().orElse("CA");
		var languages = db.sql("select unnest(languages) from app_user where id = :u").param("u", user).query(String.class).list();
		var services = db.sql("select provider_id from user_service where user_id = :u").param("u", user).query(Integer.class).list();
		var prefs = db.sql("select preferences::text from app_user where id = :u").param("u", user).query(String.class).optional().orElse("{}");
		var base = build(new Person(region, languages, services, library, parsePrefs(prefs)));
		var taste = base.taste() == null ? null : tasteService.compute(user);
		return new PersonContext(base.region(), base.languages(), base.services(), taste, base.seen(), base.saved(), base.loved(), base.passed(), base.reactions(), base.prefs());
	}

	public PersonContext build(Person p) {
		if (p == null) {
			return PersonContext.NONE;
		}
		String region = p.region() != null && p.region().matches("[A-Za-z]{2}") ? p.region().toUpperCase() : "CA";
		var languages = (p.languages() == null ? List.<String>of() : p.languages()).stream().filter(l -> "en".equals(l) || "hi".equals(l)).distinct().toList();
		var services = (p.services() == null ? List.<Integer>of() : p.services()).stream().limit(40).toList();
		var library = (p.library() == null ? List.<Person.Reaction>of() : p.library()).stream().limit(MAX_REACTIONS).toList();
		var prefs = Preferences.of(p.preferences());
		if (library.isEmpty()) {
			return new PersonContext(region, languages, services, null, Set.of(), Set.of(), List.of(), List.of(), 0, prefs);
		}

		var features = store.features(library.stream().map(Person.Reaction::id).toList());
		long now = System.currentTimeMillis();
		var signals = new ArrayList<Signal>();
		var seen = new HashSet<Integer>();
		var saved = new HashSet<Integer>();
		var lovedIds = new ArrayList<Integer>();
		var passedIds = new ArrayList<Integer>();
		var byRecent = library.stream().sorted((a, b) -> Long.compare(b.at() == null ? 0 : b.at(), a.at() == null ? 0 : a.at())).toList();
		for (var r : byRecent) {
			boolean love = "love".equals(r.rating()) || Integer.valueOf(3).equals(r.verdict());
			boolean pass = "pass".equals(r.rating()) || Integer.valueOf(0).equals(r.verdict());
			double w = (love ? 1.0 : 0) + (pass ? -0.8 : 0) + (Integer.valueOf(2).equals(r.verdict()) ? 0.6 : 0) + (Boolean.TRUE.equals(r.saved()) ? 0.3 : 0);
			double age = r.at() == null ? 0 : Math.max(0, (now - r.at()) / 86_400_000.0);
			var f = features.get(r.id());
			if (f != null && w != 0) {
				signals.add(new Signal(f, w, age));
			}
			// Loving or rating a film means they have seen it, so it is never offered again.
			if (Boolean.TRUE.equals(r.watched()) || love || pass || r.verdict() != null) seen.add(r.id());
			if (Boolean.TRUE.equals(r.saved())) saved.add(r.id());
			if (love && lovedIds.size() < 8) lovedIds.add(r.id());
			if (pass && passedIds.size() < 5) passedIds.add(r.id());
		}
		var taste = signals.isEmpty() ? null : TasteModel.learn(signals);
		var names = titles(concat(lovedIds, passedIds));
		return new PersonContext(region, languages, services, taste, seen, saved, lovedIds.stream().map(names::get).filter(t -> t != null).toList(),
				passedIds.stream().map(names::get).filter(t -> t != null).toList(), library.size(), prefs);
	}

	private static Map<String, Object> parsePrefs(String json) {
		try {
			return tools.jackson.databind.json.JsonMapper.builder().build().readValue(json, new tools.jackson.core.type.TypeReference<Map<String, Object>>() {
			});
		}
		catch (RuntimeException e) {
			return Map.of();
		}
	}

	private Map<Integer, String> titles(List<Integer> ids) {
		var out = new HashMap<Integer, String>();
		if (!ids.isEmpty()) {
			db.sql("select id, title from movie where id in (:ids)").param("ids", ids).query((rs, i) -> out.put(rs.getInt(1), rs.getString(2))).list();
		}
		return out;
	}

	private static List<Integer> concat(List<Integer> a, List<Integer> b) {
		var l = new ArrayList<>(a);
		l.addAll(b);
		return l;
	}
}
