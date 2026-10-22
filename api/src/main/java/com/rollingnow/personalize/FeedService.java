package com.rollingnow.personalize;

import com.rollingnow.catalog.Catalog;
import com.rollingnow.catalog.Moods;
import com.rollingnow.catalog.Views;
import com.rollingnow.personalize.FeedStore.Pool;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * The homepage feed (SPEC 7). Personalised sections come first once a person has given at least five positive signals; editorial sections follow, and
 * are all a signed-out visitor gets. A film appears in at most one section, and watched or passed films never appear.
 */
@Service
public class FeedService {

	public record Section(String id, String title, String reason, List<Views.Film> films) {
	}

	public record Feed(boolean personalised, List<Section> sections) {
	}

	private static final int MAX_SECTIONS = 6;
	private static final int PER_SECTION = 20;
	private static final int MIN_FILMS = 4;
	private static final double PRIOR_VOTES = 500;

	private final FeedStore pools;
	private final TasteStore store;
	private final TasteService taste;
	private final Catalog catalog;
	private final JdbcClient db;

	public FeedService(FeedStore pools, TasteStore store, TasteService taste, Catalog catalog, JdbcClient db) {
		this.pools = pools;
		this.store = store;
		this.taste = taste;
		this.catalog = catalog;
		this.db = db;
	}

	/** @param user null for a visitor who is not signed in; languages is only used then */
	public Feed feed(UUID user, List<String> languages) {
		var langs = languages;
		Taste t = null;
		List<Integer> seen = List.of();
		if (user != null) {
			var prefs = db.sql("select languages from app_user where id = :u").param("u", user).query((rs, i) -> rs.getArray(1) == null ? List.<String>of() : List.of((String[]) rs.getArray(1).getArray())).single();
			if (!prefs.isEmpty()) {
				langs = prefs;
			}
			t = taste.compute(user);
			seen = store.seen(user);
		}
		if (langs == null || langs.isEmpty()) {
			langs = List.of("en", "hi");
		}
		boolean personalised = t != null && t.unlocked();

		var sections = new ArrayList<Candidate>();
		if (personalised) {
			personalSections(user, t, langs, seen, sections);
		}
		editorialSections(langs, seen, sections);

		var used = new HashSet<Integer>();
		var out = new ArrayList<Section>();
		for (var c : sections) {
			if (out.size() == MAX_SECTIONS) {
				break;
			}
			var ids = c.ids().stream().filter(used::add).limit(PER_SECTION).toList();
			if (ids.size() < MIN_FILMS) {
				ids.forEach(used::remove); // a section that is dropped should not use up its films
				continue;
			}
			out.add(new Section(c.id(), c.title(), c.reason(), catalog.films(ids)));
		}
		return new Feed(personalised, out);
	}

	private record Candidate(String id, String title, String reason, List<Integer> ids) {
	}

