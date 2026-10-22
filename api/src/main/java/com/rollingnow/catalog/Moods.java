package com.rollingnow.catalog;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Mood tags derived from genres, same mapping as the web prototype. Milestone M2 replaces this with the
 * enrichment layer (movie_tag); everything that needs moods goes through here.
 */
public final class Moods {

	public static final Map<String, List<String>> GENRES = new LinkedHashMap<>();

	static {
		GENRES.put("cozy", List.of("Family", "Comedy"));
		GENRES.put("lively", List.of("Comedy", "Adventure", "Animation"));
		GENRES.put("romantic", List.of("Romance"));
		GENRES.put("thoughtful", List.of("Drama", "Science Fiction"));
		GENRES.put("tense", List.of("Thriller", "Crime"));
		GENRES.put("eerie", List.of("Horror", "Mystery"));
	}

	private Moods() {
	}

	public static List<String> of(List<String> genres) {
		return GENRES.entrySet().stream().filter(e -> e.getValue().stream().anyMatch(genres::contains)).map(Map.Entry::getKey).toList();
	}
}
