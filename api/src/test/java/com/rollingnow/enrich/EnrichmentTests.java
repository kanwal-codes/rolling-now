package com.rollingnow.enrich;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.rollingnow.TestcontainersConfiguration;
import com.rollingnow.ingest.CatalogueWriter;
import com.rollingnow.ingest.Fixtures;
import com.rollingnow.ingest.MovieMapper;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class EnrichmentTests {

	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	EnrichmentStore store;

	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
		put(Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, null, "{\"results\":{}}"));
		put(Fixtures.movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30.0, 800, 7.9, null, "{\"results\":{}}"));
	}

	private void put(String json) {
		writer.upsert(MovieMapper.map(Fixtures.parse(json), Set.of("CA")));
	}

	private static TagResult tags(String summary, String... moods) {
		return new TagResult(List.of(moods), 2, 2, "fast", 1, List.of("dry"), 1, "unknown", List.of("friends"), summary, 0.7);
	}

	@Test
	void pendingListsUntaggedFilmsAndSavingTagsRemovesThemFromTheQueue() {
		assertThat(store.pending(10, false)).extracting(TagInput::id).containsExactly(1001, 1002);
		store.saveTags(1001, tags("A light comedy.", "funny", "romantic"), "test-model");

		assertThat(store.pending(10, false)).extracting(TagInput::id).containsExactly(1002);
		assertThat(store.pending(10, true)).hasSize(2); // force re-queues everything
		var row = db.sql("select moods, model, prompt_version, source, summary from movie_tag where movie_id = 1001").query((rs, i) -> rs.getString("model") + "|" + rs.getString("prompt_version")
				+ "|" + rs.getString("source") + "|" + rs.getString("summary") + "|" + String.join(",", (String[]) rs.getArray("moods").getArray())).single();
		assertThat(row).isEqualTo("test-model|v1|llm|A light comedy.|funny,romantic");
	}

	@Test
	void humanReviewedTagsAreNeverOverwritten() {
		store.saveTags(1001, tags("Original.", "funny"), "m1");
		db.sql("update movie_tag set reviewed = true where movie_id = 1001").update();
		store.saveTags(1001, tags("Overwritten?", "dark"), "m2");
		assertThat(db.sql("select summary from movie_tag where movie_id = 1001").query(String.class).single()).isEqualTo("Original.");
	}

	@Test
	void embeddingsAreStoredAndOnlyRebuiltWhenTheTextChanges() {
		store.saveTags(1001, tags("A light comedy.", "funny"), "m");
		var first = store.needingEmbedding(10);
		assertThat(first).extracting(EnrichmentStore.EmbedRow::id).containsExactlyInAnyOrder(1001, 1002); // untagged films are embedded too
		var tagged = first.stream().filter(r -> r.id() == 1001).findFirst().orElseThrow();
		assertThat(tagged.text()).startsWith("A light comedy.").contains("Mood: funny").contains("Genres: Comedy, Romance").doesNotContain("(2025)");

		float[] v = new float[EmbeddingClient.DIMENSIONS];
		v[0] = 1f;
		first.forEach(r -> store.saveEmbedding(r.id(), v, r.hash()));
		assertThat(store.needingEmbedding(10)).isEmpty();

		store.saveTags(1001, tags("A different summary.", "funny"), "m"); // text changes, so it is stale again
		assertThat(store.needingEmbedding(10)).extracting(EnrichmentStore.EmbedRow::id).containsExactly(1001);
		store.saveTags(1002, tags("Now tagged.", "melancholic"), "m"); // an untagged film that gets tags is re-embedded
		assertThat(store.needingEmbedding(10)).extracting(EnrichmentStore.EmbedRow::id).containsExactlyInAnyOrder(1001, 1002);
	}

	@Test
	void pilotSampleIsStratifiedAndStable() {
		var a = store.pilotSample(4);
		assertThat(a).extracting(TagInput::id).containsExactlyInAnyOrderElementsOf(store.pilotSample(4).stream().map(TagInput::id).toList());
		assertThat(a).extracting(TagInput::language).contains("en", "hi");
	}

	@Test
	void openAiCompatibleTaggerSendsTheSchemaAndParsesTheAnswer() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var tagger = new OpenAiCompatTagger(new LlmProperties.Provider("key-123", "gpt-oss-120b", "https://cerebras.test/v1"), builder);
		server.expect(requestTo(containsString("/chat/completions"))).andExpect(header("Authorization", "Bearer key-123"))
				.andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.content().string(containsString("\"json_schema\"")))
				.andRespond(withSuccess("""
						{"choices":[{"finish_reason":"stop","message":{"content":"{\\"moods\\":[\\"funny\\",\\"made-up\\"],\\"energy\\":2,\\"emotional_intensity\\":2,\\"pacing\\":\\"fast\\",\\"romance_level\\":1,\\"humor\\":[],\\"suspense\\":0,\\"ending\\":\\"unknown\\",\\"contexts\\":[\\"friends\\"],\\"summary\\":\\"Light.\\",\\"confidence\\":0.7}"}}],
						 "usage":{"prompt_tokens":900,"completion_tokens":120}}""", MediaType.APPLICATION_JSON));

		var r = tagger.tag(new TagInput(1, "T", 2020, "en", List.of("Comedy"), List.of(), "", "An overview."));

		assertThat(r.tags().moods()).containsExactly("funny"); // "made-up" is outside the vocabulary
		assertThat(r.inputTokens()).isEqualTo(900);
		assertThat(r.outputTokens()).isEqualTo(120);
		server.verify();
	}

	@Test
	void anEmptyOrNonJsonCompletionIsATagFailureNotACrash() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var tagger = new OpenAiCompatTagger(new LlmProperties.Provider("k", "m", "https://cerebras.test/v1"), builder);
		server.expect(requestTo(containsString("/chat/completions"))).andRespond(withSuccess("{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"\"}}]}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(containsString("/chat/completions"))).andRespond(withSuccess("{\"choices\":[{\"message\":{\"content\":\"sorry, I cannot\"}}]}", MediaType.APPLICATION_JSON));
		var in = new TagInput(1, "T", 2020, "en", List.of(), List.of(), "", "x");

		org.assertj.core.api.Assertions.assertThatThrownBy(() -> tagger.tag(in)).isInstanceOf(Tagger.TagFailure.class).hasMessageContaining("empty");
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> tagger.tag(in)).isInstanceOf(Tagger.TagFailure.class).hasMessageContaining("not JSON");
	}

	@Test
	void embeddingClientBatchesAndChecksDimensions() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var client = new EmbeddingClient(new LlmProperties.Provider("k", "text-embedding-3-small", "https://openai.test/v1"), builder);
		String vec = "[" + "0.5,".repeat(EmbeddingClient.DIMENSIONS - 1) + "0.5]";
		server.expect(requestTo(containsString("/embeddings"))).andRespond(withSuccess("{\"data\":[{\"embedding\":" + vec + "},{\"embedding\":" + vec + "}]}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(containsString("/embeddings"))).andRespond(withSuccess("{\"data\":[{\"embedding\":[0.1,0.2]}]}", MediaType.APPLICATION_JSON));

		var out = client.embed(List.of("a", "b"));
		assertThat(out).hasSize(2);
		assertThat(out.get(0)).hasSize(EmbeddingClient.DIMENSIONS);
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> client.embed(List.of("c"))).isInstanceOf(IllegalStateException.class).hasMessageContaining("dimensions");
	}

	@Test
	void embeddingClientRetriesRateLimits() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var client = new EmbeddingClient(new LlmProperties.Provider("k", "m", "https://openai.test/v1"), builder);
		String vec = "[" + "0.5,".repeat(EmbeddingClient.DIMENSIONS - 1) + "0.5]";
		server.expect(requestTo(containsString("/embeddings"))).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).header("Retry-After", "0"));
		server.expect(requestTo(containsString("/embeddings"))).andRespond(withSuccess("{\"data\":[{\"embedding\":" + vec + "}]}", MediaType.APPLICATION_JSON));
		assertThat(client.embed(List.of("a"))).hasSize(1);
		server.verify();
	}
}
