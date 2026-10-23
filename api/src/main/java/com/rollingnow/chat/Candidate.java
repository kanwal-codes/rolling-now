package com.rollingnow.chat;

import java.util.List;

/** A film that passed the hard filters, with everything the ranker needs. Tag fields are null when the film is untagged or the model could not tell. */
public record Candidate(int id, String title, int year, Integer runtime, String language, List<String> genres, List<String> moods, Integer energy,
		Integer intensity, Integer romance, List<String> humor, Integer suspense, String ending, List<String> contexts, double confidence,
		double voteAverage, int voteCount, double popularity, Double similarity, float[] embedding, String summary, List<String> countries) {

	public Candidate withSimilarity(Double s) {
		return new Candidate(id, title, year, runtime, language, genres, moods, energy, intensity, romance, humor, suspense, ending, contexts, confidence, voteAverage, voteCount,
				popularity, s, embedding, summary, countries);
	}

	/** Franchise key for the "max 2 per franchise" rule: the title before a colon, ignoring a trailing sequel number. */
	public String franchise() {
		String t = title.split("[:\\-–]")[0].trim().toLowerCase().replaceAll("\\s+(\\d+|ii|iii|iv|v|vi)$", "");
		return t;
	}

	public String primaryGenre() {
		return genres.isEmpty() ? "" : genres.get(0);
	}
}
