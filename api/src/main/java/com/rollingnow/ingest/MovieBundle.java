package com.rollingnow.ingest;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** One film as the catalogue stores it, already mapped from TMDB. */
public record MovieBundle(MovieRow movie, List<PersonRow> people, List<CreditRow> credits, List<OfferRow> offers,
		List<ReleaseRow> releases) {

	public record MovieRow(int id, String title, String originalTitle, String overview, String tagline,
			LocalDate releaseDate, Integer runtime, String originalLanguage, Double popularity, Double voteAverage,
			Integer voteCount, String posterPath, String backdropPath, String logoPath, List<String> genres,
			List<String> keywords, List<String> countries, Map<String, String> certifications) {
	}

	public record PersonRow(int id, String name, String profilePath) {
	}

	/** role is "cast" or "director"; billing is the cast order. */
	public record CreditRow(int personId, String role, String character, Integer billing) {
	}

	/** kind is flatrate, free, ads, rent or buy. */
	public record OfferRow(String region, Tmdb.Provider provider, String kind) {
	}

	public record ReleaseRow(String region, int type, LocalDate date) {
	}
}
