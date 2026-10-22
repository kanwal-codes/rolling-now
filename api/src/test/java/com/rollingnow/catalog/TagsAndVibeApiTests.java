package com.rollingnow.catalog;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.rollingnow.TestcontainersConfiguration;
import com.rollingnow.enrich.EmbeddingClient;
import com.rollingnow.enrich.EnrichmentStore;
import com.rollingnow.enrich.TagResult;
import com.rollingnow.ingest.CatalogueWriter;
import com.rollingnow.ingest.Fixtures;
import com.rollingnow.ingest.MovieMapper;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** The M2 read side: moods from tags, similar films and vibe search from embeddings. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class TagsAndVibeApiTests {

	@Autowired
	MockMvc mvc;
	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	EnrichmentStore store;
	@MockitoBean
	EmbeddingClient embeddings;

	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
		put(Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, null, "{\"results\":{}}"));
		put(Fixtures.movie(1002, "Sunny Side", "en", "2024-06-01", 100, "35:Comedy", 30.0, 800, 7.9, null, "{\"results\":{}}"));
		put(Fixtures.movie(1003, "Midnight Crawl", "en", "2023-02-02", 101, "53:Thriller,27:Horror", 80.0, 900, 7.1, null, "{\"results\":{}}"));
		put(Fixtures.movie(1004, "Untagged Thriller", "en", "2022-02-02", 99, "53:Thriller", 10.0, 900, 7.1, null, "{\"results\":{}}"));
	}

	private void put(String json) {
		writer.upsert(MovieMapper.map(Fixtures.parse(json), Set.of("CA")));
	}

	private static TagResult tags(String summary, int energy, String... moods) {
		return new TagResult(List.of(moods), energy, 2, "moderate", 1, List.of(), 1, "unknown", List.of("friends"), summary, 0.7);
	}

	private static float[] vec(float... head) {
		float[] v = new float[EmbeddingClient.DIMENSIONS];
		System.arraycopy(head, 0, v, 0, head.length);
		return v;
	}

	@Test
	void moodsComeFromTagsWhenAFilmHasThemAndFromGenresWhenItDoesNot() throws Exception {
		// Tagged as relaxing even though its genres say Thriller and Horror: the tags win.
		store.saveTags(1003, tags("Oddly gentle for a horror.", 1, "relaxing", "heartwarming"), "test");

		mvc.perform(get("/api/movies/1003")).andExpect(jsonPath("$.moods", containsInAnyOrder("cozy")))
				.andExpect(jsonPath("$.vibe.summary").value("Oddly gentle for a horror.")).andExpect(jsonPath("$.vibe.moods", contains("relaxing", "heartwarming")))
				.andExpect(jsonPath("$.vibe.energy").value(1)).andExpect(jsonPath("$.vibe.confidence").value(0.7));
		mvc.perform(get("/api/movies/1004")).andExpect(jsonPath("$.moods", contains("tense"))).andExpect(jsonPath("$.vibe").value(nullValue())); // untagged: genres

		mvc.perform(get("/api/movies/search").param("mood", "cozy")).andExpect(jsonPath("$[*].id", hasItem("1003")));
		mvc.perform(get("/api/movies/search").param("mood", "eerie")).andExpect(jsonPath("$[*].id", not(hasItem("1003"))));
		mvc.perform(get("/api/movies/search").param("mood", "tense")).andExpect(jsonPath("$[*].id", hasItem("1004")));
		mvc.perform(get("/api/home")).andExpect(jsonPath("$.moods.cozy[*].id", hasItem("1003")));
	}

	@Test
	void similarFilmsComeFromEmbeddingNeighboursWhenTheFilmIsEmbedded() throws Exception {
		store.saveEmbedding(1001, vec(1, 0), "a");
		store.saveEmbedding(1002, vec(0.9f, 0.1f), "b");
		store.saveEmbedding(1003, vec(0, 1), "c");

		mvc.perform(get("/api/movies/1001")).andExpect(jsonPath("$.similar[*].id", contains("1002", "1003")));
		// 1004 has no embedding, so it falls back to genre overlap instead of failing.
		mvc.perform(get("/api/movies/1004")).andExpect(status().isOk()).andExpect(jsonPath("$.similar[*].id", hasItem("1003")));
	}

	@Test
	void vibeSearchReturnsTheNearestFilmsToTheEmbeddedQuery() throws Exception {
		store.saveEmbedding(1001, vec(1, 0), "a");
		store.saveEmbedding(1002, vec(0.9f, 0.1f), "b");
		store.saveEmbedding(1003, vec(0, 1), "c");
		when(embeddings.enabled()).thenReturn(true);
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(0.1f, 1)));

		mvc.perform(get("/api/movies/vibe").param("q", "a creepy night in")).andExpect(status().isOk())
				.andExpect(jsonPath("$[0].id").value("1003")).andExpect(jsonPath("$[*].id", contains("1003", "1002", "1001")));
		mvc.perform(get("/api/movies/vibe").param("q", "x").param("limit", "1")).andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void vibeSearchValidatesInputAndReportsWhenItIsNotConfigured() throws Exception {
		when(embeddings.enabled()).thenReturn(true);
		mvc.perform(get("/api/movies/vibe").param("q", "  ")).andExpect(status().isBadRequest());
		mvc.perform(get("/api/movies/vibe").param("q", "x".repeat(301))).andExpect(status().isBadRequest());
		when(embeddings.enabled()).thenReturn(false);
		mvc.perform(get("/api/movies/vibe").param("q", "cozy")).andExpect(status().isServiceUnavailable());
	}
}
