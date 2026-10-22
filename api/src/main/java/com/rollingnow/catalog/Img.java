package com.rollingnow.catalog;

/** TMDB image URLs. Paths under /sample/ are served by the web app itself (dev seed data). */
final class Img {

	private static final String BASE = "https://image.tmdb.org/t/p/";

	private Img() {
	}

	static String url(String path, String size) {
		if (path == null || path.isBlank()) {
			return null;
		}
		return path.startsWith("/sample/") ? path : BASE + size + path;
	}
}
