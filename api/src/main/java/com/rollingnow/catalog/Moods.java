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

	/** Which of the 14 tag moods (movie_tag.moods) belong to each of the six UI moods. A tag can count towards more than one. */
	public static final Map<String, List<String>> TAGS = new LinkedHashMap<>();

	static {
		TAGS.put("cozy", List.of("relaxing", "heartwarming", "whimsical", "nostalgic"));
		TAGS.put("lively", List.of("uplifting", "funny", "adrenaline"));
		TAGS.put("romantic", List.of("romantic"));
		TAGS.put("thoughtful", List.of("thought-provoking", "inspiring", "melancholic"));
		TAGS.put("tense", List.of("tense", "adrenaline", "dark"));
		TAGS.put("eerie", List.of("eerie", "dark"));
	}

	private Moods() {
	}

	/** UI moods for a film that has tags. */
	public static List<String> fromTags(List<String> tagMoods) {
		return TAGS.entrySet().stream().filter(e -> e.getValue().stream().anyMatch(tagMoods::contains)).map(Map.Entry::getKey).toList();
	}

	public static List<String> of(List<String> genres) {
		return GENRES.entrySet().stream().filter(e -> e.getValue().stream().anyMatch(genres::contains)).map(Map.Entry::getKey).toList();
	}
}
