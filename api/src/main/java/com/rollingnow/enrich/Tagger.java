package com.rollingnow.enrich;

/** One tagging backend. Implementations must return a TagResult already normalised by TagValidator. */
public interface Tagger {

	String model();

	Tagged tag(TagInput input);

	record Tagged(TagResult tags, int inputTokens, int outputTokens) {
	}

	/** The model declined or returned nothing usable for this film. The job records it and moves on. */
	class TagFailure extends RuntimeException {
		public TagFailure(String message) {
			super(message);
		}
	}
}
