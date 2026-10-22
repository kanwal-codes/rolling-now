package com.rollingnow.ingest;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;

/** The slice of TMDB's JSON the app reads. Unknown fields are ignored. */
public final class Tmdb {

	private Tmdb() {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Page<T>(int page, @JsonProperty("total_pages") int totalPages, List<T> results) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Summary(int id, String title, @JsonProperty("release_date") String releaseDate) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Genre(int id, String name) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Country(@JsonProperty("iso_3166_1") String code, String name) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Cast(int id, String name, String character, @JsonProperty("profile_path") String profilePath,
			Integer order) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Crew(int id, String name, String job, @JsonProperty("profile_path") String profilePath) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Credits(List<Cast> cast, List<Crew> crew) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Keyword(String name) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Keywords(List<Keyword> keywords) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record ReleaseDate(String certification, @JsonProperty("release_date") String releaseDate, int type) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record RegionReleases(@JsonProperty("iso_3166_1") String region,
			@JsonProperty("release_dates") List<ReleaseDate> releaseDates) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record ReleaseDates(List<RegionReleases> results) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Logo(@JsonProperty("file_path") String filePath, @JsonProperty("iso_639_1") String language,
			@JsonProperty("vote_average") Double voteAverage) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Images(List<Logo> logos) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Provider(@JsonProperty("provider_id") int id, @JsonProperty("provider_name") String name,
			@JsonProperty("logo_path") String logoPath, @JsonProperty("display_priority") Integer displayPriority) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Offers(List<Provider> flatrate, List<Provider> free, List<Provider> ads, List<Provider> rent,
			List<Provider> buy) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record WatchProviders(Map<String, Offers> results) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record ProviderList(List<Provider> results) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Movie(int id, String title, @JsonProperty("original_title") String originalTitle, String overview,
			String tagline, @JsonProperty("release_date") String releaseDate, Integer runtime,
			@JsonProperty("original_language") String originalLanguage, Double popularity,
			@JsonProperty("vote_average") Double voteAverage, @JsonProperty("vote_count") Integer voteCount,
			@JsonProperty("poster_path") String posterPath, @JsonProperty("backdrop_path") String backdropPath,
			List<Genre> genres, @JsonProperty("production_countries") List<Country> productionCountries,
			Credits credits, Keywords keywords, @JsonProperty("release_dates") ReleaseDates releaseDates,
			Images images, @JsonProperty("watch/providers") WatchProviders watchProviders) {
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Person(int id, String name, String biography, String birthday,
			@JsonProperty("place_of_birth") String placeOfBirth, @JsonProperty("profile_path") String profilePath,
			@JsonProperty("known_for_department") String knownForDepartment) {
	}
}
