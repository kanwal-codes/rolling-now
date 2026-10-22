package com.rollingnow.ingest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class TmdbClientTests {

	private final RestClient.Builder builder = RestClient.builder();
	private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
	private final TmdbClient client = new TmdbClient(new TmdbProperties("secret-token", "https://tmdb.test/3", 0), builder);

	@Test
	void sendsTheBearerTokenAndParsesAFilmWithEverythingAppended() {
		var json = Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, null,
				Fixtures.watch("CA", "flatrate", 8, "Netflix"));
		server.expect(requestTo(containsString("/movie/1001"))).andExpect(requestTo(containsString("append_to_response=credits,keywords,release_dates,watch/providers,images")))
				.andExpect(header("Authorization", "Bearer secret-token")).andRespond(withSuccess(json, MediaType.APPLICATION_JSON));

		var movie = client.movie(1001).orElseThrow();

		assertThat(movie.title()).isEqualTo("Rainy Sunday");
		assertThat(movie.credits().cast()).hasSize(2);
		assertThat(movie.watchProviders().results().get("CA").flatrate().get(0).name()).isEqualTo("Netflix");
		server.verify();
	}

	@Test
	void retriesOnRateLimitAndServerErrors() {
		server.expect(requestTo(containsString("/movie/upcoming"))).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).header("Retry-After", "0"));
		server.expect(requestTo(containsString("/movie/upcoming"))).andRespond(withServerError());
		server.expect(requestTo(containsString("/movie/upcoming"))).andRespond(withSuccess(Fixtures.page(1, 7), MediaType.APPLICATION_JSON));

		var page = client.upcoming("CA", 1);

		assertThat(page.results()).extracting(Tmdb.Summary::id).containsExactly(7);
		server.verify();
	}

	@Test
	void aMissingFilmIsEmptyNotAnError() {
		server.expect(requestTo(containsString("/movie/404"))).andRespond(withStatus(HttpStatus.NOT_FOUND));
		assertThat(client.movie(404)).isEmpty();
	}

	@Test
	void mapperKeepsTopCastDirectorsLogoCertificationsAndConfiguredRegionsOnly() {
		var movie = Fixtures.parse(Fixtures.movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4,
				Fixtures.today(10), Fixtures.watch("CA", "flatrate", 8, "Netflix")));

		var b = MovieMapper.map(movie, Set.of("CA", "US"));

		assertThat(b.movie().genres()).containsExactly("Comedy", "Romance");
		assertThat(b.movie().keywords()).containsExactly("rain", "sunday");
		assertThat(b.movie().logoPath()).isEqualTo("/logo-en1001.png"); // the English logo, not the higher-voted French one
		assertThat(b.movie().certifications()).containsEntry("CA", "PG").containsEntry("US", "PG-13").doesNotContainKey("FR");
		assertThat(b.credits()).extracting(c -> c.role()).containsExactly("director", "cast", "cast"); // the editor is not a credit
		assertThat(b.releases()).extracting(r -> r.region()).doesNotContain("FR");
		assertThat(b.releases()).anyMatch(r -> r.region().equals("CA") && r.type() == 3);
		assertThat(b.offers()).singleElement().satisfies(o -> assertThat(o.kind()).isEqualTo("flatrate"));
	}
}
