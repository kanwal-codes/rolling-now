package com.rollingnow.chat;

import com.rollingnow.personalize.MovieFeatures;
import com.rollingnow.personalize.Preferences;
import com.rollingnow.personalize.Taste;
import com.rollingnow.personalize.TasteModel;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure ranking (SPEC 5.3): no database, no model. score = semantic, tag match, taste, quality and novelty, each in [0,1], weighted by
 * configuration. A term that does not apply to the request is left out and the remaining weights are renormalised, so a request with no feeling
 * in it is not diluted by a semantic term that has nothing to say.
 */
public final class Ranker {

	public record Scored(Candidate candidate, double score, List<String> reasons) {
	}

	private final RankingProperties w;

	public Ranker(RankingProperties weights) {
		this.w = weights;
	}

	public List<Scored> score(List<Candidate> candidates, Criteria c, double catalogueMean) {
		return score(candidates, c, catalogueMean, null);
	}

	/** With a taste profile, the taste term (SPEC 5.3) is how well a film's genres, moods, language and era match what this person has liked. */
	public List<Scored> score(List<Candidate> candidates, Criteria c, double catalogueMean, Taste taste) {
		return score(candidates, c, catalogueMean, taste, Preferences.NONE, java.util.Set.of());
	}

	/** Weight of the "things you told us you like" term. ponytail: a constant; make it configuration if it needs tuning per environment. */
	private static final double PREFERENCE_WEIGHT = 0.2;

	/** {@code likedPeopleFilms}: which of the candidates feature a person the user said they like. */
	public List<Scored> score(List<Candidate> candidates, Criteria c, double catalogueMean, Taste taste, Preferences prefs, java.util.Set<Integer> likedPeopleFilms) {
		if (candidates.isEmpty()) {
			return List.of();
		}
		boolean useSemantic = candidates.stream().anyMatch(x -> x.similarity() != null); // a feeling or a "like this film" query vector
		double[] semantic = useSemantic ? minMax(candidates.stream().mapToDouble(x -> x.similarity() == null ? 0 : x.similarity()).toArray()) : null;
		double[] quality = minMax(candidates.stream().mapToDouble(x -> bayes(x, catalogueMean)).toArray());
		double[] novelty = noveltyTerm(candidates, c);
		boolean useTags = tagWeights(c).total > 0;
		boolean useTaste = taste != null && taste.positive() >= 2;
		boolean usePrefs = prefs != null && prefs.hasLikes();
		double[] tasteTerm = useTaste ? minMax(candidates.stream().mapToDouble(x -> TasteModel.featureScore(taste, featuresOf(x))).toArray()) : null;

		var out = new ArrayList<Scored>();
		for (int i = 0; i < candidates.size(); i++) {
			var x = candidates.get(i);
			double sum = 0;
			double weight = 0;
			if (useSemantic) {
				sum += w.semantic() * semantic[i];
				weight += w.semantic();
			}
			if (useTags) {
				sum += w.tagMatch() * tagMatch(x, c);
				weight += w.tagMatch();
			}
			if (useTaste) {
				sum += w.taste() * tasteTerm[i];
				weight += w.taste();
			}
			if (usePrefs) {
				sum += PREFERENCE_WEIGHT * preferenceFit(x, prefs, likedPeopleFilms);
				weight += PREFERENCE_WEIGHT;
			}
			sum += w.quality() * quality[i];
			weight += w.quality();
			if (novelty != null) {
				sum += w.novelty() * novelty[i];
				weight += w.novelty();
			}
			var why = reasons(x, c);
			if (usePrefs) {
				var told = new ArrayList<String>();
				prefs.likeGenres().stream().filter(x.genres()::contains).forEach(told::add);
				if (x.countries() != null) prefs.likeCountries().stream().filter(x.countries()::contains).forEach(told::add);
				if (likedPeopleFilms.contains(x.id())) told.add("stars someone you like");
				if (!told.isEmpty()) {
					why = new ArrayList<>(why);
					why.add("matches what you told us you like: " + String.join(", ", told));
				}
			}
			if (useTaste) {
				var liked = TasteModel.reasons(taste, featuresOf(x), 2).stream().filter(k -> !k.startsWith("languages:") && !k.startsWith("decades:")).map(k -> k.substring(k.indexOf(':') + 1)).toList();
				if (!liked.isEmpty()) {
					why = new ArrayList<>(why);
					why.add("fits your taste: " + String.join(", ", liked));
				}
			}
			out.add(new Scored(x, weight == 0 ? 0 : sum / weight, why));
		}
		out.sort(Comparator.comparingDouble(Scored::score).reversed());
		return out;
	}

