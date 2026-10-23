package com.rollingnow.chat;

import java.util.List;

/**
 * What the user is asking for, as structured data. Hard fields filter; soft fields score and never filter (SPEC 5.2).
 * The client sends the previous Criteria back with each message, so the server stays stateless.
 */
public record Criteria(String intentType, List<String> languages, List<String> genresInclude, List<String> genresExclude, Integer runtimeMin,
		Integer runtimeMax, Integer yearMin, Integer yearMax, String certificationMax, List<String> people, List<String> moods,
		Integer energyMax, Integer emotionalIntensityMax, Integer romanceLevelMin, List<String> humor, Integer suspenseMax, String ending,
		String context, String vibeText, String avoidText, String similarToTitle, String novelty, String clarification) {

	public static final String SEARCH = "search";
	public static final String SURPRISE = "surprise";
	public static final String SIMILAR_TO = "similar_to";
	public static final String REFINE = "refine";
	public static final String CLARIFY = "clarify";

	public static Criteria empty() {
		return new Criteria(SEARCH, List.of(), List.of(), List.of(), null, null, null, null, null, List.of(), List.of(), null, null, null, List.of(),
				null, null, null, null, null, null, "low", null);
	}

	/**
	 * Standing preferences as defaults: avoided genres are excluded unless this request names the genre, and the earliest year, rating cap and length cap apply
	 * unless the request says something of its own about years, rating or length. What the person asks for right now always wins.
	 */
	public Criteria withPreferences(com.rollingnow.personalize.Preferences p) {
		if (p == null || p.isEmpty()) {
			return this;
		}
		var exclude = new java.util.ArrayList<>(genresExclude);
		for (String g : p.avoidGenres()) {
			if (!genresInclude.contains(g) && !exclude.contains(g)) exclude.add(g);
		}
		Integer ymin = yearMin != null || yearMax != null ? yearMin : p.yearMin();
		String cert = certificationMax != null ? certificationMax : p.certificationMax();
		Integer rmax = runtimeMax != null || runtimeMin != null ? runtimeMax : p.runtimeMax();
		return new Criteria(intentType, languages, genresInclude, exclude, runtimeMin, rmax, ymin, yearMax, cert, people, moods, energyMax, emotionalIntensityMax, romanceLevelMin, humor,
				suspenseMax, ending, context, vibeText, avoidText, similarToTitle, novelty, clarification);
	}

	public Criteria withLanguages(List<String> l) {
		return new Criteria(intentType, l, genresInclude, genresExclude, runtimeMin, runtimeMax, yearMin, yearMax, certificationMax, people, moods, energyMax,
				emotionalIntensityMax, romanceLevelMin, humor, suspenseMax, ending, context, vibeText, avoidText, similarToTitle, novelty, clarification);
	}

	public boolean hasHardFilter() {
		return !languages.isEmpty() || !genresInclude.isEmpty() || !genresExclude.isEmpty() || runtimeMin != null || runtimeMax != null
				|| yearMin != null || yearMax != null || certificationMax != null || !people.isEmpty();
	}

	public boolean hasSoftAttribute() {
		return !moods.isEmpty() || energyMax != null || emotionalIntensityMax != null || romanceLevelMin != null || !humor.isEmpty()
				|| suspenseMax != null || ending != null || context != null || (vibeText != null && !vibeText.isBlank());
	}

	/** True when there is nothing to search on, so the right move is to ask one question. */
	public boolean isEmptyRequest() {
		return !hasHardFilter() && !hasSoftAttribute() && similarToTitle == null && !SURPRISE.equals(intentType);
	}
}
