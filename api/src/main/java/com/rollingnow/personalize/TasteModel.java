package com.rollingnow.personalize;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure taste learning (SPEC 6). Each signal is a film with a weight and an age; features of the film accumulate that weight with exponential decay.
 * {@code affinity = 0.5 + 0.5 * S / (A + k)} where S is the signed sum and A the sum of absolute weights, so k pseudo-observations pull towards neutral.
 * {@code confidence = A / (A + k)}. Dislikes count half as much towards features (they are mainly film-specific exclusions, 6.3).
 */
public final class TasteModel {

	public static final double K = 5;
	public static final double DISLIKE_FEATURE_FACTOR = 0.5;
	public static final double HALF_LIFE_DAYS = 365;
	private static final int VECTOR_FILMS = 50;

	/** One film the person has reacted to. {@code weight} is the sum of their reactions (love +1, worth it +0.6, saved +0.3, not for me -0.8). */
	public record Signal(MovieFeatures film, double weight, double ageDays) {
	}

	private TasteModel() {
	}

	public static Taste learn(List<Signal> signals) {
		var sum = new HashMap<String, Double>();
		var abs = new HashMap<String, Double>();
		int positive = 0;
		int observed = 0;
		var runtimes = new ArrayList<Integer>();
		for (var s : signals) {
			if (s.weight() == 0) {
				continue;
			}
			observed++;
			if (s.weight() > 0) {
				positive++;
				if (s.film().runtime() != null) runtimes.add(s.film().runtime());
			}
			double decay = Math.pow(0.5, s.ageDays() / HALF_LIFE_DAYS);
			double w = s.weight() * (s.weight() < 0 ? DISLIKE_FEATURE_FACTOR : 1) * decay;
			for (String key : s.film().keys()) {
				// a mood tag is only as sure as the model that wrote it
				double scaled = key.startsWith("moods:") ? w * Math.max(0.3, s.film().moodConfidence()) : w;
				sum.merge(key, scaled, Double::sum);
				abs.merge(key, Math.abs(scaled), Double::sum);
			}
		}
		var features = new HashMap<String, Taste.Feature>();
		for (var e : sum.entrySet()) {
			double a = abs.get(e.getKey());
			features.put(e.getKey(), new Taste.Feature(0.5 + 0.5 * e.getValue() / (a + K), a / (a + K)));
		}
		runtimes.sort(Comparator.naturalOrder());
		return new Taste(features, vector(signals), positive, observed, runtimes.isEmpty() ? null : runtimes.get(runtimes.size() / 2));
	}

	/** Weighted mean embedding of the most recent positively weighted films. */
	static float[] vector(List<Signal> signals) {
		var liked = signals.stream().filter(s -> s.weight() > 0 && s.film().embedding() != null).sorted(Comparator.comparingDouble(Signal::ageDays)).limit(VECTOR_FILMS).toList();
		if (liked.isEmpty()) {
			return null;
		}
		float[] out = new float[liked.get(0).film().embedding().length];
		double total = 0;
		for (var s : liked) {
			for (int i = 0; i < out.length; i++) {
				out[i] += (float) (s.weight() * s.film().embedding()[i]);
			}
			total += s.weight();
		}
		for (int i = 0; i < out.length; i++) {
			out[i] /= (float) total;
		}
		return out;
	}

	/**
	 * How much this person is likely to like a film, in [0,1]: the mean over the film's features of 0.5 + confidence * (affinity - 0.5), so features we know
	 * nothing about count as neutral.
	 */
	public static double featureScore(Taste taste, MovieFeatures film) {
		var keys = film.keys();
		double sum = 0;
		for (String k : keys) {
			var f = taste.feature(k);
			sum += 0.5 + f.confidence() * (f.affinity() - 0.5);
		}
		return keys.isEmpty() ? 0.5 : sum / keys.size();
	}

	/** The liked features that account for a film's score, for the "why am I seeing this" line. */
	public static List<String> reasons(Taste taste, MovieFeatures film, int max) {
		var scored = new ArrayList<Map.Entry<String, Double>>();
		for (String k : film.keys()) {
			var f = taste.feature(k);
			double lift = f.confidence() * (f.affinity() - 0.5);
			if (lift > 0.05) {
				scored.add(Map.entry(k, lift));
			}
		}
		scored.sort(Map.Entry.<String, Double>comparingByValue().reversed());
		return scored.stream().limit(max).map(Map.Entry::getKey).toList();
	}
}