	/** In [0,1]: how much of what the person said they like this film has (a liked person counts most, then a liked genre, then a liked country). */
	private static double preferenceFit(Candidate x, Preferences p, java.util.Set<Integer> likedPeopleFilms) {
		double sum = 0;
		double total = 0;
		if (!p.likePeople().isEmpty()) {
			total += 1.0;
			if (likedPeopleFilms.contains(x.id())) sum += 1.0;
		}
		if (!p.likeGenres().isEmpty()) {
			total += 0.6;
			if (p.likeGenres().stream().anyMatch(x.genres()::contains)) sum += 0.6;
		}
		if (!p.likeCountries().isEmpty()) {
			total += 0.3;
			if (x.countries() != null && p.likeCountries().stream().anyMatch(x.countries()::contains)) sum += 0.3;
		}
		return total == 0 ? 0 : sum / total;
	}

	private static MovieFeatures featuresOf(Candidate x) {
		return new MovieFeatures(x.id(), x.language(), x.genres(), x.moods() == null ? List.of() : x.moods(), x.confidence(), x.year() / 10 * 10, x.runtime(), List.of(), x.voteAverage(),
				x.voteCount(), null);
	}

	/** Bayesian average rating, so a 9.0 from 40 votes does not beat an 8.0 from 40,000. */
	double bayes(Candidate x, double mean) {
		double v = x.voteCount();
		double m = w.qualityPrior();
		return (v / (v + m)) * x.voteAverage() + (m / (v + m)) * mean;
	}

	private record Weights(Map<String, Double> byAttr, double total) {
	}

	private static Weights tagWeights(Criteria c) {
		var m = new HashMap<String, Double>();
		if (!c.moods().isEmpty()) m.put("moods", 3.0);
		if (c.energyMax() != null) m.put("energy", 1.0);
		if (c.emotionalIntensityMax() != null) m.put("intensity", 1.5);
		if (c.romanceLevelMin() != null) m.put("romance", 1.0);
		if (!c.humor().isEmpty()) m.put("humor", 1.0);
		if (c.suspenseMax() != null) m.put("suspense", 1.0);
		if (c.ending() != null) m.put("ending", 1.0);
		if (c.context() != null) m.put("context", 1.0);
		return new Weights(m, m.values().stream().mapToDouble(Double::doubleValue).sum());
	}

	/**
	 * How well a film's tags satisfy the requested soft attributes, in [0,1]. An unknown tag counts 0.5 (neutral, not a miss). Low-confidence tags are
	 * blended towards neutral, so a thin Hindi film is not pushed below an unknown one.
	 */
	double tagMatch(Candidate x, Criteria c) {
		var weights = tagWeights(c);
		double sum = 0;
		for (var e : weights.byAttr().entrySet()) {
			sum += e.getValue() * satisfied(x, c, e.getKey());
		}
		double raw = sum / weights.total;
		return x.confidence() * raw + (1 - x.confidence()) * 0.5;
	}

	private static double satisfied(Candidate x, Criteria c, String attr) {
		return switch (attr) {
			case "moods" -> x.moods() == null || x.moods().isEmpty() ? 0.5
					: (double) c.moods().stream().filter(x.moods()::contains).count() / c.moods().size();
			case "energy" -> x.energy() == null ? 0.5 : x.energy() <= c.energyMax() ? 1 : 0;
			case "intensity" -> x.intensity() == null ? 0.5 : x.intensity() <= c.emotionalIntensityMax() ? 1 : Math.max(0, 1 - 0.34 * (x.intensity() - c.emotionalIntensityMax()));
			case "romance" -> x.romance() == null ? 0.5 : x.romance() >= c.romanceLevelMin() ? 1 : 0;
			case "humor" -> x.humor() == null ? 0.5 : x.humor().stream().anyMatch(c.humor()::contains) ? 1 : 0;
			case "suspense" -> x.suspense() == null ? 0.5 : x.suspense() <= c.suspenseMax() ? 1 : 0;
			case "ending" -> x.ending() == null || "unknown".equals(x.ending()) ? 0.5 : x.ending().equals(c.ending()) ? 1 : 0;
			case "context" -> x.contexts() == null || x.contexts().isEmpty() ? 0.5 : x.contexts().contains(c.context()) ? 1 : 0;
			default -> 0.5;
		};
	}

