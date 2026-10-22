package com.rollingnow.enrich;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;

/** The string that gets embedded (SPEC 4.3) and its hash, so a film is only re-embedded when this text changes. */
public final class EmbedText {

	private EmbedText() {
	}

	/**
	 * Feel first, facts after, and no title: a title in the text makes a short query like "creepy" match films with "Creep" in the name instead
	 * of films that feel creepy (measured on the real catalogue). Films are still found by title through search and "like X".
	 */
	public static String of(String title, Integer year, List<String> genres, List<String> keywords, String tagline, String overview, String summary,
			List<String> moods) {
		return "%s Mood: %s. Genres: %s. %s %s Keywords: %s.".formatted(orEmpty(summary), String.join(", ", moods), String.join(", ", genres), orEmpty(tagline),
				orEmpty(overview), String.join(", ", keywords)).replaceAll("\\s+", " ").trim();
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
