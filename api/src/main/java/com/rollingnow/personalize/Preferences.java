package com.rollingnow.personalize;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.rollingnow.chat.CriteriaValidator;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * What a person says outright, as opposed to taste we learn (SPEC 6). Avoided genres, the earliest era and the rating and length caps filter; loved genres, countries
 * and people lift films in rankings. Languages live in their own profile field. Read from untrusted JSON, so every value is checked against what we know.
 */
public record Preferences(List<String> avoidGenres, List<String> likeGenres, Integer yearMin, List<String> likeCountries, List<Named> likePeople, String certificationMax, Integer runtimeMax,
		boolean onlyMyServices) {

	public record Named(int id, String name) {
	}

	public static final Preferences NONE = new Preferences(List.of(), List.of(), null, List.of(), List.of(), null, null, false);

	@JsonIgnore
	public boolean isEmpty() {
		return avoidGenres.isEmpty() && likeGenres.isEmpty() && yearMin == null && likeCountries.isEmpty() && likePeople.isEmpty() && certificationMax == null && runtimeMax == null
				&& !onlyMyServices;
	}

	/** Anything that should shape what is recommended before a single film has been rated. */
	@JsonIgnore
	public boolean hasLikes() {
		return !likeGenres.isEmpty() || !likeCountries.isEmpty() || !likePeople.isEmpty();
	}

	@JsonIgnore
	public List<Integer> likedPeopleIds() {
		return likePeople.stream().map(Named::id).toList();
	}

	public static Preferences of(Map<?, ?> m) {
		if (m == null || m.isEmpty()) {
			return NONE;
		}
		var avoid = genres(m.get("avoidGenres"));
		var like = genres(m.get("likeGenres")).stream().filter(g -> !avoid.contains(g)).toList(); // a genre cannot be both
		var people = new ArrayList<Named>();
		if (m.get("likePeople") instanceof List<?> l) {
			for (Object o : l) {
				if (o instanceof Map<?, ?> p && p.get("id") instanceof Number id && p.get("name") instanceof String name && !name.isBlank() && people.size() < 12) {
					people.add(new Named(id.intValue(), name.trim().length() > 60 ? name.trim().substring(0, 60) : name.trim()));
				}
			}
		}
		var countries = new ArrayList<String>();
		if (m.get("likeCountries") instanceof List<?> l) {
			for (Object o : l) {
				if (o instanceof String s && !s.isBlank() && s.length() <= 40 && countries.size() < 12 && !countries.contains(s.trim())) {
					countries.add(s.trim());
				}
			}
		}
		return new Preferences(avoid, like, range(m.get("yearMin"), 1900, LocalDate.now().getYear()), countries, people, cert(m.get("certificationMax")), range(m.get("runtimeMax"), 40, 400),
				Boolean.TRUE.equals(m.get("onlyMyServices")));
	}

	private static List<String> genres(Object o) {
		var out = new ArrayList<String>();
		if (o instanceof List<?> l) {
			for (Object x : l) {
				if (x instanceof String s && CriteriaValidator.GENRES.contains(s) && !out.contains(s)) {
					out.add(s);
				}
			}
		}
		return out;
	}

	private static String cert(Object o) {
		return o instanceof String s && CriteriaValidator.CERTIFICATIONS.contains(s) ? s : null;
	}

	private static Integer range(Object o, int min, int max) {
		if (!(o instanceof Number n)) {
			return null;
		}
		int v = n.intValue();
		return v < min || v > max ? null : v;
	}
}
