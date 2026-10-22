package com.rollingnow.user;

import java.util.Map;
import java.util.Set;

/** What a person has done with one title, and the rules that keep it consistent. Pure, so it is easy to test. */
public final class TitleRules {

	public record State(boolean saved, boolean watched, Integer verdict, String rating, boolean remind) {
		public static State none() {
			return new State(false, false, null, null, false);
		}

		/** A title with nothing set is not stored at all. */
		public boolean isEmpty() {
			return !saved && !watched && verdict == null && rating == null && !remind;
		}
	}

	private static final Set<String> FIELDS = Set.of("saved", "watched", "verdict", "rating", "remind");

	private TitleRules() {
	}

	/**
	 * Applies a partial update: fields that are absent stay as they are; {@code verdict} and {@code rating} may be set to null to clear them.
	 * A verdict means the film was watched; un-watching clears the verdict; a new Unforgettable counts as loved and a new Not for me as a pass, unless the update names a rating itself.
	 */
	public static State apply(State cur, Map<String, Object> patch) {
		for (String key : patch.keySet()) {
			if (!FIELDS.contains(key)) {
				throw new IllegalArgumentException("Unknown field: " + key);
			}
		}
		boolean saved = patch.containsKey("saved") ? bool(patch.get("saved"), "saved") : cur.saved();
		boolean watched = patch.containsKey("watched") ? bool(patch.get("watched"), "watched") : cur.watched();
		boolean remind = patch.containsKey("remind") ? bool(patch.get("remind"), "remind") : cur.remind();
		Integer verdict = cur.verdict();
		String rating = cur.rating();
		if (patch.containsKey("rating")) {
			rating = rating(patch.get("rating"));
		}
		if (patch.containsKey("verdict")) {
			Integer next = verdict(patch.get("verdict"));
			if (next != null) {
				watched = true;
				// A new verdict sets the matching rating, unless the same update names a rating. Re-sending the same verdict changes nothing.
				if (!java.util.Objects.equals(next, verdict) && !patch.containsKey("rating")) {
					rating = next == 3 ? "love" : next == 0 ? "pass" : null;
				}
			}
			verdict = next;
		}
		if (!watched) {
			verdict = null;
		}
		return new State(saved, watched, verdict, rating, remind);
	}

	private static boolean bool(Object v, String name) {
		if (v instanceof Boolean b) {
			return b;
		}
		throw new IllegalArgumentException(name + " must be true or false");
	}

	private static Integer verdict(Object v) {
		if (v == null) {
			return null;
		}
		if (v instanceof Number n && n.intValue() >= 0 && n.intValue() <= 3 && n.doubleValue() == n.intValue()) {
			return n.intValue();
		}
		throw new IllegalArgumentException("verdict must be 0 to 3 or null");
	}

	private static String rating(Object v) {
		if (v == null) {
			return null;
		}
		if ("love".equals(v) || "pass".equals(v)) {
			return (String) v;
		}
		throw new IllegalArgumentException("rating must be love, pass or null");
	}
}
