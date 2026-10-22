package com.rollingnow.enrich;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** The controlled vocabulary from SPEC section 4.1, and the JSON schema built from it. One source of truth. */
public final class Vocabulary {

	public static final String PROMPT_VERSION = "v1";

	public static final List<String> MOODS = List.of("relaxing", "uplifting", "heartwarming", "funny", "whimsical", "nostalgic", "romantic",
			"inspiring", "thought-provoking", "melancholic", "tense", "adrenaline", "eerie", "dark");
	public static final List<String> PACING = List.of("slow", "moderate", "fast");
	public static final List<String> HUMOR = List.of("dry", "slapstick", "situational", "dark");
	public static final List<String> ENDING = List.of("happy", "bittersweet", "tragic", "open", "unknown");
	public static final List<String> CONTEXTS = List.of("solo", "date_night", "friends", "family", "late_night");
	public static final int MAX_MOODS = 4;

	private Vocabulary() {
	}

	private static Map<String, Object> intRange(int min, int max, String description) {
		return Map.of("type", List.of("integer", "null"), "minimum", min, "maximum", max, "description", description);
	}

	private static Map<String, Object> enumArray(List<String> values, int max, String description) {
		return Map.of("type", "array", "items", Map.of("type", "string", "enum", values), "maxItems", max, "description", description);
	}

	/** JSON Schema for the model's answer. Nullable fields mean "the input does not support this". */
	public static Map<String, Object> schema() {
		var props = new LinkedHashMap<String, Object>();
		props.put("moods", enumArray(MOODS, MAX_MOODS, "1 to 4 moods that best describe the feel of watching this film"));
		props.put("energy", intRange(1, 3, "1 calm, 3 high energy"));
		props.put("emotional_intensity", intRange(1, 5, "1 light, 5 devastating"));
		props.put("pacing", Map.of("type", "string", "enum", withUnknown(PACING), "description", "unknown when the facts do not say"));
		props.put("romance_level", intRange(0, 3, "0 none, 1 subtle, 2 subplot, 3 central"));
		props.put("humor", enumArray(HUMOR, 4, "kinds of humour present; empty when none"));
		props.put("suspense", intRange(0, 3, "0 none to 3 high"));
		props.put("ending", Map.of("type", "string", "enum", ENDING, "description", "unknown unless the input says how it ends"));
		props.put("contexts", enumArray(CONTEXTS, 5, "situations this film suits"));
		props.put("summary", Map.of("type", "string", "description", "one plain sentence on the feel of the film, not the plot"));
		props.put("confidence", Map.of("type", "number", "minimum", 0, "maximum", 1, "description", "overall confidence given how much the input says"));
		return Map.of("type", "object", "properties", props, "required", List.copyOf(props.keySet()), "additionalProperties", false);
	}

	private static List<String> withUnknown(List<String> values) {
		var l = new java.util.ArrayList<>(values);
		l.add("unknown");
		return l;
	}
}
