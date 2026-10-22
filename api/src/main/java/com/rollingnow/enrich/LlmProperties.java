package com.rollingnow.enrich;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** Keys come from the environment (see web/.env.local); they are never logged. */
@ConfigurationProperties("rollingnow.llm")
public record LlmProperties(Provider anthropic, Provider cerebras, Provider openai) {

	public record Provider(String apiKey, @DefaultValue("") String model, @DefaultValue("") String baseUrl) {
		public boolean configured() {
			return apiKey != null && !apiKey.isBlank();
		}
	}
}
