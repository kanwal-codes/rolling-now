package com.rollingnow.user;

import com.rollingnow.catalog.Catalog;
import com.rollingnow.catalog.Moods;
import com.rollingnow.catalog.Views;
import com.rollingnow.personalize.Preferences;
import com.rollingnow.personalize.TasteService;
import com.rollingnow.user.TitleRules.State;
import com.rollingnow.user.UserViews.ImportResult;
import com.rollingnow.user.UserViews.Library;
import com.rollingnow.user.UserViews.LibraryItem;
import com.rollingnow.user.UserViews.LibraryList;
import com.rollingnow.user.UserViews.Profile;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Everything a signed-in person owns: profile, services, what they have saved, watched and rated, and their lists. */
@Service
public class UserService {

	static final Set<String> REGIONS = Set.of("CA", "IN", "US", "GB");
	static final Set<String> LANGUAGES = Set.of("hi", "en");
	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final int MAX_IMPORT_TITLES = 5000;
	private static final int MAX_LISTS = 200;

	private final JdbcClient db;
	private final Catalog catalog;
	private final TasteService taste;

	public UserService(JdbcClient db, Catalog catalog, TasteService taste) {
		this.db = db;
		this.catalog = catalog;
		this.taste = taste;
	}

	/**
	 * The user a Supabase login token names. A person's id here is their Supabase user id; the first time we see them their row is created, with the name they
	 * gave when signing up. Later their email is kept in step, but the name they have since chosen here is never overwritten.
	 */
	public UUID ensureUser(org.springframework.security.oauth2.jwt.Jwt jwt) {
		UUID id;
		try {
			id = UUID.fromString(jwt.getSubject());
		}
		catch (IllegalArgumentException e) {
			throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED, "Sign in again.");
		}
		String email = jwt.getClaimAsString("email");
		String name = null;
		Object meta = jwt.getClaim("user_metadata");
		if (meta instanceof Map<?, ?> m && m.get("name") instanceof String n && !n.isBlank()) {
			name = n.trim().length() > 30 ? n.trim().substring(0, 30) : n.trim();
		}
		db.sql("insert into app_user (id, email, display_name) values (:id, :e, :n) on conflict (id) do update set email = excluded.email").param("id", id).param("e", email).param("n", name).update();
		return id;
	}

	/** Id, email and name for the web app to show who is signed in. */
	public Map<String, Object> account(UUID user) {
		return db.sql("select email, display_name from app_user where id = :u").param("u", user).query((rs, i) -> {
			var m = new LinkedHashMap<String, Object>();
			m.put("id", user.toString());
			m.put("email", rs.getString("email"));
			m.put("name", rs.getString("display_name"));
			return m;
		}).single();
	}

	// ---- profile

	public Profile profile(UUID user) {
		var services = db.sql("select provider_id from user_service where user_id = :u order by provider_id").param("u", user).query(Integer.class).list();
		return db.sql("select display_name, region, languages, onboarded, settings::text as settings, preferences::text as preferences from app_user where id = :u").param("u", user).query((rs, i) -> {
			Map<String, Object> settings = parseMap(rs.getString("settings"));
			var langs = rs.getArray("languages") == null ? List.<String>of() : List.of((String[]) rs.getArray("languages").getArray());
			return new Profile(rs.getString("display_name"), rs.getString("region"), langs, rs.getBoolean("onboarded"), settings, services, Preferences.of(parseMap(rs.getString("preferences"))));
		}).single();
	}

	@Transactional
	public Profile updateProfile(UUID user, Map<String, Object> patch) {
		var allowed = Set.of("displayName", "region", "languages", "onboarded", "settings", "services", "preferences");
		for (String key : patch.keySet()) {
			if (!allowed.contains(key)) {
				throw new IllegalArgumentException("Unknown field: " + key);
			}
		}
		if (patch.containsKey("displayName")) {
			Object v = patch.get("displayName");
			String name = v == null ? null : v.toString().trim();
			if (name != null && name.length() > 30) {
				throw new IllegalArgumentException("displayName is at most 30 characters");
			}
			db.sql("update app_user set display_name = :v, updated_at = now() where id = :u").param("v", name == null || name.isEmpty() ? null : name).param("u", user).update();
		}
		if (patch.containsKey("region")) {
			String region = String.valueOf(patch.get("region"));
			if (!REGIONS.contains(region)) {
				throw new IllegalArgumentException("region must be one of " + REGIONS);
			}
			boolean changed = !region.equals(db.sql("select region from app_user where id = :u").param("u", user).query(String.class).single());
			db.sql("update app_user set region = :v, updated_at = now() where id = :u").param("v", region).param("u", user).update();
			if (changed && !patch.containsKey("services")) {
				db.sql("delete from user_service where user_id = :u").param("u", user).update(); // services differ per country
			}
		}
		if (patch.containsKey("languages")) {
			var langs = strings(patch.get("languages"), "languages");
			if (!LANGUAGES.containsAll(langs)) {
				throw new IllegalArgumentException("languages must be hi and/or en");
			}
			db.sql("update app_user set languages = cast(:v as text[]), updated_at = now() where id = :u").param("v", langs.toArray(String[]::new)).param("u", user).update();
		}
		if (patch.containsKey("onboarded")) {
			if (!(patch.get("onboarded") instanceof Boolean b)) {
				throw new IllegalArgumentException("onboarded must be true or false");
			}
			db.sql("update app_user set onboarded = :v, updated_at = now() where id = :u").param("v", b).param("u", user).update();
		}
		if (patch.containsKey("settings")) {
			if (!(patch.get("settings") instanceof Map<?, ?> m) || JSON.writeValueAsString(m).length() > 2000) {
				throw new IllegalArgumentException("settings must be a small object");
			}
			db.sql("update app_user set settings = cast(:v as jsonb), updated_at = now() where id = :u").param("v", JSON.writeValueAsString(m)).param("u", user).update();
		}
		if (patch.containsKey("preferences")) {
			if (!(patch.get("preferences") instanceof Map<?, ?> m) || JSON.writeValueAsString(m).length() > 6000) {
				throw new IllegalArgumentException("preferences must be a small object");
			}
			db.sql("update app_user set preferences = cast(:v as jsonb), updated_at = now() where id = :u").param("v", JSON.writeValueAsString(Preferences.of(m))).param("u", user).update();
		}
		if (patch.containsKey("services")) {
			var ids = ints(patch.get("services"), "services");
			if (ids.size() > 60) {
				throw new IllegalArgumentException("too many services");
			}
			db.sql("delete from user_service where user_id = :u").param("u", user).update();
			for (int id : ids) {
				db.sql("insert into user_service (user_id, provider_id) values (:u, :p) on conflict do nothing").param("u", user).param("p", id).update();
			}
		}
		return profile(user);
	}

	// ---- titles

	/** Sets what the person has done with one film. Returns the new state; a state with nothing set is removed. Records an event for each change. */
	@Transactional
	public State setTitle(UUID user, String mediaType, int tmdbId, Map<String, Object> patch, String source) {
		requireMovie(mediaType, tmdbId);
		State before = state(user, mediaType, tmdbId).orElse(State.none());
		State after = TitleRules.apply(before, patch);
		if (after.isEmpty()) {
			db.sql("delete from user_title where user_id = :u and media_type = :t and tmdb_id = :i").param("u", user).param("t", mediaType).param("i", tmdbId).update();
		}
		else {
			db.sql("""
					insert into user_title (user_id, media_type, tmdb_id, saved, watched, verdict, rating, remind)
					values (:u, :t, :i, :s, :w, :v, :r, :m)
					on conflict (user_id, media_type, tmdb_id) do update set saved = excluded.saved, watched = excluded.watched, verdict = excluded.verdict,
					  rating = excluded.rating, remind = excluded.remind, updated_at = now()
					""").param("u", user).param("t", mediaType).param("i", tmdbId).param("s", after.saved()).param("w", after.watched()).param("v", after.verdict()).param("r", after.rating())
					.param("m", after.remind()).update();
		}
		recordEvents(user, tmdbId, before, after, source);
		taste.recompute(user); // what we know about this person changes with every reaction (SPEC 6.4)
		return after;
	}

	private Optional<State> state(UUID user, String mediaType, int tmdbId) {
		return db.sql("select saved, watched, verdict, rating, remind from user_title where user_id = :u and media_type = :t and tmdb_id = :i").param("u", user).param("t", mediaType)
				.param("i", tmdbId).query((rs, i) -> new State(rs.getBoolean("saved"), rs.getBoolean("watched"), (Integer) rs.getObject("verdict"), rs.getString("rating"), rs.getBoolean("remind")))
				.optional();
	}

	private void recordEvents(UUID user, int movieId, State a, State b, String source) {
		var events = new ArrayList<Object[]>();
		if (!a.saved() && b.saved()) events.add(new Object[] { "save", null });
		if (a.saved() && !b.saved()) events.add(new Object[] { "unsave", null });
		if (!a.watched() && b.watched()) events.add(new Object[] { "watched", null });
		if (a.watched() && !b.watched()) events.add(new Object[] { "unwatched", null });
		if (!java.util.Objects.equals(a.rating(), b.rating())) events.add(new Object[] { b.rating() == null ? "clear_rating" : "love".equals(b.rating()) ? "love" : "dislike", null });
		if (!java.util.Objects.equals(a.verdict(), b.verdict()) && b.verdict() != null) events.add(new Object[] { "verdict", b.verdict() });
		if (!a.remind() && b.remind()) events.add(new Object[] { "remind", null });
		for (var e : events) {
			db.sql("insert into interaction (user_id, movie_id, type, value, source) values (:u, :m, :t, :v, :s)").param("u", user).param("m", movieId).param("t", e[0])
					.param("v", e[1]).param("s", source).update();
		}
	}

	private void requireMovie(String mediaType, int tmdbId) {
		if (!"movie".equals(mediaType)) {
			throw new IllegalArgumentException("Only movies are supported for now");
		}
		if (db.sql("select count(*) from movie where id = :i").param("i", tmdbId).query(Integer.class).single() == 0) {
			throw new java.util.NoSuchElementException("No such film");
		}
	}

	// ---- library

	public Library library(UUID user) {
		record Row(int id, State state, long at) {
		}
		var rows = db.sql("select tmdb_id, saved, watched, verdict, rating, remind, (extract(epoch from updated_at) * 1000)::bigint as at from user_title where user_id = :u and media_type = 'movie' order by updated_at desc")
				.param("u", user).query((rs, i) -> new Row(rs.getInt("tmdb_id"), new State(rs.getBoolean("saved"), rs.getBoolean("watched"), (Integer) rs.getObject("verdict"), rs.getString("rating"),
						rs.getBoolean("remind")), rs.getLong("at"))).list();
		var ids = rows.stream().map(Row::id).toList();
		var films = catalog.films(ids).stream().collect(Collectors.toMap(Views.Film::id, f -> f));
		var facts = facts(ids);
		var items = new ArrayList<LibraryItem>();
		for (var r : rows) {
			var film = films.get(Integer.toString(r.id()));
			if (film == null) {
				continue;
			}
			var f = facts.getOrDefault(r.id(), new Facts(List.of(), List.of()));
			items.add(new LibraryItem(film, r.state().saved(), r.state().watched(), r.state().verdict(), r.state().rating(), r.state().remind(), f.moods(), f.directors(), r.at()));
		}
		return new Library(items, lists(user));
	}

	private record Facts(List<String> moods, List<String> directors) {
	}

	/** UI moods (from tags, or genres when untagged) and director names for the taste summary. */
	private Map<Integer, Facts> facts(List<Integer> ids) {
		var out = new HashMap<Integer, Facts>();
		if (ids.isEmpty()) {
			return out;
		}
		var directors = new HashMap<Integer, List<String>>();
		db.sql("select mp.movie_id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.role = 'director' and mp.movie_id in (:ids) order by p.name").param("ids", ids)
				.query((rs, i) -> directors.computeIfAbsent(rs.getInt(1), k -> new ArrayList<>()).add(rs.getString(2))).list();
		db.sql("select m.id, m.genres, t.moods from movie m left join movie_tag t on t.movie_id = m.id where m.id in (:ids)").param("ids", ids).query((rs, i) -> {
			var tagMoods = rs.getArray("moods") == null ? null : List.of((String[]) rs.getArray("moods").getArray());
			var genres = List.of((String[]) rs.getArray("genres").getArray());
			int id = rs.getInt("id");
			out.put(id, new Facts(tagMoods != null ? Moods.fromTags(tagMoods) : Moods.of(genres), directors.getOrDefault(id, List.of())));
			return 0;
		}).list();
		return out;
	}

	// ---- lists

	public List<LibraryList> lists(UUID user) {
		var heads = db.sql("select id, name, (extract(epoch from created_at) * 1000)::bigint as at from user_list where user_id = :u order by created_at desc").param("u", user)
				.query((rs, i) -> new Object[] { rs.getObject("id", UUID.class), rs.getString("name"), rs.getLong("at") }).list();
		var out = new ArrayList<LibraryList>();
		for (var h : heads) {
			var ids = db.sql("select tmdb_id from user_list_item where list_id = :l and media_type = 'movie' order by added_at desc").param("l", h[0]).query(Integer.class).list();
			out.add(new LibraryList(h[0].toString(), (String) h[1], catalog.films(ids), (long) h[2]));
		}
		return out;
	}

	@Transactional
	public LibraryList createList(UUID user, String name, Integer firstFilm) {
		String clean = cleanName(name);
		if (db.sql("select count(*) from user_list where user_id = :u").param("u", user).query(Integer.class).single() >= MAX_LISTS) {
			throw new IllegalArgumentException("Too many lists");
		}
		UUID id = db.sql("insert into user_list (user_id, name) values (:u, :n) returning id").param("u", user).param("n", clean).query(UUID.class).single();
		if (firstFilm != null) {
			addToList(user, id, firstFilm);
		}
		return lists(user).stream().filter(l -> l.id().equals(id.toString())).findFirst().orElseThrow();
	}

	@Transactional
	public void renameList(UUID user, UUID list, String name) {
		if (db.sql("update user_list set name = :n where id = :l and user_id = :u").param("n", cleanName(name)).param("l", list).param("u", user).update() == 0) {
			throw new java.util.NoSuchElementException("No such list");
		}
	}

	@Transactional
	public void deleteList(UUID user, UUID list) {
		if (db.sql("delete from user_list where id = :l and user_id = :u").param("l", list).param("u", user).update() == 0) {
			throw new java.util.NoSuchElementException("No such list");
		}
	}

	@Transactional
	public void addToList(UUID user, UUID list, int movieId) {
		owned(user, list);
		requireMovie("movie", movieId);
		db.sql("insert into user_list_item (list_id, media_type, tmdb_id) values (:l, 'movie', :i) on conflict do nothing").param("l", list).param("i", movieId).update();
	}

	@Transactional
	public void removeFromList(UUID user, UUID list, int movieId) {
		owned(user, list);
		db.sql("delete from user_list_item where list_id = :l and media_type = 'movie' and tmdb_id = :i").param("l", list).param("i", movieId).update();
	}

	private void owned(UUID user, UUID list) {
		if (db.sql("select count(*) from user_list where id = :l and user_id = :u").param("l", list).param("u", user).query(Integer.class).single() == 0) {
			throw new java.util.NoSuchElementException("No such list");
		}
	}

	private static String cleanName(String name) {
		String n = name == null ? "" : name.trim();
		if (n.isEmpty() || n.length() > 40) {
			throw new IllegalArgumentException("A list name is 1 to 40 characters");
		}
		return n;
	}

	// ---- moving in what the browser already has

	/**
	 * First sign-in: bring the library, lists and settings that live in this browser. Never overwrites: a title the server already knows is
	 * kept as it is, a list with the same name is skipped, and the profile is only filled when it is still empty. Safe to call twice.
	 */
	@Transactional
	@SuppressWarnings("unchecked")
	public ImportResult importLocal(UUID user, Map<String, Object> body) {
		int titles = 0;
		int listCount = 0;
		var library = body.get("library") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.<String, Object>of();
		if (library.size() > MAX_IMPORT_TITLES) {
			throw new IllegalArgumentException("Too many titles to import");
		}
		for (var e : library.entrySet()) {
			if (!(e.getValue() instanceof Map<?, ?> raw) || !e.getKey().matches("\\d{1,9}")) {
				continue; // sample-data ids and anything unrecognised are skipped
			}
			int id = Integer.parseInt(e.getKey());
			if (state(user, "movie", id).isPresent() || db.sql("select count(*) from movie where id = :i").param("i", id).query(Integer.class).single() == 0) {
				continue;
			}
			var patch = new LinkedHashMap<String, Object>();
			for (String k : List.of("saved", "watched", "verdict", "rating", "remind")) {
				if (raw.containsKey(k)) patch.put(k, raw.get(k));
			}
			try {
				if (!TitleRules.apply(State.none(), patch).isEmpty()) {
					setTitle(user, "movie", id, patch, "import");
					titles++;
				}
			}
			catch (IllegalArgumentException ignored) {
				// one bad record does not stop the rest
			}
		}
		var existing = db.sql("select lower(name) from user_list where user_id = :u").param("u", user).query(String.class).set();
		if (body.get("lists") instanceof List<?> lists) {
			for (var l : lists.stream().limit(MAX_LISTS).toList()) {
				if (!(l instanceof Map<?, ?> list) || !(list.get("name") instanceof String name) || name.isBlank() || existing.contains(name.trim().toLowerCase())) {
					continue;
				}
				try {
					UUID id = UUID.fromString(createList(user, name, null).id());
					listCount++;
					existing.add(name.trim().toLowerCase());
					if (list.get("filmIds") instanceof List<?> films) {
						for (var f : films.stream().limit(500).toList()) {
							if (f instanceof String s && s.matches("\\d{1,9}")) {
								try {
									addToList(user, id, Integer.parseInt(s));
								}
								catch (java.util.NoSuchElementException ignored) {
								}
							}
						}
					}
				}
				catch (IllegalArgumentException ignored) {
				}
			}
		}
		boolean profile = false;
		var current = profile(user);
		if (body.get("settings") instanceof Map<?, ?> s && current.displayName() == null && current.services().isEmpty() && !current.onboarded()) {
			var patch = new LinkedHashMap<String, Object>();
			for (String k : List.of("displayName", "region", "services", "onboarded", "languages", "preferences")) {
				if (s.containsKey(k)) patch.put(k, s.get(k));
			}
			try {
				updateProfile(user, patch);
				profile = true;
			}
			catch (IllegalArgumentException ignored) {
			}
		}
		return new ImportResult(titles, listCount, profile);
	}

	// ---- privacy

	/** Everything we hold about this person, as one document they can keep. */
	public Map<String, Object> export(UUID user) {
		var out = new LinkedHashMap<String, Object>();
		out.put("profile", profile(user));
		out.put("library", library(user));
		out.put("events", db.sql("select movie_id, type, value, source, created_at::text as at from interaction where user_id = :u order by created_at").param("u", user)
				.query((rs, i) -> Map.of("movieId", rs.getInt(1), "type", rs.getString(2), "value", rs.getObject(3) == null ? "" : rs.getObject(3), "source", rs.getString(4), "at", rs.getString(5))).list());
		return out;
	}

	/** Clears what we learned from this person's activity but keeps their library. */
	@Transactional
	public void resetTaste(UUID user) {
		db.sql("delete from interaction where user_id = :u").param("u", user).update();
		db.sql("delete from user_taste where user_id = :u").param("u", user).update();
	}

	/** Deletes the account and everything that hangs off it (foreign keys cascade). */
	@Transactional
	public void deleteAccount(UUID user) {
		db.sql("delete from app_user where id = :u").param("u", user).update();
	}

	// ---- helpers

	private static Map<String, Object> parseMap(String json) {
		try {
			@SuppressWarnings("unchecked")
			Map<String, Object> m = JSON.readValue(json, Map.class);
			return m;
		}
		catch (RuntimeException e) {
			return Map.of();
		}
	}

	private static List<String> strings(Object v, String name) {
		if (v instanceof List<?> l && l.stream().allMatch(x -> x instanceof String)) {
			return l.stream().map(String.class::cast).toList();
		}
		throw new IllegalArgumentException(name + " must be a list of strings");
	}

	private static List<Integer> ints(Object v, String name) {
		if (v instanceof List<?> l && l.stream().allMatch(x -> x instanceof Number)) {
			return l.stream().map(x -> ((Number) x).intValue()).toList();
		}
		throw new IllegalArgumentException(name + " must be a list of numbers");
	}
}