	private void personalSections(UUID user, Taste t, List<String> langs, List<Integer> seen, List<Candidate> out) {
		var exclude = new ArrayList<>(seen);
		var base = Pool.popular(langs, exclude, 300);

		out.add(new Candidate("for-you", "Picked for you", "Because you like " + describe(top(t)),
				rankByTaste(t, pools.ids(base.with(b -> b.votes(200, null).nearest(t.vector()).limit(300))), 30)));

		for (var loved : lovedRecently(user, 2)) {
			var emb = store.features(List.of(loved)).get(loved);
			if (emb == null || emb.embedding() == null) {
				continue;
			}
			var title = catalog.films(List.of(loved)).stream().findFirst().map(Views.Film::title).orElse("a film you loved");
			var ex = new ArrayList<>(exclude);
			ex.add(loved);
			out.add(new Candidate("loved-" + loved, "Because you loved " + title, "These are close to " + title + " in feel",
					pools.ids(Pool.popular(langs, ex, 30).with(b -> b.votes(200, null).nearest(emb.embedding())))));
		}

		var genres = t.top("genres", 3);
		if (!genres.isEmpty()) {
			out.add(new Candidate("genre-" + genres.get(0), "More " + genres.get(0).toLowerCase() + " for you", "You keep coming back to " + genres.get(0).toLowerCase(),
					rankByTaste(t, pools.ids(base.with(b -> b.votes(500, null).genres(List.of(genres.get(0))).order("rating").limit(200))), 30)));
		}
		out.add(new Candidate("new", "New for you", "Recent releases in " + langNames(langs) + " that match your taste",
				rankByTaste(t, pools.ids(base.with(b -> b.votes(20, null).since(LocalDate.now().minusDays(90)).limit(200))), 30)));
		if (t.observed() >= 10) {
			out.add(new Candidate("gems", "Hidden gems", "Well rated and under the radar, in the style you like",
					rankByTaste(t, pools.ids(base.with(b -> b.votes(300, 3000).avg(7.2).limit(300))), 30)));
		}
		if (t.observed() >= 15 && genres.size() >= 3) {
			out.add(new Candidate("different", "Something different", "Outside your usual genres, but highly rated",
					pools.ids(base.with(b -> b.votes(2000, null).avg(7.5).notGenres(genres).order("rating").limit(60)))));
		}
	}

	private void editorialSections(List<String> langs, List<Integer> seen, List<Candidate> out) {
		var base = Pool.popular(langs, seen, 40);
		for (String lang : langs) {
			String name = "hi".equals(lang) ? "Hindi" : "English";
			out.add(new Candidate("popular-" + lang, "Popular in " + name, "What people are watching in " + name,
					pools.ids(Pool.popular(List.of(lang), seen, 40).with(b -> b.votes(500, null)))));
		}
		out.add(new Candidate("top-rated", "Highly rated", "Loved by a lot of people", pools.ids(base.with(b -> b.votes(5000, null).avg(7.8).order("rating")))));
		out.add(new Candidate("cozy", "Cozy tonight", "Warm, gentle films", pools.ids(base.with(b -> b.votes(800, null).avg(6.8).tagMoods(Moods.TAGS.get("cozy"))))));
		out.add(new Candidate("quick", "Quick watches", "Under 95 minutes and well rated", pools.ids(base.with(b -> b.votes(1500, null).avg(7.2).runtime(95).order("rating")))));
	}

	private List<Integer> lovedRecently(UUID user, int n) {
		return db.sql("select tmdb_id from user_title where user_id = :u and media_type = 'movie' and rating = 'love' order by updated_at desc limit :n").param("u", user).param("n", n)
				.query(Integer.class).list();
	}

	/** Orders candidates by how well they fit this person (0.65) and how well rated they are (0.35), best first. */
	List<Integer> rankByTaste(Taste t, List<Integer> candidateIds, int keep) {
		var feats = store.features(candidateIds);
		if (feats.isEmpty()) {
			return List.of();
		}
		double mean = feats.values().stream().mapToDouble(MovieFeatures::voteAverage).average().orElse(6.5);
		var scored = new LinkedHashMap<Integer, double[]>(); // id -> {feature score, cosine, quality}
		for (int id : candidateIds) {
			var f = feats.get(id);
			if (f == null) {
				continue;
			}
			double bayes = (f.voteCount() / (f.voteCount() + PRIOR_VOTES)) * f.voteAverage() + (PRIOR_VOTES / (f.voteCount() + PRIOR_VOTES)) * mean;
			scored.put(id, new double[] { TasteModel.featureScore(t, f), t.vector() == null ? 0 : cosine(t.vector(), f.embedding()), bayes });
		}
		double[] cos = minMax(scored.values().stream().mapToDouble(a -> a[1]).toArray());
		double[] qual = minMax(scored.values().stream().mapToDouble(a -> a[2]).toArray());
		var ids = new ArrayList<>(scored.keySet());
		var finalScore = new HashMapDouble();
		for (int i = 0; i < ids.size(); i++) {
			double taste = 0.5 * cos[i] + 0.5 * scored.get(ids.get(i))[0];
			finalScore.put(ids.get(i), 0.65 * taste + 0.35 * qual[i]);
		}
		return ids.stream().sorted(Comparator.comparingDouble((Integer id) -> finalScore.get(id)).reversed()).limit(keep).toList();
	}