	/** novelty=high rewards films below the median popularity; otherwise the term does not apply. */
	private static double[] noveltyTerm(List<Candidate> cs, Criteria c) {
		if (!"high".equals(c.novelty())) {
			return null;
		}
		double[] pop = cs.stream().mapToDouble(Candidate::popularity).sorted().toArray();
		double[] out = new double[cs.size()];
		for (int i = 0; i < out.length; i++) {
			double p = cs.get(i).popularity();
			int rank = java.util.Arrays.binarySearch(pop, p);
			out[i] = 1 - (double) Math.max(0, rank) / Math.max(1, pop.length - 1);
		}
		return out;
	}

	private static double[] minMax(double[] v) {
		double min = java.util.Arrays.stream(v).min().orElse(0);
		double max = java.util.Arrays.stream(v).max().orElse(0);
		double[] out = new double[v.length];
		for (int i = 0; i < v.length; i++) {
			out[i] = max == min ? 0.5 : (v[i] - min) / (max - min);
		}
		return out;
	}

	/** Facts, not prose. The explanation step is only allowed to use these. */
	static List<String> reasons(Candidate x, Criteria c) {
		var r = new ArrayList<String>();
		if (c.languages().size() == 1) r.add("language: " + ("hi".equals(x.language()) ? "Hindi" : "English"));
		if (c.runtimeMax() != null && x.runtime() != null) r.add(x.runtime() + " min, under " + c.runtimeMax());
		if (c.runtimeMin() != null && x.runtime() != null) r.add(x.runtime() + " min, over " + c.runtimeMin());
		if (c.yearMin() != null || c.yearMax() != null) r.add("released " + x.year());
		for (String g : c.genresInclude()) if (x.genres().contains(g)) r.add("genre: " + g);
		if (x.moods() != null) for (String m : c.moods()) if (x.moods().contains(m)) r.add("mood: " + m);
		if (c.emotionalIntensityMax() != null && x.intensity() != null && x.intensity() <= c.emotionalIntensityMax()) r.add("emotional intensity " + x.intensity() + " of 5");
		if (c.energyMax() != null && x.energy() != null && x.energy() <= c.energyMax()) r.add("energy " + x.energy() + " of 3");
		if (c.romanceLevelMin() != null && x.romance() != null && x.romance() >= c.romanceLevelMin()) r.add("romance level " + x.romance() + " of 3");
		if (c.context() != null && x.contexts() != null && x.contexts().contains(c.context())) r.add("suits: " + c.context().replace('_', ' '));
		if (c.ending() != null && c.ending().equals(x.ending())) r.add("ending: " + x.ending());
		if (x.voteCount() >= 1000 && x.voteAverage() >= 7.5) r.add("well rated: " + x.voteAverage() + " from " + x.voteCount() + " votes");
		return r;
	}

	/**
	 * Picks the final list from the scored candidates: maximal marginal relevance on embeddings (lambda from config) so results are not near
	 * duplicates, with at most N per primary genre and M per franchise.
	 */
	public List<Scored> diversify(List<Scored> ranked, int limit) {
		var pool = new ArrayList<>(ranked.subList(0, Math.min(ranked.size(), 60)));
		var chosen = new ArrayList<Scored>();
		var perGenre = new HashMap<String, Integer>();
		var perFranchise = new HashMap<String, Integer>();
		while (chosen.size() < limit && !pool.isEmpty()) {
			Scored best = null;
			double bestValue = -1e9;
			for (var s : pool) {
				var x = s.candidate();
				if (perGenre.getOrDefault(x.primaryGenre(), 0) >= w.maxPerGenre() || perFranchise.getOrDefault(x.franchise(), 0) >= w.maxPerFranchise()) {
					continue;
				}
				double redundancy = chosen.stream().mapToDouble(o -> cosine(x.embedding(), o.candidate().embedding())).max().orElse(0);
				double value = w.mmrLambda() * s.score() - (1 - w.mmrLambda()) * redundancy;
				if (value > bestValue) {
					bestValue = value;
					best = s;
				}
			}
			if (best == null) {
				break; // everything left is capped; return fewer rather than break the caps
			}
			chosen.add(best);
			pool.remove(best);
			perGenre.merge(best.candidate().primaryGenre(), 1, Integer::sum);
			perFranchise.merge(best.candidate().franchise(), 1, Integer::sum);
		}
		return chosen;
	}

	static double cosine(float[] a, float[] b) {
		if (a == null || b == null) {
			return 0;
		}
		double dot = 0;
		double na = 0;
		double nb = 0;
		for (int i = 0; i < a.length; i++) {
			dot += a[i] * b[i];
			na += a[i] * a[i];
			nb += b[i] * b[i];
		}
		return na == 0 || nb == 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
	}
}
