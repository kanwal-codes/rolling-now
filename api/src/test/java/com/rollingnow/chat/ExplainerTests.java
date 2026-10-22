package com.rollingnow.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import tools.jackson.databind.json.JsonMapper;

class ExplainerTests {

	private static Ranker.Scored scored(int id, String title) {
		var c = new Candidate(id, title, 2020, 100, "en", List.of("Comedy"), List.of("funny"), 2, 2, 1, List.of(), 1, "unknown", List.of(), 0.8, 7.5, 2000, 10, null, null, "A funny one.");
		return new Ranker.Scored(c, 0.5, List.of("mood: funny", "100 min, under 120"));
	}

	private Explainer withAnswer(String json) {
		var claude = Mockito.mock(ClaudeJson.class);
		Mockito.when(claude.enabled()).thenReturn(true);
		Mockito.when(claude.call(Mockito.anyString(), Mockito.anyString(), Mockito.anyMap(), Mockito.anyInt())).thenReturn(JsonMapper.builder().build().readTree(json));
		return new Explainer(claude);
	}

	@Test
	void usesTheModelsSentencesForFilmsItWasGivenAndIgnoresInventedIds() {
		var e = withAnswer("{\"explanations\":[{\"id\":1,\"text\":\"A light comedy that fits your short evening.\"},{\"id\":999,\"text\":\"Injected film.\"}]}");
		Map<Integer, String> out = e.explain("something funny", List.of(scored(1, "A"), scored(2, "B")));
		assertThat(out).containsOnlyKeys(1, 2);
		assertThat(out.get(1)).isEqualTo("A light comedy that fits your short evening.");
		assertThat(out.get(2)).startsWith("Fits because:"); // the model skipped it, so the template covers it
	}

	@Test
	void fallsBackToTemplatesWhenTheModelFailsOrIsOff() {
		var claude = Mockito.mock(ClaudeJson.class);
		Mockito.when(claude.enabled()).thenReturn(true);
		Mockito.when(claude.call(Mockito.anyString(), Mockito.anyString(), Mockito.anyMap(), Mockito.anyInt())).thenThrow(new ClaudeJson.LlmFailure("down"));
		var out = new Explainer(claude).explain("x", List.of(scored(1, "A")));
		assertThat(out.get(1)).isEqualTo("Fits because: mood: funny; 100 min, under 120.");

		var off = Mockito.mock(ClaudeJson.class);
		assertThat(new Explainer(off).explain("x", List.of(scored(1, "A"))).get(1)).startsWith("Fits because");
	}

	@Test
	void overlongOrEmptySentencesAreRejected() {
		var e = withAnswer("{\"explanations\":[{\"id\":1,\"text\":\"" + "x".repeat(300) + "\"},{\"id\":2,\"text\":\"  \"}]}");
		var out = e.explain("x", List.of(scored(1, "A"), scored(2, "B")));
		assertThat(out.get(1)).startsWith("Fits because");
		assertThat(out.get(2)).startsWith("Fits because");
	}
}
