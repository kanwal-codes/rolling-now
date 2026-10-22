package com.rollingnow.chat;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** Weights are configuration, not code (SPEC 5.3). Terms that cannot be computed for a request are dropped and the rest renormalised. */
@ConfigurationProperties("rollingnow.ranking")
public record RankingProperties(@DefaultValue("0.30") double semantic, @DefaultValue("0.25") double tagMatch, @DefaultValue("0.25") double taste,
		@DefaultValue("0.15") double quality, @DefaultValue("0.05") double novelty, @DefaultValue("500") int qualityPrior,
		@DefaultValue("0.7") double mmrLambda, @DefaultValue("4") int maxPerGenre, @DefaultValue("2") int maxPerFranchise) {
}