	private static final class HashMapDouble extends java.util.HashMap<Integer, Double> {
	}

	private static double cosine(float[] a, float[] b) {
		if (a == null || b == null) {
			return 0;
		}
		double dot = 0;
		double na = 0;
		double nb = 0;
		for (int i = 0; i < a.length; i++) {
			dot += a[i] * b[i];
			na += a[i] * a[i];
			nb += b[i] * b[i];
		}
		return na == 0 || nb == 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
	}

	private static double[] minMax(double[] v) {
		double min = java.util.Arrays.stream(v).min().orElse(0);
		double max = java.util.Arrays.stream(v).max().orElse(0);
		double[] out = new double[v.length];
		for (int i = 0; i < v.length; i++) {
			out[i] = max == min ? 0.5 : (v[i] - min) / (max - min);
		}
		return out;
	}

	private static List<String> top(Taste t) {
		var keys = new ArrayList<String>();
		t.top("genres", 2).forEach(g -> keys.add("genres:" + g));
		t.top("languages", 1).forEach(l -> keys.add("languages:" + l));
		t.top("moods", 1).forEach(m -> keys.add("moods:" + m));
		t.top("decades", 1).forEach(d -> keys.add("decades:" + d));
		t.top("people", 1).forEach(p -> keys.add("people:" + p));
		return keys;
	}

	/** "genres:Comedy", "languages:hi" and so on, as a short phrase a person would say. */
	public static String describe(List<String> keys) {
		if (keys.isEmpty()) {
			return "what you have saved and loved";
		}
		var parts = new ArrayList<String>();
		for (String k : keys) {
			String v = k.substring(k.indexOf(':') + 1);
			parts.add(switch (k.substring(0, k.indexOf(':'))) {
				case "genres" -> v.toLowerCase();
				case "languages" -> "hi".equals(v) ? "Hindi films" : "English films";
				case "moods" -> v + " films";
				case "decades" -> "films from the " + v;
				case "people" -> "films by " + v;
				default -> v;
			});
		}
		return parts.size() == 1 ? parts.get(0) : String.join(", ", parts.subList(0, parts.size() - 1)) + " and " + parts.get(parts.size() - 1);
	}

	private static String langNames(List<String> langs) {
		return langs.stream().map(l -> "hi".equals(l) ? "Hindi" : "English").collect(Collectors.joining(" and "));
	}

	/** What we think this person likes, for the taste screen: the strongest features per namespace, with how sure we are. */
	public Map<String, Object> summary(UUID user) {
		var t = taste.compute(user);
		var out = new LinkedHashMap<String, Object>();
		out.put("unlocked", t.unlocked());
		out.put("positiveSignals", t.positive());
		out.put("signals", t.observed());
		out.put("runtimeMedian", t.runtimeMedian());
		out.put("muted", taste.muted(user));
		for (String ns : List.of("languages", "genres", "moods", "decades", "people")) {
			out.put(ns, t.features().entrySet().stream().filter(e -> e.getKey().startsWith(ns + ":") && e.getValue().confidence() >= 0.15)
					.sorted((a, b) -> Double.compare((b.getValue().affinity() - 0.5) * b.getValue().confidence(), (a.getValue().affinity() - 0.5) * a.getValue().confidence())).limit(8)
					.map(e -> Map.of("key", e.getKey(), "name", e.getKey().substring(ns.length() + 1), "affinity", Math.round(e.getValue().affinity() * 100) / 100.0, "confidence",
							Math.round(e.getValue().confidence() * 100) / 100.0)).toList());
		}
		return out;
	}
}
