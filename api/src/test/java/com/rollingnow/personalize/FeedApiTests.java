package com.rollingnow.personalize;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.rollingnow.TestcontainersConfiguration;
import com.rollingnow.enrich.EmbeddingClient;
import com.rollingnow.enrich.EnrichmentStore;
import com.rollingnow.enrich.TagResult;
import com.rollingnow.ingest.CatalogueWriter;
import com.rollingnow.ingest.Fixtures;
import com.rollingnow.ingest.MovieMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class FeedApiTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final MediaType APPLICATION_JSON = MediaType.APPLICATION_JSON;

	@Autowired
	MockMvc mvc;
	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	EnrichmentStore store;

	/** 1001 to 1030: Hindi comedies. 2001 to 2030: English horror. Their embeddings point in different directions. */
	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
		for (int i = 1; i <= 30; i++) {
			add(1000 + i, "Hasi Ghar " + i, "hi", "35:Comedy", new float[] { 1, 0.01f * i, 0 }, List.of("funny", "heartwarming"), 800 + i * 40);
			add(2000 + i, "Night Terror " + i, "en", "27:Horror", new float[] { 0, 1, 0.01f * i }, List.of("eerie", "dark"), 900 + i * 40);
		}
	}

	private void add(int id, String title, String lang, String genre, float[] vec, List<String> moods, int votes) {
		writer.upsert(MovieMapper.map(Fixtures.parse(Fixtures.movie(id, title, lang, "2019-05-05", 100, genre, 50 + id % 30, votes, 7.0 + (id % 10) / 10.0, null, "{\"results\":{}}")), Set.of("CA")));
		float[] v = new float[EmbeddingClient.DIMENSIONS];
		System.arraycopy(vec, 0, v, 0, vec.length);
		store.saveEmbedding(id, v, "h" + id);
		store.saveTags(id, new TagResult(moods, 2, 2, "moderate", 0, List.of(), 1, "unknown", List.of(), "A feel.", 0.8), "t");
	}

	private static RequestPostProcessor as(String sub) {
		return jwt().jwt(j -> j.subject(sub));
	}

	private void react(String user, int film, String json) throws Exception {
		mvc.perform(put("/api/me/titles/movie/" + film).with(as(user)).contentType(APPLICATION_JSON).content(json)).andExpect(status().isOk());
	}

	private List<String> allIds(String body) {
		var ids = new ArrayList<String>();
		JSON.readTree(body).path("sections").forEach(s -> s.path("films").forEach(f -> ids.add(f.path("id").asString())));
		return ids;
	}

	private String fetch(String url, String user) throws Exception {
		var req = get(url);
		if (user != null) req = req.with(as(user));
		return mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
	}

	@Test
	void aVisitorGetsEditorialSectionsForTheirLanguagesAndNoFilmTwice() throws Exception {
		var body = fetch("/api/feed?languages=en", null);
		var tree = JSON.readTree(body);
		assertThat(tree.path("personalised").asBoolean()).isFalse();
		var ids = new ArrayList<String>();
		tree.path("sections").forEach(s -> {
			assertThat(s.path("films").size()).isGreaterThanOrEqualTo(4);
			s.path("films").forEach(f -> ids.add(f.path("id").asString()));
		});
		assertThat(tree.path("sections").get(0).path("id").asString()).isEqualTo("popular-en");
		assertThat(ids).doesNotHaveDuplicates();
		assertThat(ids).allMatch(id -> id.startsWith("2")); // English only: the Hindi comedies are not shown
	}

	@Test
	void personalisedSectionsStayLockedUntilFivePositiveSignals() throws Exception {
		for (int i = 1; i <= 4; i++) react("u", 1000 + i, "{\"rating\":\"love\"}");
		assertThat(JSON.readTree(fetch("/api/me/feed", "u")).path("personalised").asBoolean()).isFalse();
		react("u", 1005, "{\"rating\":\"love\"}");
		assertThat(JSON.readTree(fetch("/api/me/feed", "u")).path("personalised").asBoolean()).isTrue();
	}

	@Test
	void lovingComediesPutsSimilarFilmsFirstAndNeverShowsWhatWasAlreadySeen() throws Exception {
		for (int i = 1; i <= 6; i++) react("u", 1000 + i, "{\"rating\":\"love\"}");
		react("u", 1007, "{\"watched\":true}");
		react("u", 2001, "{\"rating\":\"pass\"}");

		var body = fetch("/api/me/feed", "u");
		var tree = JSON.readTree(body);
		assertThat(tree.path("personalised").asBoolean()).isTrue();
		var first = tree.path("sections").get(0);
		assertThat(first.path("id").asString()).isEqualTo("for-you");
		assertThat(first.path("reason").asString()).containsIgnoringCase("comedy");
		long comedies = 0;
		for (var f : first.path("films")) {
			if (f.path("id").asString().startsWith("1")) comedies++;
		}
		assertThat(comedies).isGreaterThanOrEqualTo(first.path("films").size() - 1L);
		var ids = allIds(body);
		assertThat(ids).doesNotContain("1007", "2001").doesNotHaveDuplicates();
		assertThat(tree.path("sections").size()).isLessThanOrEqualTo(6);
	}

	@Test
	void aSectionBecauseYouLovedAFilmIsBuiltFromThatFilmsNeighbours() throws Exception {
		for (int i = 1; i <= 5; i++) react("u", 1000 + i, "{\"rating\":\"love\"}");
		var tree = JSON.readTree(fetch("/api/me/feed", "u"));
		var loved = new ArrayList<String>();
		tree.path("sections").forEach(s -> {
			if (s.path("id").asString().startsWith("loved-")) loved.add(s.path("title").asString());
		});
		assertThat(loved).isNotEmpty().allMatch(t -> t.startsWith("Because you loved Hasi Ghar"));
	}

	@Test
	void theTasteSummaryShowsWhatWasLearnedAndMutingRemovesItEverywhere() throws Exception {
		for (int i = 1; i <= 6; i++) react("u", 1000 + i, "{\"rating\":\"love\"}");
		mvc.perform(get("/api/me/taste").with(as("u"))).andExpect(status().isOk()).andExpect(jsonPath("$.unlocked").value(true)).andExpect(jsonPath("$.positiveSignals").value(6))
				.andExpect(jsonPath("$.genres[0].name").value("Comedy")).andExpect(jsonPath("$.genres[0].affinity").value(org.hamcrest.Matchers.greaterThan(0.6)))
				.andExpect(jsonPath("$.languages[0].name").value("hi"));

		mvc.perform(put("/api/me/taste/muted").param("key", "genres:Comedy").with(as("u"))).andExpect(status().isNoContent());
		mvc.perform(get("/api/me/taste").with(as("u"))).andExpect(jsonPath("$.muted", hasItem("genres:Comedy"))).andExpect(jsonPath("$.genres[?(@.name=='Comedy')]").isEmpty());
		assertThat(JSON.readTree(fetch("/api/me/feed", "u")).path("sections").get(0).path("reason").asString()).doesNotContainIgnoringCase("comedy");

		mvc.perform(delete("/api/me/taste/muted").param("key", "genres:Comedy").with(as("u"))).andExpect(status().isNoContent());
		mvc.perform(get("/api/me/taste").with(as("u"))).andExpect(jsonPath("$.genres[0].name").value("Comedy"));
		mvc.perform(put("/api/me/taste/muted").param("key", "nonsense").with(as("u"))).andExpect(status().isBadRequest());
	}

	@Test
	void everyReactionUpdatesTheStoredProfile() throws Exception {
		react("u", 1001, "{\"rating\":\"love\"}");
		react("u", 1002, "{\"saved\":true}");
		assertThat(db.sql("select n_events from user_taste").query(Integer.class).single()).isEqualTo(2);
		assertThat(db.sql("select profile::text from user_taste").query(String.class).single()).contains("genres:Comedy");
		assertThat(db.sql("select taste_vector is not null from user_taste").query(Boolean.class).single()).isTrue();
	}

	@Test
	void aPersonWhoPrefersEnglishOnlySeesEnglishFilms() throws Exception {
		mvc.perform(patch("/api/me").with(as("u")).contentType(APPLICATION_JSON).content("{\"languages\":[\"en\"]}")).andExpect(status().isOk());
		for (int i = 1; i <= 6; i++) react("u", 2000 + i, "{\"rating\":\"love\"}");
		assertThat(allIds(fetch("/api/me/feed", "u"))).isNotEmpty().allMatch(id -> id.startsWith("2"));
	}

	@Test
	void theFeedNeedsASignInButTheEditorialOneDoesNot() throws Exception {
		mvc.perform(get("/api/me/feed")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/feed")).andExpect(status().isOk()).andExpect(jsonPath("$.personalised").value(false)).andExpect(jsonPath("$.sections[0].reason", containsString("watching")));
	}
}
