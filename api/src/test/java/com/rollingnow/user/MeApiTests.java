package com.rollingnow.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.rollingnow.TestcontainersConfiguration;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class MeApiTests {

	@Autowired
	MockMvc mvc;
	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	EnrichmentStore store;

	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
		film(1001, "Rainy Sunday", "35:Comedy,10749:Romance");
		film(1002, "Sunheri Raat", "18:Drama");
		store.saveTags(1001, new TagResult(List.of("relaxing", "heartwarming"), 2, 1, "moderate", 1, List.of(), 0, "unknown", List.of(), "Gentle.", 0.8), "t");
	}

	private void film(int id, String title, String genres) {
		writer.upsert(MovieMapper.map(Fixtures.parse(Fixtures.movie(id, title, "en", "2024-01-01", 100, genres, 10, 800, 7.5, null, "{\"results\":{}}")), Set.of("CA")));
	}

	private static RequestPostProcessor as(String subject) {
		return jwt().jwt(j -> j.subject(subject));
	}

	private static final MediaType JSON = MediaType.APPLICATION_JSON;

	@Test
	void everythingUnderMeNeedsASignIn_andPublicEndpointsStayOpen() throws Exception {
		mvc.perform(get("/api/me")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/me/library")).andExpect(status().isUnauthorized());
		mvc.perform(put("/api/me/titles/movie/1001").contentType(JSON).content("{\"saved\":true}")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/movies/1001")).andExpect(status().isOk());
		mvc.perform(get("/actuator/health")).andExpect(status().isOk());
	}

	@Test
	void aTokenWithNoConfiguredIssuerIsRejectedBecauseAccountsAreNotConfigured() throws Exception {
		mvc.perform(get("/api/me").header("Authorization", "Bearer not-a-real-token")).andExpect(status().isUnauthorized());
	}

	@Test
	void theFirstRequestCreatesTheUserAndProfileEditsPersist() throws Exception {
		mvc.perform(get("/api/me").with(as("user_1"))).andExpect(status().isOk()).andExpect(jsonPath("$.region").value("CA")).andExpect(jsonPath("$.onboarded").value(false))
				.andExpect(jsonPath("$.displayName").value(nullValue())).andExpect(jsonPath("$.services", hasSize(0)));
		mvc.perform(patch("/api/me").with(as("user_1")).contentType(JSON)
				.content("{\"displayName\":\"  Kanwal \",\"region\":\"IN\",\"languages\":[\"hi\",\"en\"],\"onboarded\":true,\"services\":[8,9],\"settings\":{\"reduceMotion\":true}}"))
				.andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Kanwal")).andExpect(jsonPath("$.region").value("IN"))
				.andExpect(jsonPath("$.languages", contains("hi", "en"))).andExpect(jsonPath("$.services", contains(8, 9))).andExpect(jsonPath("$.settings.reduceMotion").value(true));
		assertThat(db.sql("select count(*) from app_user").query(Integer.class).single()).isEqualTo(1);
		// changing country alone clears the services, which differ per country
		mvc.perform(patch("/api/me").with(as("user_1")).contentType(JSON).content("{\"region\":\"US\"}")).andExpect(jsonPath("$.services", hasSize(0)));
	}

	@Test
	void profileInputIsValidated() throws Exception {
		for (String bad : List.of("{\"region\":\"ZZ\"}", "{\"languages\":[\"fr\"]}", "{\"displayName\":\"" + "x".repeat(31) + "\"}", "{\"onboarded\":\"yes\"}", "{\"role\":\"admin\"}", "{\"services\":\"8\"}")) {
			mvc.perform(patch("/api/me").with(as("user_1")).contentType(JSON).content(bad)).andExpect(status().isBadRequest());
		}
	}

	@Test
	void savingWatchingAndRatingAFilmShowsUpInTheLibraryAndIsRecordedAsEvents() throws Exception {
		mvc.perform(put("/api/me/titles/movie/1001").with(as("user_1")).contentType(JSON).content("{\"saved\":true}")).andExpect(status().isOk()).andExpect(jsonPath("$.saved").value(true));
		mvc.perform(put("/api/me/titles/movie/1001?source=chat").with(as("user_1")).contentType(JSON).content("{\"verdict\":3}")).andExpect(jsonPath("$.watched").value(true))
				.andExpect(jsonPath("$.rating").value("love"));
		mvc.perform(get("/api/me/library").with(as("user_1"))).andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].film.title").value("Rainy Sunday"))
				.andExpect(jsonPath("$.items[0].saved").value(true)).andExpect(jsonPath("$.items[0].verdict").value(3)).andExpect(jsonPath("$.items[0].moods", contains("cozy")))
				.andExpect(jsonPath("$.items[0].directors", contains("Director 1001")));
		var types = db.sql("select type from interaction order by id").query(String.class).list();
		assertThat(types).containsExactly("save", "watched", "love", "verdict");
		assertThat(db.sql("select source from interaction where type = 'verdict'").query(String.class).single()).isEqualTo("chat");

		// clearing everything removes the row entirely
		mvc.perform(put("/api/me/titles/movie/1001").with(as("user_1")).contentType(JSON).content("{\"saved\":false,\"watched\":false,\"rating\":null}")).andExpect(status().isOk());
		mvc.perform(get("/api/me/library").with(as("user_1"))).andExpect(jsonPath("$.items", hasSize(0)));
	}

	@Test
	void titleUpdatesRejectBadInputUnknownFilmsAndSeriesForNow() throws Exception {
		mvc.perform(put("/api/me/titles/movie/1001").with(as("user_1")).contentType(JSON).content("{\"verdict\":9}")).andExpect(status().isBadRequest());
		mvc.perform(put("/api/me/titles/movie/999").with(as("user_1")).contentType(JSON).content("{\"saved\":true}")).andExpect(status().isNotFound());
		mvc.perform(put("/api/me/titles/tv/1001").with(as("user_1")).contentType(JSON).content("{\"saved\":true}")).andExpect(status().isBadRequest());
	}

	@Test
	void peopleCannotSeeOrChangeEachOthersData() throws Exception {
		mvc.perform(put("/api/me/titles/movie/1001").with(as("user_1")).contentType(JSON).content("{\"saved\":true}")).andExpect(status().isOk());
		mvc.perform(post("/api/me/lists").with(as("user_1")).contentType(JSON).content("{\"name\":\"Mine\"}")).andExpect(status().isOk());
		String listId = db.sql("select id::text from user_list").query(String.class).single();

		mvc.perform(get("/api/me/library").with(as("user_2"))).andExpect(jsonPath("$.items", hasSize(0))).andExpect(jsonPath("$.lists", hasSize(0)));
		mvc.perform(delete("/api/me/lists/" + listId).with(as("user_2"))).andExpect(status().isNotFound());
		mvc.perform(put("/api/me/lists/" + listId + "/items/1002").with(as("user_2"))).andExpect(status().isNotFound());
		mvc.perform(patch("/api/me/lists/" + listId).with(as("user_2")).contentType(JSON).content("{\"name\":\"Stolen\"}")).andExpect(status().isNotFound());
		assertThat(db.sql("select name from user_list").query(String.class).single()).isEqualTo("Mine");
	}

	@Test
	void listsCanBeCreatedFilledRenamedAndDeleted() throws Exception {
		mvc.perform(post("/api/me/lists").with(as("u")).contentType(JSON).content("{\"name\":\"Rainy Sunday\",\"filmId\":1001}")).andExpect(jsonPath("$.name").value("Rainy Sunday"))
				.andExpect(jsonPath("$.films[0].id").value("1001"));
		String id = db.sql("select id::text from user_list").query(String.class).single();
		mvc.perform(put("/api/me/lists/" + id + "/items/1002").with(as("u"))).andExpect(status().isNoContent());
		mvc.perform(put("/api/me/lists/" + id + "/items/1002").with(as("u"))).andExpect(status().isNoContent()); // adding twice is harmless
		mvc.perform(patch("/api/me/lists/" + id).with(as("u")).contentType(JSON).content("{\"name\":\"With Priya\"}")).andExpect(status().isNoContent());
		mvc.perform(get("/api/me/library").with(as("u"))).andExpect(jsonPath("$.lists[0].name").value("With Priya")).andExpect(jsonPath("$.lists[0].films", hasSize(2)));
		mvc.perform(delete("/api/me/lists/" + id + "/items/1001").with(as("u"))).andExpect(status().isNoContent());
		mvc.perform(post("/api/me/lists").with(as("u")).contentType(JSON).content("{\"name\":\"  \"}")).andExpect(status().isBadRequest());
		mvc.perform(delete("/api/me/lists/" + id).with(as("u"))).andExpect(status().isNoContent());
		mvc.perform(get("/api/me/library").with(as("u"))).andExpect(jsonPath("$.lists", hasSize(0)));
	}

	@Test
	void importingWhatTheBrowserHadMergesWithoutOverwritingAndIsSafeToRepeat() throws Exception {
		mvc.perform(put("/api/me/titles/movie/1002").with(as("u")).contentType(JSON).content("{\"verdict\":1}")).andExpect(status().isOk()); // already on the server
		String body = """
				{"library":{"1001":{"saved":true,"remind":true},"1002":{"saved":true,"verdict":3},"his-girl-friday":{"saved":true},"555":{"saved":true},"1001x":{"saved":true}},
				 "lists":[{"name":"Rainy Sunday","filmIds":["1001","1002","nope"]},{"name":"","filmIds":[]}],
				 "settings":{"displayName":"Kanwal","region":"IN","services":[8],"onboarded":true}}""";
		mvc.perform(post("/api/me/import").with(as("u")).contentType(JSON).content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.titles").value(1))
				.andExpect(jsonPath("$.lists").value(1)).andExpect(jsonPath("$.profileApplied").value(true));
		// the server's own verdict for 1002 survived; unknown and sample ids were skipped
		assertThat(db.sql("select verdict from user_title where tmdb_id = 1002").query(Integer.class).single()).isEqualTo(1);
		assertThat(db.sql("select count(*) from user_title").query(Integer.class).single()).isEqualTo(2);
		mvc.perform(get("/api/me").with(as("u"))).andExpect(jsonPath("$.displayName").value("Kanwal")).andExpect(jsonPath("$.services", contains(8)));

		mvc.perform(post("/api/me/import").with(as("u")).contentType(JSON).content(body)).andExpect(jsonPath("$.titles").value(0)).andExpect(jsonPath("$.lists").value(0))
				.andExpect(jsonPath("$.profileApplied").value(false));
		assertThat(db.sql("select count(*) from user_list").query(Integer.class).single()).isEqualTo(1);
		assertThat(db.sql("select count(*) from user_list_item").query(Integer.class).single()).isEqualTo(2);
	}

	@Test
	void exportResetAndDeleteAccountWork() throws Exception {
		mvc.perform(put("/api/me/titles/movie/1001").with(as("u")).contentType(JSON).content("{\"saved\":true}")).andExpect(status().isOk());
		mvc.perform(get("/api/me/export").with(as("u"))).andExpect(status().isOk()).andExpect(jsonPath("$.library.items", hasSize(1))).andExpect(jsonPath("$.events", hasSize(1)));

		mvc.perform(post("/api/me/reset-taste").with(as("u"))).andExpect(status().isNoContent());
		assertThat(db.sql("select count(*) from interaction").query(Integer.class).single()).isZero();
		assertThat(db.sql("select count(*) from user_title").query(Integer.class).single()).isEqualTo(1); // the library stays

		mvc.perform(delete("/api/me").with(as("u"))).andExpect(status().isNoContent());
		assertThat(db.sql("select count(*) from app_user").query(Integer.class).single()).isZero();
		assertThat(db.sql("select count(*) from user_title").query(Integer.class).single()).isZero();
	}
}
