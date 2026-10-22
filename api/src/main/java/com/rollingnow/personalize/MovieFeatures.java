package com.rollingnow.personalize;

import java.util.List;

/** What the taste model knows about a film: the things a person can have a preference for. */
public record MovieFeatures(int id, String language, List<String> genres, List<String> moods, double moodConfidence, int decade, Integer runtime, List<String> directors,
		double voteAverage, int voteCount, float[] embedding) {

	/** Feature keys as "namespace:value", the same keys the taste profile is stored under. */
	public List<String> keys() {
		var out = new java.util.ArrayList<String>();
		out.add("languages:" + language);
		genres.forEach(g -> out.add("genres:" + g));
		moods.forEach(m -> out.add("moods:" + m));
		if (decade > 0) out.add("decades:" + decade + "s");
		directors.forEach(d -> out.add("people:" + d));
		return out;
	}
}
