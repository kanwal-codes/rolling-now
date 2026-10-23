package com.rollingnow.chat;

import java.util.List;

/**
 * Who is asking, as the browser knows them: their country, languages, streaming services and what they have reacted to. Everything about them in the
 * chat comes from this, so it works the same for signed-in people (their library syncs to the browser) and for visitors. It only ever shapes that
 * person's own results.
 */
public record Person(String region, List<String> languages, List<Integer> services, List<Reaction> library, java.util.Map<String, Object> preferences) {

	/** One film the person has done something with. verdict is 0 to 3 (Not for me .. Unforgettable); rating is "love" or "pass". at is epoch milliseconds. */
	public record Reaction(int id, Boolean saved, Boolean watched, Integer verdict, String rating, Long at) {
	}
}
