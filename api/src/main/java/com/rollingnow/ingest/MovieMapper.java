package com.rollingnow.ingest;

import com.rollingnow.ingest.MovieBundle.CreditRow;
import com.rollingnow.ingest.MovieBundle.MovieRow;
import com.rollingnow.ingest.MovieBundle.OfferRow;
import com.rollingnow.ingest.MovieBundle.PersonRow;
import com.rollingnow.ingest.MovieBundle.ReleaseRow;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/** Pure mapping from TMDB's detail response to catalogue rows. No I/O. */
public final class MovieMapper {

	private static final int TOP_CAST = 10;
	private static final List<String> CERT_REGIONS = List.of("IN", "US", "CA", "GB");

	private MovieMapper() {
	}

	public static MovieBundle map(Tmdb.Movie m, Set<String> regions) {
		var people = new LinkedHashMap<Integer, PersonRow>();
		var credits = new ArrayList<CreditRow>();
		if (m.credits() != null) {
			orEmpty(m.credits().crew()).stream().filter(c -> "Director".equals(c.job())).forEach(c -> {
				people.putIfAbsent(c.id(), new PersonRow(c.id(), c.name(), c.profilePath()));
				credits.add(new CreditRow(c.id(), "director", null, null));
			});
			var cast = orEmpty(m.credits().cast());
			for (int i = 0; i < Math.min(TOP_CAST, cast.size()); i++) {
				var c = cast.get(i);
				people.putIfAbsent(c.id(), new PersonRow(c.id(), c.name(), c.profilePath()));
				credits.add(new CreditRow(c.id(), "cast", c.character(), c.order() != null ? c.order() : i));
			}
		}
		var credited = new LinkedHashSet<String>(); // a person who both directs and acts keeps one row per role
		credits.removeIf(c -> !credited.add(c.personId() + c.role()));

		var certs = new LinkedHashMap<String, String>();
		var releases = new ArrayList<ReleaseRow>();
		if (m.releaseDates() != null) {
			for (var r : orEmpty(m.releaseDates().results())) {
				for (var d : orEmpty(r.releaseDates())) {
					if (CERT_REGIONS.contains(r.region()) && d.certification() != null && !d.certification().isBlank()) {
						certs.putIfAbsent(r.region(), d.certification());
					}
					var date = date(d.releaseDate());
					if (regions.contains(r.region()) && date != null) {
						releases.add(new ReleaseRow(r.region(), d.type(), date));
					}
				}
			}
		}

		var offers = new ArrayList<OfferRow>();
		if (m.watchProviders() != null && m.watchProviders().results() != null) {
			m.watchProviders().results().forEach((region, o) -> {
				if (regions.contains(region)) {
					add(offers, region, "flatrate", o.flatrate());
					add(offers, region, "free", o.free());
					add(offers, region, "ads", o.ads());
					add(offers, region, "rent", o.rent());
					add(offers, region, "buy", o.buy());
				}
			});
		}

		var logo = m.images() == null ? null : orEmpty(m.images().logos()).stream()
				.filter(l -> l.language() == null || "en".equals(l.language()))
				.max(Comparator.comparingDouble(l -> l.voteAverage() == null ? 0 : l.voteAverage())).map(Tmdb.Logo::filePath)
				.orElse(null);

		var row = new MovieRow(m.id(), m.title(), m.originalTitle(), m.overview(), m.tagline(), date(m.releaseDate()),
				m.runtime() != null && m.runtime() > 0 ? m.runtime() : null,
				m.originalLanguage() == null ? "xx" : m.originalLanguage(), m.popularity(), m.voteAverage(), m.voteCount(),
				m.posterPath(), m.backdropPath(), logo, orEmpty(m.genres()).stream().map(Tmdb.Genre::name).toList(),
				m.keywords() == null ? List.of() : orEmpty(m.keywords().keywords()).stream().map(Tmdb.Keyword::name).toList(),
				orEmpty(m.productionCountries()).stream().map(Tmdb.Country::name).filter(Objects::nonNull).toList(), certs);
		return new MovieBundle(row, List.copyOf(people.values()), credits, offers, releases);
	}

	private static void add(List<OfferRow> out, String region, String kind, List<Tmdb.Provider> list) {
		orEmpty(list).forEach(p -> out.add(new OfferRow(region, p, kind)));
	}

	private static LocalDate date(String s) {
		if (s == null || s.length() < 10) {
			return null;
		}
		try {
			return LocalDate.parse(s.substring(0, 10));
		}
		catch (DateTimeParseException e) {
			return null;
		}
	}

	private static <T> List<T> orEmpty(List<T> l) {
		return l == null ? List.of() : l;
	}

}
