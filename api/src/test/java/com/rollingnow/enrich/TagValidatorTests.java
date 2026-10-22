package com.rollingnow.enrich;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class TagValidatorTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private static TagResult normalize(String json) {
		return TagValidator.normalize(JSON.readTree(json));
	}

	@Test
	void aWellFormedAnswerPassesThrough() {
		var t = normalize("""
				{"moods":["funny","romantic"],"energy":2,"emotional_intensity":2,"pacing":"fast","romance_level":3,"humor":["dry"],"suspense":0,
				 "ending":"happy","contexts":["date_night"],"summary":"A light romance.","confidence":0.8}""");
		assertThat(t.moods()).containsExactly("funny", "romantic");
		assertThat(t.energy()).isEqualTo(2);
		assertThat(t.pacing()).isEqualTo("fast");
		assertThat(t.ending()).isEqualTo("happy");
		assertThat(t.confidence()).isEqualTo(0.8);
	}

	@Test
	void valuesOutsideTheVocabularyAreDroppedNotStored() {
		var t = normalize("""
				{"moods":["funny","spooky","FUNNY","dark","tense","eerie","relaxing"],"pacing":"glacial","humor":["witty"],"ending":"cliffhanger",
				 "contexts":["date_night","commute"],"summary":"x","confidence":0.5}""");
		assertThat(t.moods()).containsExactly("funny", "dark", "tense", "eerie"); // unknown and duplicate dropped, capped at four
		assertThat(t.pacing()).isNull();
		assertThat(t.humor()).isEmpty();
		assertThat(t.ending()).isEqualTo("unknown");
		assertThat(t.contexts()).containsExactly("date_night");
	}

	@Test
	void numbersOutOfRangeBecomeUnknownAndConfidenceIsClamped() {
		var t = normalize("{\"moods\":[],\"energy\":7,\"emotional_intensity\":0,\"romance_level\":4,\"suspense\":-1,\"summary\":\"x\",\"confidence\":3}");
		assertThat(t.energy()).isNull();
		assertThat(t.emotionalIntensity()).isNull();
		assertThat(t.romanceLevel()).isNull();
		assertThat(t.suspense()).isNull();
		assertThat(t.confidence()).isEqualTo(1.0);
	}

	@Test
	void missingOrWrongTypedFieldsDegradeToNullOrEmpty() {
		var t = normalize("{\"moods\":\"funny\",\"energy\":\"high\",\"summary\":42}");
		assertThat(t.moods()).isEmpty();
		assertThat(t.energy()).isNull();
		assertThat(t.summary()).isNull();
		assertThat(t.confidence()).isZero();
		assertThat(t.ending()).isEqualTo("unknown");
	}

	@Test
	void theSchemaOnlyAllowsTheVocabulary() {
		@SuppressWarnings("unchecked")
		var props = (java.util.Map<String, Object>) Vocabulary.schema().get("properties");
		assertThat(props).containsKeys("moods", "energy", "emotional_intensity", "pacing", "romance_level", "humor", "suspense", "ending", "contexts", "summary", "confidence");
		assertThat(Vocabulary.schema().get("additionalProperties")).isEqualTo(false);
		assertThat(AnthropicTagger.simplify(Vocabulary.schema()).toString()).doesNotContain("maxItems").doesNotContain("minimum");
	}
}
