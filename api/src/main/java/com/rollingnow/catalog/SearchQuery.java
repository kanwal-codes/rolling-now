package com.rollingnow.catalog;

import java.util.List;

/** All fields optional. providers are TMDB provider ids; they only apply together with a region. */
public record SearchQuery(String q, String mood, Integer runtimeMax, Integer decade, String sort, String region,
		List<Integer> providers, int page) {
}
