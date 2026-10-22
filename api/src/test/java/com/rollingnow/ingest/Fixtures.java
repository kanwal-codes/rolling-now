package com.rollingnow.ingest;

import java.time.LocalDate;
import tools.jackson.databind.json.JsonMapper;

/** TMDB-shaped JSON for tests. Dates are relative to today so New / Coming soon stays valid. */
public final class Fixtures {

	private static final JsonMapper MAPPER = JsonMapper.builder().build();

	private Fixtures() {
	}

	public static String today(int offsetDays) {
		return LocalDate.now().plusDays(offsetDays).toString();
	}

	/** An offers block for one region, e.g. offers("CA", "flatrate", 8, "Netflix"). */
	public static String watch(String region, String kind, int providerId, String name) {
		return """
				{"results":{"%s":{"link":"https://www.themoviedb.org/movie/x/watch","%s":[{"provider_id":%d,"provider_name":"%s","logo_path":"/p%d.jpg","display_priority":1}]}}}
				""".formatted(region, kind, providerId, name, providerId);
	}

	/**
	 * @param genres "35:Comedy,10749:Romance"
	 * @param theatrical release date in CA (type 3), or null for none
	 * @param watchProviders the watch/providers JSON value
	 */
	public static String movie(int id, String title, String lang, String release, int runtime, String genres, double popularity,
			int votes, double average, String theatrical, String watchProviders) {
		String genreJson = String.join(",", java.util.Arrays.stream(genres.split(",")).map(g -> {
			var p = g.split(":");
			return "{\"id\":%s,\"name\":\"%s\"}".formatted(p[0], p[1]);
		}).toList());
		String releases = theatrical == null ? "" : ",{\"type\":3,\"release_date\":\"%sT00:00:00.000Z\"}".formatted(theatrical);
		return """
				{"id":%d,"title":"%s","original_title":"%s","overview":"An overview of %s.","tagline":"A tagline.",
				 "release_date":"%s","runtime":%d,"original_language":"%s","popularity":%s,"vote_average":%s,"vote_count":%d,
				 "poster_path":"/poster%d.jpg","backdrop_path":"/back%d.jpg","genres":[%s],
				 "production_countries":[{"iso_3166_1":"US","name":"United States of America"}],
				 "credits":{"cast":[{"id":%d,"name":"Actor One %d","character":"Lead","profile_path":"/a%d.jpg","order":0},
				                    {"id":%d,"name":"Actor Two %d","character":"Friend","profile_path":null,"order":1}],
				            "crew":[{"id":%d,"name":"Director %d","job":"Director","profile_path":null},
				                    {"id":%d,"name":"Someone","job":"Editor","profile_path":null}]},
				 "keywords":{"keywords":[{"id":1,"name":"rain"},{"id":2,"name":"sunday"}]},
				 "release_dates":{"results":[{"iso_3166_1":"CA","release_dates":[{"certification":"PG","release_date":"%sT00:00:00.000Z","type":4}%s]},
				                             {"iso_3166_1":"US","release_dates":[{"certification":"PG-13","release_date":"%sT00:00:00.000Z","type":3}]},
				                             {"iso_3166_1":"FR","release_dates":[{"certification":"","release_date":"%sT00:00:00.000Z","type":3}]}]},
				 "images":{"logos":[{"file_path":"/logo-fr%d.png","iso_639_1":"fr","vote_average":9.0},
				                    {"file_path":"/logo-en%d.png","iso_639_1":"en","vote_average":5.0}]},
				 "watch/providers":%s}
				""".formatted(id, title, title, title, release, runtime, lang, popularity, average, votes, id, id, genreJson, id * 10 + 1, id,
				id, id * 10 + 2, id, id * 10, id, id * 10 + 3, release, releases, release, release, id, id, watchProviders);
	}

	public static Tmdb.Movie parse(String json) {
		return MAPPER.readValue(json, Tmdb.Movie.class);
	}

	public static String page(int totalPages, int... ids) {
		var results = java.util.Arrays.stream(ids).mapToObj(i -> "{\"id\":%d,\"title\":\"Film %d\",\"release_date\":\"2026-01-01\"}".formatted(i, i)).toList();
		return "{\"page\":1,\"total_pages\":%d,\"results\":[%s]}".formatted(totalPages, String.join(",", results));
	}
}
