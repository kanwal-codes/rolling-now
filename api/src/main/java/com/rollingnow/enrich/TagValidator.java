package com.rollingnow.enrich;

import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * Turns whatever a model returned into a TagResult inside the vocabulary. Unknown values are dropped, numbers are clamped
 * or nulled, lists are capped. Models are not trusted to stay in range even when a schema says so.
 */
public final class TagValidator {

	private TagValidator() {
	}

	public static TagResult normalize(JsonNode n) {
		var moods = list(n.path("moods"), Vocabulary.MOODS, Vocabulary.MAX_MOODS);
		String ending = text(n.path("ending"));
		return new TagResult(moods, range(n.path("energy"), 1, 3), range(n.path("emotional_intensity"), 1, 5),
				oneOf(n.path("pacing"), Vocabulary.PACING), range(n.path("romance_level"), 0, 3), list(n.path("humor"), Vocabulary.HUMOR, 4),
				range(n.path("suspense"), 0, 3), ending != null && Vocabulary.ENDING.contains(ending) ? ending : "unknown",
				list(n.path("contexts"), Vocabulary.CONTEXTS, 5), summary(n.path("summary")), confidence(n.path("confidence")));
	}

	private static String text(JsonNode n) {
		return n.isString() ? n.asString().trim().toLowerCase() : null;
	}

	private static String oneOf(JsonNode n, List<String> allowed) {
		String t = text(n);
		return t != null && allowed.contains(t) ? t : null;
	}

	private static List<String> list(JsonNode n, List<String> allowed, int max) {
		var out = new ArrayList<String>();
		if (n.isArray()) {
			for (var item : n) {
				String t = text(item);
				if (t != null && allowed.contains(t) && !out.contains(t) && out.size() < max) {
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
		return v < min || v > max ? null : v; // out of range is "unknown", not a clamp to a wrong value
	}

	private static String summary(JsonNode n) {
		if (!n.isString()) {
			return null;
		}
		String s = n.asString().trim();
		return s.isEmpty() ? null : s.length() > 300 ? s.substring(0, 300) : s;
	}

	private static double confidence(JsonNode n) {
		return n.isNumber() ? Math.max(0, Math.min(1, n.asDouble())) : 0;
	}
}
