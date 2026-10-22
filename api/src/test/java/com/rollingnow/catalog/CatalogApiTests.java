package com.rollingnow.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.rollingnow.TestcontainersConfiguration;
import com.rollingnow.ingest.CatalogueWriter;
import com.rollingnow.ingest.Fixtures;
import com.rollingnow.ingest.MovieMapper;
import com.rollingnow.ingest.Tmdb;
import com.rollingnow.ingest.TmdbClient;
import com.rollingnow.ingest.TmdbProperties;
import java.util.List;
import java.util.Set;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestClient;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class CatalogApiTests {

	@Autowired
	MockMvc mvc;
	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	Catalog catalog;

	@BeforeEach
	void seed() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
		store(Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, Fixtures.today(10),
				Fixtures.watch("CA", "flatrate", 8, "Netflix")));
		store(Fixtures.movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30.0, 800, 7.9, null, Fixtures.watch("IN", "free", 232, "ZEE5")));
		store(Fixtures.movie(1003, "Midnight Crawl", "en", Fixtures.today(-20), 101, "53:Thriller,27:Horror", 80.0, 900, 6.8, Fixtures.today(-20),
				Fixtures.watch("CA", "ads", 73, "Tubi")));
		store(Fixtures.movie(1004, "Old Classic", "en", "1962-05-05", 88, "18:Drama", 5.0, 1500, 8.0, null, "{\"results\":{}}"));
	}

	private void store(String json) {
		writer.upsert(MovieMapper.map(Fixtures.parse(json), Set.of("CA", "IN", "US", "GB")));
	}

	@Test
	void homeHasPicksTrendingByPopularityAndMoodRows() throws Exception {
		mvc.perform(get("/api/home")).andExpect(status().isOk()).andExpect(jsonPath("$.source").value("tmdb"))
				.andExpect(jsonPath("$.picks[*].id", contains("1003", "1001", "1002", "1004")))
				.andExpect(jsonPath("$.trending[0].id").value("1003"))
				.andExpect(jsonPath("$.trending[0].poster").value("https://image.tmdb.org/t/p/w500/poster1003.jpg"))
				.andExpect(jsonPath("$.trending[0].date").doesNotExist())
				.andExpect(jsonPath("$.moods.cozy[*].id", hasItem("1001"))).andExpect(jsonPath("$.moods.eerie[*].id", contains("1003")));
	}

	@Test
	void filmDetailCarriesCreditsAvailabilityMoodsAndSimilar() throws Exception {
		mvc.perform(get("/api/movies/1001")).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Rainy Sunday"))
				.andExpect(jsonPath("$.year").value(2025)).andExpect(jsonPath("$.runtime").value(96))
				.andExpect(jsonPath("$.logo").value("https://image.tmdb.org/t/p/w500/logo-en1001.png"))
				.andExpect(jsonPath("$.directors[0].name").value("Director 1001")).andExpect(jsonPath("$.directors[0].id").value("10010"))
				.andExpect(jsonPath("$.cast[0].name").value("Actor One 1001")).andExpect(jsonPath("$.cast[0].photo").value("https://image.tmdb.org/t/p/w185/a1001.jpg"))
				.andExpect(jsonPath("$.cast[1].photo").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.certification").value("PG")).andExpect(jsonPath("$.language").value("English"))
				.andExpect(jsonPath("$.countries[0]").value("United States of America")).andExpect(jsonPath("$.score").value(7.4))
				.andExpect(jsonPath("$.moods", containsInAnyOrder("cozy", "lively", "romantic")))
				.andExpect(jsonPath("$.availability.CA.flatrate[0].name").value("Netflix"))
				.andExpect(jsonPath("$.availability.CA.rent", empty()))
				.andExpect(jsonPath("$.similar[*].id", not(hasItem("1001"))));
		mvc.perform(get("/api/movies/9")).andExpect(status().isNotFound());
	}

	@Test
	void searchByTitleTypoPersonMoodRuntimeDecadeAndSort() throws Exception {
		mvc.perform(get("/api/movies/search").param("q", "rainy")).andExpect(jsonPath("$[*].id", contains("1001")));
		mvc.perform(get("/api/movies/search").param("q", "rainey sundy")).andExpect(jsonPath("$[*].id", contains("1001")));
		mvc.perform(get("/api/movies/search").param("q", "director 1002")).andExpect(jsonPath("$[*].id", contains("1002")));
		mvc.perform(get("/api/movies/search").param("q", "100%")).andExpect(jsonPath("$", empty())); // % is a literal, not a wildcard
		mvc.perform(get("/api/movies/search").param("mood", "eerie")).andExpect(jsonPath("$[*].id", contains("1003")));
		mvc.perform(get("/api/movies/search").param("runtimeMax", "100")).andExpect(jsonPath("$[*].id", not(hasItem("1002"))));
		mvc.perform(get("/api/movies/search").param("decade", "1960")).andExpect(jsonPath("$[*].id", contains("1004")));
		mvc.perform(get("/api/movies/search").param("sort", "newest")).andExpect(jsonPath("$[0].id").value("1003"));
		mvc.perform(get("/api/movies/search").param("sort", "rating")).andExpect(jsonPath("$[0].id").value("1004"));
		mvc.perform(get("/api/movies/search")).andExpect(jsonPath("$[0].id").value("1003")); // most popular first
	}

	@Test
	void searchOnMyServicesUsesTheRegion() throws Exception {
		mvc.perform(get("/api/movies/search").param("providers", "232").param("region", "IN")).andExpect(jsonPath("$[*].id", contains("1002")));
		mvc.perform(get("/api/movies/search").param("providers", "232").param("region", "CA")).andExpect(jsonPath("$", empty()));
		mvc.perform(get("/api/movies/search").param("providers", "8|73").param("region", "CA")).andExpect(jsonPath("$[*].id", containsInAnyOrder("1001", "1003")));
		mvc.perform(get("/api/movies/search").param("providers", "abc")).andExpect(status().isBadRequest());
	}

	@Test
	void newSplitsNowPlayingUpcomingAndLandedOnMyServices() throws Exception {
		mvc.perform(get("/api/new").param("region", "CA")).andExpect(status().isOk())
				.andExpect(jsonPath("$.nowPlaying[*].id", contains("1003"))).andExpect(jsonPath("$.nowPlaying[0].date").value(Fixtures.today(-20)))
				.andExpect(jsonPath("$.upcoming[*].id", contains("1001"))).andExpect(jsonPath("$.upcoming[0].date").value(Fixtures.today(10)))
				.andExpect(jsonPath("$.landed", empty()));
		mvc.perform(get("/api/new").param("region", "CA").param("providers", "73")).andExpect(jsonPath("$.landed[*].id", contains("1003")));
	}

	@Test
	void personShowsTheirFilmsWithTheirRole() throws Exception {
		mvc.perform(get("/api/people/10010")).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Director 1001"))
				.andExpect(jsonPath("$.known").value("Directing")).andExpect(jsonPath("$.films", hasSize(1)))
				.andExpect(jsonPath("$.films[0].id").value("1001")).andExpect(jsonPath("$.films[0].job").value("Director"));
		mvc.perform(get("/api/people/10011")).andExpect(jsonPath("$.known").value("Acting")).andExpect(jsonPath("$.films[0].job").value("Lead"));
		mvc.perform(get("/api/people/5")).andExpect(status().isNotFound());
	}

	@Test
	void aDirectorFiledUnderWritingByTmdbIsStillShownAsDirecting() throws Exception {
		db.sql("update person set known_for = 'Writing' where id = 10010").update();
		mvc.perform(get("/api/people/10010")).andExpect(jsonPath("$.known").value("Directing"));
	}

	@Test
	void similarPrefersTheSameLanguageThenSharedGenres() throws Exception {
		store(Fixtures.movie(1005, "English Comedy", "en", "2023-01-01", 90, "35:Comedy", 1.0, 500, 6.5, null, "{\"results\":{}}"));
		store(Fixtures.movie(1006, "Hindi Comedy", "hi", "2023-01-01", 90, "35:Comedy,10749:Romance", 99.0, 500, 6.5, null, "{\"results\":{}}"));
		mvc.perform(get("/api/movies/1001")).andExpect(jsonPath("$.similar[0].id").value("1005")).andExpect(jsonPath("$.similar[1].id").value("1006"));
	}

	@Test
	void aBiographyIsFetchedOnFirstViewAndKept() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var withToken = new Catalog(db, new TmdbClient(new TmdbProperties("t", "https://tmdb.test/3", 0), builder));
		server.expect(requestTo(Matchers.containsString("/person/10010"))).andRespond(withSuccess(
				"{\"id\":10010,\"name\":\"Director 1001\",\"biography\":\"Born in a rainy town.\",\"birthday\":\"1970-02-03\",\"place_of_birth\":\"Leeds\",\"profile_path\":\"/d.jpg\",\"known_for_department\":\"Directing\"}",
				MediaType.APPLICATION_JSON));

		var first = withToken.person(10010).orElseThrow();
		var second = withToken.person(10010).orElseThrow(); // no second request: the mock would fail it

		assertThat(first.bio()).isEqualTo("Born in a rainy town.");
		assertThat(first.born()).isEqualTo("1970-02-03");
		assertThat(first.place()).isEqualTo("Leeds");
		assertThat(first.photo()).isEqualTo("https://image.tmdb.org/t/p/w500/d.jpg");
		assertThat(second.bio()).isEqualTo(first.bio());
		server.verify();
	}

	@Test
	void providersAreListedInDisplayOrder() throws Exception {
		writer.upsertRegionProviders("CA", List.of(new Tmdb.Provider(9, "Prime Video", "/9.jpg", 2), new Tmdb.Provider(8, "Netflix", "/8.jpg", 1)));
		mvc.perform(get("/api/providers").param("region", "CA")).andExpect(jsonPath("$[*].name", contains("Netflix", "Prime Video")))
				.andExpect(jsonPath("$[0].logo").value("https://image.tmdb.org/t/p/w92/8.jpg"));
		mvc.perform(get("/api/providers").param("region", "IN")).andExpect(jsonPath("$", empty()));
	}
}
