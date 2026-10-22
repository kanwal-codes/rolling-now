package com.rollingnow.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class RankerTests {

	private final Ranker ranker = new Ranker(new RankingProperties(0.30, 0.25, 0.25, 0.15, 0.05, 500, 0.7, 4, 2));

	private static Candidate film(int id, String title, List<String> genres, List<String> moods, Integer intensity, double confidence, double avg, int votes,
			Double similarity, float[] emb) {
		return new Candidate(id, title, 2020, 100, "en", genres, moods, 2, intensity, 1, List.of(), 1, "unknown", List.of("friends"), confidence, avg, votes, 10, similarity, emb, null);
	}

	private static Criteria criteria(java.util.function.UnaryOperator<Criteria> f) {
		return f.apply(Criteria.empty());
	}

	private static Criteria withMoods(String... moods) {
		return new Criteria("search", List.of(), List.of(), List.of(), null, null, null, null, null, List.of(), List.of(moods), null, null, null, List.of(), null, null, null,
				null, null, null, "low", null);
	}

	@Test
	void matchingMoodsOutrankNonMatchingOnesWhenMoodsAreRequested() {
		var cosy = film(1, "Cosy", List.of("Comedy"), List.of("relaxing", "heartwarming"), 1, 0.8, 7, 1000, null, null);
		var grim = film(2, "Grim", List.of("Drama"), List.of("dark", "tense"), 4, 0.8, 7, 1000, null, null);
		var ranked = ranker.score(List.of(grim, cosy), withMoods("relaxing", "heartwarming"), 6.5);
		assertThat(ranked).extracting(s -> s.candidate().id()).containsExactly(1, 2);
	}

	@Test
	void anUnknownTagIsNeutralNotAMiss() {
		var untagged = film(1, "Untagged", List.of("Drama"), null, null, 0.0, 7, 1000, null, null);
		assertThat(ranker.tagMatch(untagged, withMoods("relaxing"))).isEqualTo(0.5);
	}

	@Test
	void lowConfidenceTagsAreBlendedTowardsNeutral() {
		var sure = film(1, "Sure", List.of("Comedy"), List.of("relaxing"), 1, 1.0, 7, 1000, null, null);
		var unsure = film(2, "Unsure", List.of("Comedy"), List.of("relaxing"), 1, 0.2, 7, 1000, null, null);
		var c = withMoods("relaxing");
		assertThat(ranker.tagMatch(sure, c)).isEqualTo(1.0);
		assertThat(ranker.tagMatch(unsure, c)).isBetween(0.5, 1.0).isLessThan(0.7);
	}

	@Test
	void theQualityTermIsBayesianSoFewVotesCannotBeatManyVotes() {
		var thin = film(1, "Thin", List.of(), List.of(), null, 0.5, 9.0, 40, null, null);
		var solid = film(2, "Solid", List.of(), List.of(), null, 0.5, 8.0, 40000, null, null);
		assertThat(ranker.bayes(thin, 6.5)).isLessThan(ranker.bayes(solid, 6.5));
	}

	@Test
	void semanticSimilarityDrivesTheOrderWhenOnlyAFeelingIsGiven() {
		var near = film(1, "Near", List.of(), List.of(), null, 0.5, 6, 500, 0.9, null);
		var far = film(2, "Far", List.of(), List.of(), null, 0.5, 8, 500, 0.4, null);
		var c = criteria(x -> new Criteria("search", List.of(), List.of(), List.of(), null, null, null, null, null, List.of(), List.of(), null, null, null, List.of(), null,
				null, null, "a gentle evening", null, null, "low", null));
		assertThat(ranker.score(List.of(far, near), c, 6.5)).extracting(s -> s.candidate().id()).containsExactly(1, 2);
	}

	@Test
	void withNothingElseToGoOnTheRankFallsBackToQuality() {
		var better = film(1, "Better", List.of(), List.of(), null, 0.5, 8.5, 20000, null, null);
		var worse = film(2, "Worse", List.of(), List.of(), null, 0.5, 6.0, 20000, null, null);
		assertThat(ranker.score(List.of(worse, better), Criteria.empty(), 6.5)).extracting(s -> s.candidate().id()).containsExactly(1, 2);
	}

	@Test
	void diversifyCapsPerGenreAndPerFranchise() {
		var list = new java.util.ArrayList<Candidate>();
		for (int i = 1; i <= 5; i++) {
			list.add(film(i, "Space Saga " + i + ": Part", List.of("Science Fiction"), List.of(), null, 0.5, 8, 5000, null, null));
		}
		for (int i = 6; i <= 12; i++) {
			list.add(film(i, "Drama " + i, List.of("Drama"), List.of(), null, 0.5, 7, 5000, null, null));
		}
		var picked = ranker.diversify(ranker.score(list, Criteria.empty(), 6.5), 8);
		long saga = picked.stream().filter(s -> s.candidate().title().startsWith("Space Saga")).count();
		long drama = picked.stream().filter(s -> s.candidate().primaryGenre().equals("Drama")).count();
		assertThat(saga).isLessThanOrEqualTo(2); // franchise cap
		assertThat(drama).isLessThanOrEqualTo(4); // genre cap
	}

	@Test
	void mmrPrefersADifferentFilmOverANearDuplicate() {
		float[] a = {1, 0};
		float[] dup = {0.99f, 0.01f};
		float[] other = {0, 1};
		var first = film(1, "A", List.of("Drama"), List.of(), null, 0.5, 8.0, 5000, null, a);
		var nearDup = film(2, "B", List.of("Comedy"), List.of(), null, 0.5, 7.5, 5000, null, dup);
		var different = film(3, "C", List.of("Horror"), List.of(), null, 0.5, 7.5, 5000, null, other);
		var picked = ranker.diversify(ranker.score(List.of(first, nearDup, different), Criteria.empty(), 6.5), 2);
		assertThat(picked).extracting(s -> s.candidate().id()).containsExactly(1, 3);
	}

	@Test
	void reasonsAreFactsDrawnFromTheCriteriaAndTheFilm() {
		var x = new Candidate(1, "T", 1999, 95, "hi", List.of("Romance"), List.of("romantic", "funny"), 2, 2, 3, List.of(), 0, "happy", List.of("date_night"), 0.8, 7.9, 3000, 5, null, null, null);
		var c = new Criteria("search", List.of("hi"), List.of("Romance"), List.of(), null, 120, null, null, null, List.of(), List.of("romantic"), null, 2, null, List.of(), null, null,
				"date_night", null, null, null, "low", null);
		assertThat(Ranker.reasons(x, c)).contains("language: Hindi", "95 min, under 120", "genre: Romance", "mood: romantic", "suits: date night").anyMatch(s -> s.startsWith("well rated"));
	}
}
