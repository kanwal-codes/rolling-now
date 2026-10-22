package com.rollingnow.catalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Map;

/** JSON shapes. They mirror the TypeScript types in web/src/lib/types.ts, so the web app needs no mapping. */
public final class Views {

	private Views() {
	}

	/** date is set on New / Coming soon rows, job on a person's filmography; both are omitted otherwise. */
	public record Film(String id, String title, int year, Integer runtime, String overview, String tagline, String poster,
			String backdrop, String thumb, String logo, @JsonInclude(JsonInclude.Include.NON_NULL) String date,
			@JsonInclude(JsonInclude.Include.NON_NULL) String job) {
	}

	public record Home(String source, List<Film> picks, List<Film> trending, Map<String, List<Film>> moods) {
	}

	public record Credit(String id, String name) {
	}

	public record Person(String id, String name, String role, String photo) {
	}

	public record Provider(int id, String name, String logo) {
	}

	public record Availability(List<Provider> flatrate, List<Provider> free, List<Provider> ads, List<Provider> rent,
			List<Provider> buy) {
	}

	/** The enrichment layer for a film (movie_tag). Fields are null when the model could not tell. */
	public record Vibe(String summary, List<String> moods, Integer energy, Integer emotionalIntensity, String pacing, Integer romanceLevel,
			Integer suspense, List<String> humor, List<String> contexts, double confidence) {
	}

	public record FilmDetail(String id, String title, int year, Integer runtime, String overview, String tagline, String poster,
			String backdrop, String thumb, String logo, List<String> genres, List<Credit> directors, List<Person> cast, Double score,
			Integer votes, String certification, String releaseDate, String language, List<String> countries, List<String> moods,
			List<Film> similar, Map<String, Availability> availability, Vibe vibe) {
	}

	public record NewFilms(String source, List<Film> nowPlaying, List<Film> upcoming, List<Film> landed) {
	}

	public record PersonDetail(String id, String name, String photo, String known, String bio, String born, String place,
			List<Film> films, String source) {
	}
}
