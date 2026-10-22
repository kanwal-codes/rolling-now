package com.rollingnow.personalize;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.rollingnow.personalize.TasteModel.Signal;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class TasteModelTests {

	private static MovieFeatures film(int id, String lang, List<String> genres, List<String> moods, float... emb) {
		return new MovieFeatures(id, lang, genres, moods, 0.8, 2010, 100, List.of("Dir " + id), 7.5, 1000, emb.length == 0 ? null : emb);
	}

	private static List<Signal> many(int n, double weight, double ageDays, List<String> genres, String lang) {
		var out = new ArrayList<Signal>();
		for (int i = 0; i < n; i++) {
			out.add(new Signal(film(i, lang, genres, List.of("funny")), weight, ageDays));
		}
		return out;
	}

	@Test
	void oneClickBarelyMovesAnythingButTwentyPositivesMoveALot() {
		var one = TasteModel.learn(many(1, 1.0, 0, List.of("Comedy"), "en"));
		assertThat(one.feature("genres:Comedy").affinity()).isLessThan(0.6);
		assertThat(one.feature("genres:Comedy").confidence()).isLessThan(0.25);

		var twenty = TasteModel.learn(many(20, 1.0, 0, List.of("Comedy"), "en"));
		assertThat(twenty.feature("genres:Comedy").affinity()).isGreaterThan(0.85);
		assertThat(twenty.feature("genres:Comedy").confidence()).isGreaterThan(0.75);
	}

	@Test
	void unknownFeaturesAreNeutralWithNoConfidence() {
		var t = TasteModel.learn(many(3, 1.0, 0, List.of("Comedy"), "en"));
		assertThat(t.feature("genres:Horror")).isEqualTo(new Taste.Feature(0.5, 0));
	}

	@Test
	void dislikesCountHalfAsMuchTowardsFeatures() {
		var liked = TasteModel.learn(many(10, 1.0, 0, List.of("Horror"), "en")).feature("genres:Horror");
		var disliked = TasteModel.learn(many(10, -1.0, 0, List.of("Horror"), "en")).feature("genres:Horror");
		assertThat(disliked.affinity()).isLessThan(0.5);
		// same pseudo-observation shrinkage, but only half the signal
		assertThat(0.5 - disliked.affinity()).isLessThan(liked.affinity() - 0.5);
		assertThat(disliked.confidence()).isCloseTo(10 * 0.5 / (10 * 0.5 + TasteModel.K), within(1e-9));
	}

	@Test
	void oldSignalsCountLessThanRecentOnes() {
		var recent = TasteModel.learn(many(10, 1.0, 0, List.of("Drama"), "en")).feature("genres:Drama");
		var old = TasteModel.learn(many(10, 1.0, 730, List.of("Drama"), "en")).feature("genres:Drama"); // two half-lives
		assertThat(old.confidence()).isLessThan(recent.confidence());
		assertThat(old.affinity()).isLessThan(recent.affinity());
	}

	@Test
	void personalisedSectionsUnlockAtFivePositiveSignals() {
		assertThat(TasteModel.learn(many(4, 1.0, 0, List.of("Comedy"), "en")).unlocked()).isFalse();
		assertThat(TasteModel.learn(many(5, 0.3, 0, List.of("Comedy"), "en")).unlocked()).isTrue();
		var mixed = many(4, 1.0, 0, List.of("Comedy"), "en");
		mixed.addAll(many(6, -0.8, 0, List.of("Horror"), "en"));
		assertThat(TasteModel.learn(mixed).unlocked()).isFalse(); // dislikes are not positive signals
	}

	@Test
	void theTasteVectorIsTheWeightedMeanOfLikedFilms() {
		var signals = List.of(new Signal(film(1, "en", List.of("Comedy"), List.of(), 1, 0), 1.0, 1), new Signal(film(2, "en", List.of("Comedy"), List.of(), 0, 1), 1.0, 2),
				new Signal(film(3, "en", List.of("Horror"), List.of(), -1, -1), -1.0, 0));
		var v = TasteModel.learn(signals).vector();
		assertThat(v).containsExactly(0.5f, 0.5f); // the disliked film does not pull the vector
		assertThat(TasteModel.learn(List.of(new Signal(film(3, "en", List.of(), List.of(), 1, 1), -1.0, 0))).vector()).isNull();
	}

	@Test
	void aFilmWithLikedFeaturesScoresHigherThanOneWithDislikedFeatures() {
		var signals = new ArrayList<>(many(12, 1.0, 0, List.of("Comedy"), "hi"));
		signals.addAll(many(12, -1.0, 0, List.of("Horror"), "en"));
		var t = TasteModel.learn(signals);
		double liked = TasteModel.featureScore(t, film(100, "hi", List.of("Comedy"), List.of("funny")));
		double disliked = TasteModel.featureScore(t, film(101, "en", List.of("Horror"), List.of()));
		double unknown = TasteModel.featureScore(t, film(102, "fr", List.of("Western"), List.of()));
		assertThat(liked).isGreaterThan(unknown);
		assertThat(unknown).isGreaterThan(disliked);
		assertThat(TasteModel.reasons(t, film(100, "hi", List.of("Comedy"), List.of("funny")), 3)).contains("genres:Comedy", "languages:hi");
		assertThat(TasteModel.reasons(t, film(101, "en", List.of("Horror"), List.of()), 3)).doesNotContain("genres:Horror", "languages:en");
	}

	@Test
	void topReturnsOnlyFeaturesWeAreFairlySureAbout() {
		var t = TasteModel.learn(many(15, 1.0, 0, List.of("Comedy"), "hi"));
		assertThat(t.top("genres", 3)).containsExactly("Comedy");
		assertThat(t.top("languages", 3)).containsExactly("hi");
		assertThat(TasteModel.learn(many(1, 1.0, 0, List.of("Comedy"), "hi")).top("genres", 3)).isEmpty();
	}
}
