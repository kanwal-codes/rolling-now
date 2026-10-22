package com.rollingnow.enrich;

import java.util.List;

public record TagResult(List<String> moods, Integer energy, Integer emotionalIntensity, String pacing, Integer romanceLevel,
		List<String> humor, Integer suspense, String ending, List<String> contexts, String summary, double confidence) {
}
