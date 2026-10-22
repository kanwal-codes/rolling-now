package com.rollingnow.personalize;

import java.util.List;
import java.util.Map;

/**
 * What we have learned about one person (SPEC section 6.2). Per feature: affinity in [0,1] (0.5 is neutral) and confidence in [0,1]. A single click barely
 * moves anything; twenty positive comedies move comedy a lot.
 */
public record Taste(Map<String, Feature> features, float[] vector, int positive, int observed, Integer runtimeMedian) {

	public record Feature(double affinity, double confidence) {
	}

	/** Personalised sections unlock after this many positive signals (SPEC 6.5). */
	public static final int UNLOCK = 5;

	public boolean unlocked() {
		return positive >= UNLOCK;
	}

	public Feature feature(String key) {
		return features.getOrDefault(key, new Feature(0.5, 0));
	}

	/** The strongest liked features in a namespace, e.g. top("genres", 3). Only features we are fairly sure about count. */
	public List<String> top(String namespace, int n) {
		return features.entrySet().stream().filter(e -> e.getKey().startsWith(namespace + ":") && e.getValue().affinity() > 0.55 && e.getValue().confidence() >= 0.3)
				.sorted((a, b) -> Double.compare(score(b.getValue()), score(a.getValue()))).limit(n).map(e -> e.getKey().substring(namespace.length() + 1)).toList();
	}

	private static double score(Feature f) {
		return (f.affinity() - 0.5) * f.confidence();
	}
}
