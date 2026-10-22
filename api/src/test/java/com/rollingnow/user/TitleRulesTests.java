package com.rollingnow.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.rollingnow.user.TitleRules.State;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TitleRulesTests {

	private static Map<String, Object> patch(Object... kv) {
		var m = new HashMap<String, Object>();
		for (int i = 0; i < kv.length; i += 2) {
			m.put((String) kv[i], kv[i + 1]);
		}
		return m;
	}

	@Test
	void absentFieldsStayAsTheyAre() {
		var s = TitleRules.apply(new State(true, false, null, null, false), patch("remind", true));
		assertThat(s).isEqualTo(new State(true, false, null, null, true));
	}

	@Test
	void aVerdictMeansWatchedAndTheExtremesCountAsLovedOrPassed() {
		assertThat(TitleRules.apply(State.none(), patch("verdict", 3))).isEqualTo(new State(false, true, 3, "love", false));
		assertThat(TitleRules.apply(State.none(), patch("verdict", 0))).isEqualTo(new State(false, true, 0, "pass", false));
		assertThat(TitleRules.apply(new State(false, true, 3, "love", false), patch("verdict", 2))).isEqualTo(new State(false, true, 2, null, false));
	}

	@Test
	void anExplicitRatingWinsAndResendingTheSameVerdictKeepsTheRating() {
		assertThat(TitleRules.apply(State.none(), patch("verdict", 2, "rating", "love"))).isEqualTo(new State(false, true, 2, "love", false));
		// the web app sends the whole state each time: same verdict, rating set by the heart
		assertThat(TitleRules.apply(new State(false, true, 2, "love", false), patch("saved", false, "watched", true, "verdict", 2, "rating", "love", "remind", false)))
				.isEqualTo(new State(false, true, 2, "love", false));
		assertThat(TitleRules.apply(new State(false, true, 2, "love", false), patch("verdict", 2))).isEqualTo(new State(false, true, 2, "love", false));
	}

	@Test
	void unwatchingClearsTheVerdictButKeepsTheRating() {
		var s = TitleRules.apply(new State(false, true, 2, "love", false), patch("watched", false));
		assertThat(s).isEqualTo(new State(false, false, null, "love", false));
	}

	@Test
	void ratingsAndVerdictsCanBeClearedWithNull() {
		assertThat(TitleRules.apply(new State(false, true, 2, "love", false), patch("rating", null)).rating()).isNull();
		assertThat(TitleRules.apply(new State(false, true, 2, null, false), patch("verdict", null)).verdict()).isNull();
	}

	@Test
	void aStateWithNothingSetIsEmpty() {
		assertThat(TitleRules.apply(new State(true, false, null, null, false), patch("saved", false)).isEmpty()).isTrue();
		assertThat(State.none().isEmpty()).isTrue();
	}

	@Test
	void badInputIsRejected() {
		assertThatThrownBy(() -> TitleRules.apply(State.none(), patch("verdict", 4))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> TitleRules.apply(State.none(), patch("verdict", 1.5))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> TitleRules.apply(State.none(), patch("rating", "meh"))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> TitleRules.apply(State.none(), patch("saved", "yes"))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> TitleRules.apply(State.none(), patch("admin", true))).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Unknown field");
	}
}
