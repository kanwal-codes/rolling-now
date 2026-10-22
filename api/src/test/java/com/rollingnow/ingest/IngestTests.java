package com.rollingnow.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.ExpectedCount.manyTimes;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.rollingnow.TestcontainersConfiguration;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class IngestTests {

	@Autowired
	JdbcClient db;
	@Autowired
	CatalogueWriter writer;
	@Autowired
	IngestProperties ingest;

	RestClient.Builder builder = RestClient.builder();
	MockRestServiceServer server = MockRestServiceServer.bindTo(builder).ignoreExpectOrder(true).build();

	@BeforeEach
	void clean() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
	}

	private CatalogueSync sync() {
		return new CatalogueSync(new TmdbClient(new TmdbProperties("t", "https://tmdb.test/3", 0), builder), writer, ingest);
	}

	@Test
	void syncCatalogueStoresFilmsPeopleOffersAndReleases_andSkipsFreshOnes() {
		int year = LocalDate.now().getYear();
		server.expect(manyTimes(), requestTo(containsString("with_original_language=en"))).andRespond(withSuccess(Fixtures.page(1, 1001), MediaType.APPLICATION_JSON));
		server.expect(manyTimes(), requestTo(containsString("with_original_language=hi"))).andRespond(withSuccess(Fixtures.page(1, 1002), MediaType.APPLICATION_JSON));
		server.expect(requestTo(containsString("/movie/1001"))).andRespond(withSuccess(Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96,
				"35:Comedy,10749:Romance", 55.5, 1200, 7.4, Fixtures.today(10), Fixtures.watch("CA", "flatrate", 8, "Netflix")), MediaType.APPLICATION_JSON));
		server.expect(requestTo(containsString("/movie/1002"))).andRespond(withSuccess(Fixtures.movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140,
				"18:Drama", 30.0, 800, 7.9, null, Fixtures.watch("IN", "free", 232, "ZEE5")), MediaType.APPLICATION_JSON));

		var options = new CatalogueSync.Options(10, year, 5, 300, 30, false);
		int first = sync().syncCatalogue(options);

		assertThat(first).isEqualTo(2);
		assertThat(db.sql("select count(*) from movie").query(Integer.class).single()).isEqualTo(2);
		assertThat(db.sql("select original_language from movie where id = 1002").query(String.class).single()).isEqualTo("hi");
		assertThat(db.sql("select logo_path from movie where id = 1001").query(String.class).single()).isEqualTo("/logo-en1001.png");
		assertThat(db.sql("select certifications ->> 'CA' from movie where id = 1001").query(String.class).single()).isEqualTo("PG");
		assertThat(db.sql("select count(*) from movie_person where movie_id = 1001").query(Integer.class).single()).isEqualTo(3);
		assertThat(db.sql("select p.name from movie_provider mp join provider p on p.id = mp.provider_id where mp.movie_id = 1001 and mp.region = 'CA'").query(String.class).single()).isEqualTo("Netflix");
		assertThat(db.sql("select count(*) from movie_release where movie_id = 1001 and region = 'CA' and type = 3").query(Integer.class).single()).isEqualTo(1);

		// A second run finds both films fresh and must not fetch their details again (an unexpected request would fail the test).
		assertThat(sync().syncCatalogue(options)).isZero();
	}

	@Test
	void aFailingFilmIsSkippedWithoutStoppingTheRun() {
		int year = LocalDate.now().getYear();
		server.expect(manyTimes(), requestTo(containsString("with_original_language=en"))).andRespond(withSuccess(Fixtures.page(1, 1001, 1003), MediaType.APPLICATION_JSON));
		server.expect(manyTimes(), requestTo(containsString("with_original_language=hi"))).andRespond(withSuccess(Fixtures.page(1), MediaType.APPLICATION_JSON));
		server.expect(requestTo(containsString("/movie/1001"))).andRespond(withSuccess("{\"id\": 1001, \"title\": ", MediaType.APPLICATION_JSON)); // truncated JSON
		server.expect(requestTo(containsString("/movie/1003"))).andRespond(withSuccess(Fixtures.movie(1003, "Okay", "en", "2025-01-01", 90, "35:Comedy", 1, 500, 6.0, null, "{\"results\":{}}"), MediaType.APPLICATION_JSON));

		assertThat(sync().syncCatalogue(new CatalogueSync.Options(10, year, 5, 300, 30, false))).isEqualTo(1);
		assertThat(db.sql("select id from movie").query(Integer.class).list()).containsExactly(1003);
	}

	@Test
	void syncProvidersStoresEachRegionsServicesInDisplayOrder() {
		for (String region : ingest.regions()) {
			server.expect(requestTo(containsString("watch_region=" + region))).andRespond(withSuccess(
					"{\"results\":[{\"provider_id\":9,\"provider_name\":\"Prime Video\",\"logo_path\":\"/9.jpg\",\"display_priority\":2},{\"provider_id\":8,\"provider_name\":\"Netflix\",\"logo_path\":\"/8.jpg\",\"display_priority\":1}]}",
					MediaType.APPLICATION_JSON));
		}
		sync().syncProviders();

		assertThat(db.sql("select count(*) from provider").query(Integer.class).single()).isEqualTo(2);
		assertThat(db.sql("select p.name from provider_region pr join provider p on p.id = pr.provider_id where pr.region = 'CA' order by pr.display_priority").query(String.class).list())
				.containsExactly("Netflix", "Prime Video");
	}
}
