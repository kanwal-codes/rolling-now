package com.rollingnow.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ChatServiceTests {

	@Autowired
	ChatService chat;
	@Autowired
	MockMvc mvc;
	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	EnrichmentStore store;
	@MockitoBean
	IntentParser intent;
	@MockitoBean
	EmbeddingClient embeddings;
	@MockitoBean
	LlmJson claude;

	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user, chat_log cascade").update();
		put(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55, 1200, 7.4, new float[] { 1, 0, 0 }, tags(1, "relaxing", "heartwarming"));
		put(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9, new float[] { 0, 1, 0 }, tags(4, "melancholic", "thought-provoking"));
		put(1003, "Midnight Crawl", "en", "2023-02-02", 101, "53:Thriller,27:Horror", 80, 900, 7.1, new float[] { -1, 0, 0 }, tags(4, "tense", "dark"));
		put(1004, "Old Classic", "en", "1962-05-05", 88, "18:Drama", 5, 1500, 8.0, new float[] { 0, -1, 0 }, null);
		put(1005, "Laugh Track", "en", "2021-01-01", 110, "35:Comedy,10749:Romance", 40, 700, 6.9, new float[] { 0.8f, 0.2f, 0 }, tags(2, "funny", "romantic"));
		put(1006, "Dil Ki Baat", "hi", "2019-01-01", 125, "10749:Romance,35:Comedy", 35, 600, 7.0, new float[] { 0.7f, 0.1f, 0.2f }, tags(2, "romantic", "funny"));
		when(embeddings.enabled()).thenReturn(true);
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(1, 0, 0)));
		when(intent.enabled()).thenReturn(true);
		when(claude.enabled()).thenReturn(false);
	}

	private void put(int id, String title, String lang, String date, int runtime, String genres, double pop, int votes, double avg, float[] vector, TagResult tags) {
		writer.upsert(MovieMapper.map(Fixtures.parse(Fixtures.movie(id, title, lang, date, runtime, genres, pop, votes, avg, null, "{\"results\":{}}")), Set.of("CA")));
		float[] v = new float[EmbeddingClient.DIMENSIONS];
		System.arraycopy(vector, 0, v, 0, vector.length);
		store.saveEmbedding(id, v, "h" + id);
		if (tags != null) {
			store.saveTags(id, tags, "test");
		}
	}

	private static TagResult tags(int intensity, String... moods) {
		return new TagResult(List.of(moods), 2, intensity, "moderate", 1, List.of(), 1, "unknown", List.of("friends"), "A summary of the feel.", 0.8);
	}

	private static float[] vec(float... head) {
		float[] v = new float[EmbeddingClient.DIMENSIONS];
		System.arraycopy(head, 0, v, 0, head.length);
		return v;
	}

	private static Criteria criteria(java.util.function.UnaryOperator<CriteriaBuilder> f) {
		return f.apply(new CriteriaBuilder()).build();
	}

	/** Test helper: Criteria is an immutable record, so build it field by field. */
	static class CriteriaBuilder {
		String intent = "search";
		List<String> languages = List.of(), include = List.of(), exclude = List.of(), people = List.of(), moods = List.of();
		Integer rmin, rmax, ymin, ymax, intensityMax;
		String cert, vibe, similar, novelty = "low", clarification;

		CriteriaBuilder languages(String... l) { languages = List.of(l); return this; }
		CriteriaBuilder include(String... g) { include = List.of(g); return this; }
		CriteriaBuilder exclude(String... g) { exclude = List.of(g); return this; }
		CriteriaBuilder people(String... p) { people = List.of(p); return this; }
		CriteriaBuilder moods(String... m) { moods = List.of(m); return this; }
		CriteriaBuilder runtimeMax(int m) { rmax = m; return this; }
		CriteriaBuilder runtimeMin(int m) { rmin = m; return this; }
		CriteriaBuilder yearMin(int y) { ymin = y; return this; }
		CriteriaBuilder cert(String c) { cert = c; return this; }
		CriteriaBuilder vibe(String v) { vibe = v; return this; }
		CriteriaBuilder similar(String s) { similar = s; return this; }
		CriteriaBuilder intent(String i) { intent = i; return this; }
		CriteriaBuilder intensityMax(int i) { intensityMax = i; return this; }

		Criteria build() {
			return new Criteria(intent, languages, include, exclude, rmin, rmax, ymin, ymax, cert, people, moods, null, intensityMax, null, List.of(), null, null, null, vibe, null,
					similar, novelty, clarification);
		}
	}

	private List<String> ids(ChatService.Response r) {
		return r.results().stream().map(x -> x.film().id()).toList();
	}

	private ChatService.Response ask(Criteria c) {
		when(intent.parse(anyString(), any())).thenReturn(c);
		return chat.handle(new ChatService.Request("a message", null, null));
	}

	@Test
	void hardFiltersAreStrict() {
		assertThat(ids(ask(criteria(b -> b.languages("hi"))))).containsExactlyInAnyOrder("1002", "1006");
		assertThat(ids(ask(criteria(b -> b.runtimeMax(100))))).containsExactlyInAnyOrder("1001", "1004");
		assertThat(ids(ask(criteria(b -> b.yearMin(2024))))).containsExactlyInAnyOrder("1001", "1002");
		assertThat(ids(ask(criteria(b -> b.include("Comedy", "Romance"))))).containsExactlyInAnyOrder("1001", "1005", "1006");
		assertThat(ids(ask(criteria(b -> b.exclude("Drama", "Horror"))))).containsExactlyInAnyOrder("1001", "1005", "1006");
	}

	@Test
	void aRatingLimitExcludesFilmsWithNoKnownRatingAndStricterOnes() {
		db.sql("update movie set certifications = '{\"CA\":\"R\"}' where id = 1003").update();
		db.sql("update movie set certifications = '{}' where id = 1004").update();
		// 1001, 1002, 1005, 1006 are PG; 1003 is R; 1004 has no rating
		assertThat(ids(ask(criteria(b -> b.cert("PG-13"))))).containsExactlyInAnyOrder("1001", "1002", "1005", "1006");
	}

	@Test
	void aFeelingMatchesByEmbeddingSoTheClosestFilmComesFirst() {
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(-1, 0, 0)));
		assertThat(ids(ask(criteria(b -> b.vibe("something eerie")))).get(0)).isEqualTo("1003");
	}

	@Test
	void moodTagsDecideTheOrderOfSimilarlyDistantFilms() {
		// Query is equally near 1001 and 1003 by the vector axis, so the requested mood has to break the tie.
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(0.01f, 0, 0)));
		var r = ask(criteria(b -> b.vibe("light and sweet").moods("relaxing", "heartwarming").intensityMax(2)));
		assertThat(ids(r).get(0)).isEqualTo("1001");
		assertThat(r.results().get(0).reasons()).contains("mood: relaxing", "mood: heartwarming");
	}

	@Test
	void anEmptyRequestAsksOneQuestionAndShowsWhatIsPopular() {
		var r = ask(criteria(b -> b.intent("clarify")));
		assertThat(r.clarification()).isNotBlank();
		assertThat(r.results()).isNotEmpty();
	}

	@Test
	void aClarifyFromTheModelOnARealSentenceIsSearchedByThatSentence() {
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(-1, 0, 0)));
		when(intent.parse(anyString(), any())).thenReturn(criteria(b -> b.intent("clarify")));
		var r = chat.handle(new ChatService.Request("something to creep me out", null, null));
		assertThat(r.clarification()).isNull();
		assertThat(ids(r).get(0)).isEqualTo("1003"); // nearest to the (stubbed) vector for that sentence
		// but a bare greeting still gets the question
		var hi = chat.handle(new ChatService.Request("hi", null, null));
		assertThat(hi.clarification()).isNotBlank();
	}

	@Test
	void shortFilmsAreLeftOutUnlessTheyAreAskedFor() {
		put(1007, "Tiny Short", "en", "2020-01-01", 12, "16:Animation", 90, 900, 8.0, new float[] { 0, 0, 1 }, null);
		assertThat(ids(ask(criteria(b -> b.include("Animation"))))).doesNotContain("1007");
		assertThat(ids(ask(criteria(b -> b.include("Animation").runtimeMax(20))))).contains("1007");
	}

	@Test
	void similarToAFilmUsesItsEmbeddingAndNeverReturnsItself() {
		var r = ask(criteria(b -> b.intent("similar_to").similar("Rainy Sunday")));
		assertThat(ids(r)).doesNotContain("1001");
		assertThat(ids(r).get(0)).isIn("1005", "1006"); // a film near 1001's vector leads; the diversity step then spaces out the near-duplicates
	}

	@Test
	void anUnknownTitleIsReportedNotInvented() {
		var r = ask(criteria(b -> b.intent("similar_to").similar("Qwxzy Nonexistent").vibe("warm")));
		assertThat(r.notes()).anyMatch(n -> n.contains("could not find a film called"));
	}

	@Test
	void peopleAreResolvedAgainstTheCatalogueAndUnknownNamesAreReported() {
		var r = ask(criteria(b -> b.people("Director 1002")));
		assertThat(ids(r)).containsExactly("1002");
		var unknown = ask(criteria(b -> b.people("Nobody Atall").languages("hi")));
		assertThat(unknown.notes()).anyMatch(n -> n.contains("Nobody Atall"));
		assertThat(ids(unknown)).containsExactlyInAnyOrder("1002", "1006"); // the unknown name is dropped, the rest of the request still applies
	}

	@Test
	void excludedIdsNeverComeBack() {
		when(intent.parse(anyString(), any())).thenReturn(criteria(b -> b.languages("en")));
		var r = chat.handle(new ChatService.Request("more", null, List.of(1001, 1003)));
		assertThat(ids(r)).doesNotContain("1001", "1003");
	}

	@Test
	void ifTheModelFailsTheMessageIsSearchedByFeelingAndTheUserIsTold() {
		when(intent.parse(anyString(), any())).thenThrow(new LlmJson.LlmFailure("boom"));
		when(embeddings.embed(anyList())).thenReturn(List.of(vec(-1, 0, 0)));
		var r = chat.handle(new ChatService.Request("creepy night in", null, null));
		assertThat(ids(r).get(0)).isEqualTo("1003");
		assertThat(r.notes()).anyMatch(n -> n.contains("searched by the feeling"));
	}

	@Test
	void surpriseMeReturnsFilmsWithoutAnyFilters() {
		var r = ask(criteria(b -> b.intent("surprise")));
		assertThat(r.results()).isNotEmpty();
	}

	@Test
	void theReplyDescribesTheSearchFromTheCriteriaNotFromTheModel() {
		var r = ask(criteria(b -> b.languages("hi").runtimeMax(180).moods("romantic")));
		assertThat(r.reply()).contains("Hindi").contains("romantic mood").contains("under 3 hours");
	}

	@Test
	void explanationsAreTemplatedFactsWhenTheModelIsUnavailableAndEveryResultHasOne() {
		var r = ask(criteria(b -> b.languages("hi").runtimeMax(130)));
		assertThat(r.results()).allSatisfy(x -> assertThat(x.explanation()).isNotBlank());
	}

	@Test
	void theChatEndpointValidatesLogsAndLimits() throws Exception {
		when(intent.parse(anyString(), any())).thenReturn(criteria(b -> b.languages("en")));
		var json = JsonMapper.builder().build();
		mvc.perform(post("/api/chat").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"  \"}")).andExpect(status().isBadRequest());
		mvc.perform(post("/api/chat").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(java.util.Map.of("message", "x".repeat(401))))).andExpect(status().isBadRequest());
		mvc.perform(post("/api/chat").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"english films\"}")).andExpect(status().isOk())
				.andExpect(jsonPath("$.results.length()").value(org.hamcrest.Matchers.greaterThan(0))).andExpect(jsonPath("$.criteria.languages[0]").value("en"));
		assertThat(db.sql("select count(*) from chat_log where message = 'english films'").query(Integer.class).single()).isEqualTo(1);
		when(intent.enabled()).thenReturn(false);
		mvc.perform(post("/api/chat").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"hi\"}")).andExpect(status().isServiceUnavailable());
	}

	@Test
	void removingAChipReRunsTheEditedCriteriaWithoutTheModelParsingAnything() throws Exception {
		var body = "{\"criteria\":{\"intentType\":\"search\",\"languages\":[\"hi\"],\"genresInclude\":[],\"genresExclude\":[],\"people\":[],\"moods\":[],\"humor\":[],\"novelty\":\"low\"},\"excludeIds\":[1006]}";
		mvc.perform(post("/api/chat/search").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk())
				.andExpect(jsonPath("$.results.length()").value(1)).andExpect(jsonPath("$.results[0].film.id").value("1002"));
		mvc.perform(post("/api/chat/search").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"x\"}")).andExpect(status().isBadRequest());
		org.mockito.Mockito.verify(intent, org.mockito.Mockito.never()).parse(anyString(), any());
	}

	@Test
	void clientCriteriaAreSanitisedBeforeUse() {
		var evil = new Criteria("search", List.of("hi", "xx"), List.of("Comedy", "DROP TABLE"), List.of(), 9999, null, null, null, "NC-99", List.of(), List.of("funny", "nonsense"), 9, null, null,
				List.of(), null, "cliffhanger", null, null, null, null, "extreme", null);
		var clean = CriteriaValidator.sanitize(evil);
		assertThat(clean.languages()).containsExactly("hi");
		assertThat(clean.genresInclude()).containsExactly("Comedy");
		assertThat(clean.runtimeMin()).isNull();
		assertThat(clean.certificationMax()).isNull();
		assertThat(clean.moods()).containsExactly("funny");
		assertThat(clean.energyMax()).isNull();
		assertThat(clean.ending()).isNull();
		assertThat(clean.novelty()).isEqualTo("low");
	}

	@Test
	void theLimiterStopsOneClientAndThenEveryone() {
		var limits = new ChatLimits(2, 3);
		limits.check("a");
		limits.check("a");
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> limits.check("a")).hasMessageContaining("429");
		limits.check("b"); // third request overall
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> limits.check("c")).hasMessageContaining("429"); // global cap
	}
}
