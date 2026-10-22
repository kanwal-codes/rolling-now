package com.rollingnow.chat;

import com.rollingnow.enrich.Vocabulary;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Normalises the model's answer into Criteria inside the allowed vocabulary. Unknown values are dropped, numbers are range-checked. */
public final class CriteriaValidator {

	public static final List<String> GENRES = List.of("Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy",
			"History", "Horror", "Music", "Mystery", "Romance", "Science Fiction", "TV Movie", "Thriller", "War", "Western");
	public static final List<String> LANGUAGES = List.of("hi", "en");
	/** Ordered least to most restrictive audience, shared by Canada and the US. */
	public static final List<String> CERTIFICATIONS = List.of("G", "PG", "PG-13", "R", "NC-17");
	public static final List<String> INTENTS = List.of("search", "surprise", "similar_to", "refine", "clarify");
	public static final List<String> NOVELTY = List.of("low", "medium", "high");

	private CriteriaValidator() {
	}

	public static Criteria normalize(JsonNode n) {
		String intent = oneOf(n.path("intent_type"), INTENTS);
		String novelty = oneOf(n.path("novelty"), NOVELTY);
		return new Criteria(intent == null ? Criteria.SEARCH : intent, list(n.path("languages"), LANGUAGES, 2), list(n.path("genres_include"), GENRES, 4),
				list(n.path("genres_exclude"), GENRES, 6), range(n.path("runtime_min"), 20, 400), range(n.path("runtime_max"), 20, 400),
				range(n.path("year_min"), 1900, 2100), range(n.path("year_max"), 1900, 2100), cert(n.path("certification_max")), free(n.path("people"), 4),
				list(n.path("moods"), Vocabulary.MOODS, Vocabulary.MAX_MOODS), range(n.path("energy_max"), 1, 3), range(n.path("emotional_intensity_max"), 1, 5),
				range(n.path("romance_level_min"), 0, 3), list(n.path("humor"), Vocabulary.HUMOR, 4), range(n.path("suspense_max"), 0, 3),
				oneOf(n.path("ending"), Vocabulary.ENDING.subList(0, 4)), oneOf(n.path("context"), Vocabulary.CONTEXTS), text(n.path("vibe_text"), 240),
				text(n.path("avoid_text"), 160), text(n.path("similar_to_title"), 120), novelty == null ? "low" : novelty, text(n.path("clarification"), 240));
	}

	/** Criteria echoed back by a client are untrusted too: run them through the same checks as the model's answer. */
	public static Criteria sanitize(Criteria c) {
		var m = JsonMapper.builder().build();
		var n = m.createObjectNode();
		n.put("intent_type", c.intentType());
		n.putPOJO("languages", c.languages());
		n.putPOJO("genres_include", c.genresInclude());
		n.putPOJO("genres_exclude", c.genresExclude());
		n.putPOJO("runtime_min", c.runtimeMin());
		n.putPOJO("runtime_max", c.runtimeMax());
		n.putPOJO("year_min", c.yearMin());
		n.putPOJO("year_max", c.yearMax());
		n.putPOJO("certification_max", c.certificationMax());
		n.putPOJO("people", c.people());
		n.putPOJO("moods", c.moods());
		n.putPOJO("energy_max", c.energyMax());
		n.putPOJO("emotional_intensity_max", c.emotionalIntensityMax());
		n.putPOJO("romance_level_min", c.romanceLevelMin());
		n.putPOJO("humor", c.humor());
		n.putPOJO("suspense_max", c.suspenseMax());
		n.putPOJO("ending", c.ending());
		n.putPOJO("context", c.context());
		n.putPOJO("vibe_text", c.vibeText());
		n.putPOJO("avoid_text", c.avoidText());
		n.putPOJO("similar_to_title", c.similarToTitle());
		n.putPOJO("novelty", c.novelty());
		n.putPOJO("clarification", c.clarification());
		return normalize(m.valueToTree(n));
	}

	private static String oneOf(JsonNode n, List<String> allowed) {
		if (!n.isString()) {
			return null;
		}
		String t = n.asString().trim();
		for (String a : allowed) {
			if (a.equalsIgnoreCase(t)) {
				return a;
			}
		}
		return null;
	}

	private static String cert(JsonNode n) {
		return oneOf(n, CERTIFICATIONS);
	}

	private static List<String> list(JsonNode n, List<String> allowed, int max) {
		var out = new ArrayList<String>();
		if (n.isArray()) {
			for (var item : n) {
				String v = oneOf(item, allowed);
				if (v != null && !out.contains(v) && out.size() < max) {
					out.add(v);
				}
			}
		}
		return out;
	}

	private static List<String> free(JsonNode n, int max) {
		var out = new ArrayList<String>();
		if (n.isArray()) {
			for (var item : n) {
				String t = text(item, 80);
				if (t != null && !out.contains(t) && out.size() < max) {
					out.add(t);
				}
			}
		}
		return out;
	}

	private static Integer range(JsonNode n, int min, int max) {
		if (!n.isNumber()) {
			return null;
		}
		int v = (int) Math.round(n.asDouble());
		return v < min || v > max ? null : v;
	}

	private static String text(JsonNode n, int maxLen) {
		if (!n.isString()) {
			return null;
		}
		String s = n.asString().trim();
		return s.isEmpty() ? null : s.length() > maxLen ? s.substring(0, maxLen) : s;
	}
}
