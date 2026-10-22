package com.rollingnow.ingest;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("rollingnow.tmdb")
public record TmdbProperties(String readToken, @DefaultValue("https://api.themoviedb.org/3") String baseUrl,
		@DefaultValue("25") int requestsPerSecond) {

	public boolean hasToken() {
		return readToken != null && !readToken.isBlank();
	}
}
