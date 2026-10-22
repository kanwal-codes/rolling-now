package com.rollingnow.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.rollingnow.enrich.LlmProperties;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class LlmJsonTests {

	private static final Map<String, Object> SCHEMA = Map.of("type", "object", "properties", Map.of("a", Map.of("type", "string")), "required", List.of("a"), "additionalProperties", false);

	@Test
	void whenClaudeIsNotConfiguredTheCerebrasFallbackAnswers() {
		var builder = RestClient.builder();
		var server = MockRestServiceServer.bindTo(builder).build();
		var props = new LlmProperties(new LlmProperties.Provider("", "claude-haiku-5-5", ""), new LlmProperties.Provider("csk", "gpt-oss-120b", "https://cerebras.test/v1"), null);
		server.expect(requestTo(containsString("/chat/completions"))).andRespond(withSuccess("{\"choices\":[{\"message\":{\"content\":\"{\\\"a\\\":\\\"hello\\\"}\"}}]}", MediaType.APPLICATION_JSON));
		var llm = new LlmJson(props, builder);

		assertThat(llm.enabled()).isTrue();
		assertThat(llm.call("sys", "user", SCHEMA, 100).path("a").asString()).isEqualTo("hello");
		server.verify();
	}

	@Test
	void withNoProviderAtAllItIsDisabledAndFailsClearly() {
		var props = new LlmProperties(new LlmProperties.Provider("", "m", ""), new LlmProperties.Provider("", "m", "https://x.test"), null);
		var llm = new LlmJson(props, RestClient.builder());
		assertThat(llm.enabled()).isFalse();
		assertThatThrownBy(() -> llm.call("s", "u", SCHEMA, 10)).isInstanceOf(LlmJson.LlmFailure.class);
	}

	@Test
	void unsupportedSchemaKeywordsAreStrippedForClaude() {
		var schema = Map.<String, Object>of("type", "array", "maxItems", 3, "items", Map.of("type", "integer", "minimum", 1, "maximum", 5));
		assertThat(LlmJson.simplify(schema).toString()).doesNotContain("maxItems").doesNotContain("minimum").doesNotContain("maximum").contains("integer");
	}
}
