package com.rollingnow.web;

import com.rollingnow.catalog.Catalog;
import com.rollingnow.catalog.SearchQuery;
import com.rollingnow.enrich.EmbeddingClient;
import com.rollingnow.personalize.FeedService;
import com.rollingnow.catalog.Views;
import java.util.Arrays;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class CatalogController {

	private final Catalog catalog;
	private final EmbeddingClient embeddings;
	private final FeedService feed;

	CatalogController(Catalog catalog, EmbeddingClient embeddings, FeedService feed) {
		this.catalog = catalog;
		this.embeddings = embeddings;
		this.feed = feed;
	}

	/** The editorial feed for someone who is not signed in. Signed-in people get /api/me/feed. */
	@GetMapping("/feed")
	FeedService.Feed editorialFeed(@RequestParam(required = false) String languages) {
		var langs = languages == null ? List.<String>of() : Arrays.stream(languages.split(",")).map(String::trim).filter(l -> l.equals("hi") || l.equals("en")).toList();
		return feed.feed(null, langs);
	}

	/** For a visitor who set preferences in their browser: rows built from them (and the films they have already seen are left out). */
	@org.springframework.web.bind.annotation.PostMapping("/feed")
	FeedService.Feed visitorFeed(@org.springframework.web.bind.annotation.RequestBody java.util.Map<String, Object> body) {
		var langs = body.get("languages") instanceof List<?> l ? l.stream().filter(x -> "hi".equals(x) || "en".equals(x)).map(String::valueOf).toList() : List.<String>of();
		var seen = body.get("seen") instanceof List<?> l ? l.stream().filter(x -> x instanceof Number).map(x -> ((Number) x).intValue()).limit(2000).toList() : List.<Integer>of();
		var prefs = com.rollingnow.personalize.Preferences.of(body.get("preferences") instanceof java.util.Map<?, ?> m ? m : java.util.Map.of());
		return feed.forVisitor(prefs, langs, seen);
	}

	@GetMapping("/home")
	Views.Home home() {
		return catalog.home();
	}

	@GetMapping("/movies/search")
	List<Views.Film> search(@RequestParam(required = false) String q, @RequestParam(required = false) String mood,
			@RequestParam(required = false) Integer runtimeMax, @RequestParam(required = false) Integer decade,
			@RequestParam(required = false) String sort, @RequestParam(required = false) String region,
			@RequestParam(required = false) String providers, @RequestParam(defaultValue = "0") int page) {
		return catalog.search(new SearchQuery(q, mood, runtimeMax, decade, sort, region, ids(providers), page));
	}

	/** Describe a feeling, get films that feel like it. ponytail: no rate limit yet (SPEC 8.3 adds one with the chat in M3); each call costs one embedding. */
	@GetMapping("/movies/vibe")
	List<Views.Film> vibe(@RequestParam String q, @RequestParam(defaultValue = "24") int limit) {
		if (q.isBlank() || q.length() > 300) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "q must be 1 to 300 characters");
		}
		if (!embeddings.enabled()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Vibe search is not configured");
		}
		return catalog.vibe(embeddings.embed(List.of(q.trim())).get(0), Math.max(1, Math.min(limit, 60)));
	}

	@GetMapping("/movies/{id}")
	Views.FilmDetail movie(@PathVariable int id) {
		return catalog.detail(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such film"));
	}

	@GetMapping("/new")
	Views.NewFilms news(@RequestParam(defaultValue = "CA") String region, @RequestParam(required = false) String providers) {
		return catalog.news(region, ids(providers));
	}

	@GetMapping("/people/{id}")
	Views.PersonDetail person(@PathVariable int id) {
		return catalog.person(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such person"));
	}

	@GetMapping("/providers")
	List<Views.Provider> providers(@RequestParam(defaultValue = "CA") String region) {
		return catalog.providers(region);
	}

	/** "8|9|230" (or commas) to ids. Anything that is not a number is a 400. */
	private static List<Integer> ids(String s) {
		if (s == null || s.isBlank()) {
			return List.of();
		}
		try {
			return Arrays.stream(s.split("[|,]")).map(String::trim).filter(x -> !x.isEmpty()).map(Integer::valueOf).toList();
		}
		catch (NumberFormatException e) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "providers must be numbers separated by |");
		}
	}
}
