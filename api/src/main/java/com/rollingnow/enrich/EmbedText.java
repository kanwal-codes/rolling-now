package com.rollingnow.enrich;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;

/** The string that gets embedded (SPEC 4.3) and its hash, so a film is only re-embedded when this text changes. */
public final class EmbedText {

	private EmbedText() {
	}

	public static String of(String title, Integer year, List<String> genres, List<String> keywords, String tagline, String overview,
			String summary, List<String> moods) {
		return "%s (%s). %s. %s. %s. %s. %s. %s.".formatted(title, year == null ? "" : year, String.join(", ", genres), String.join(", ", keywords),
				orEmpty(tagline), orEmpty(overview), orEmpty(summary), String.join(", ", moods)).replaceAll("\\s+", " ");
	}

	public static String hash(String text) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
		}
		catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

	private static String orEmpty(String s) {
		return s == null ? "" : s;
	}
}
