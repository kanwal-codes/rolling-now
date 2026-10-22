package com.rollingnow;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** M0 check: the app boots against real Postgres (pgvector image), Flyway applies V1, and the extensions work. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ApiApplicationTests {

	@Autowired
	JdbcClient db;

	@BeforeEach
	void clean() {
		db.sql("truncate movie, person, provider, app_user cascade").update();
	}

	@Test
	void flywayCreatesTheSchema() {
		List<String> tables = db.sql("select table_name from information_schema.tables where table_schema = 'public'")
				.query(String.class).list();
		assertThat(tables).contains("movie", "person", "movie_person", "movie_tag", "movie_embedding", "provider",
				"movie_provider", "movie_release", "provider_region", "app_user", "interaction", "user_taste", "chat_log");
	}

	@Test
	void trigramSearchFindsAMisspelledTitle() {
		db.sql("insert into movie (id, title, original_language) values (1, 'The Cabinet of Dr. Caligari', 'en')").update();
		List<Integer> hits = db.sql("select id from movie where title % :q").param("q", "cabinet of dr caligary")
				.query(Integer.class).list();
		assertThat(hits).containsExactly(1);
	}

	@Test
	void vectorNearestNeighbourReturnsTheClosestMovie() {
		db.sql("insert into movie (id, title, original_language) values (10, 'A', 'en'), (11, 'B', 'en')").update();
		db.sql("insert into movie_embedding (movie_id, embedding, input_hash) values "
				+ "(10, (select array_agg(case when i = 1 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i), 'a'), "
				+ "(11, (select array_agg(case when i = 2 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i), 'b')")
				.update();
		Integer nearest = db.sql("select movie_id from movie_embedding order by embedding <=> "
				+ "(select array_agg(case when i = 2 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i) limit 1")
				.query(Integer.class).single();
		assertThat(nearest).isEqualTo(11);
	}
}
