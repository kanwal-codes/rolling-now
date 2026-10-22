package com.rollingnow.enrich;

import java.util.List;

/** Everything the model is shown about a film. Nothing else (SPEC 4.2). */
public record TagInput(int id, String title, Integer year, String language, List<String> genres, List<String> keywords, String tagline,
		String overview) {
}
