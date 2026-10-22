package com.rollingnow.enrich;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Tags with any OpenAI-compatible chat completions endpoint that supports JSON-schema output (used for Cerebras). */
public class OpenAiCompatTagger implements Tagger {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final RestClient http;
	private final String model;

	public OpenAiCompatTagger(LlmProperties.Provider p) {
		this(p, RestClient.builder());
	}

	public OpenAiCompatTagger(LlmProperties.Provider p, RestClient.Builder builder) {
		this.model = p.model();
		this.http = builder.baseUrl(p.baseUrl()).defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + p.apiKey())
				.defaultHeader(HttpHeaders.USER_AGENT, "rolling-now/1.0").build();
	}

	@Override
	public String model() {
		return model;
	}

	@Override
	public Tagged tag(TagInput in) {
		var body = Map.of("model", model, "temperature", 0, "max_completion_tokens", 1500, "reasoning_effort", "low", "messages",
				List.of(Map.of("role", "system", "content", TagPrompt.SYSTEM), Map.of("role", "user", "content", TagPrompt.user(in))),
				"response_format", Map.of("type", "json_schema", "json_schema",
						Map.of("name", "film_tags", "strict", true, "schema", Vocabulary.schema())));
		String raw = HttpRetry.call("tagging " + in.id(),
				() -> http.post().uri("/chat/completions").contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(String.class));
		JsonNode root = JSON.readTree(raw);
		String content = root.path("choices").path(0).path("message").path("content").asString("");
		if (content.isBlank()) {
			throw new TagFailure("empty completion (finish_reason=" + root.path("choices").path(0).path("finish_reason").asString("?") + ")");
		}
		JsonNode tags;
		try {
			tags = JSON.readTree(content);
		}
		catch (RuntimeException e) {
			throw new TagFailure("not JSON: " + content.substring(0, Math.min(80, content.length())));
		}
		return new Tagged(TagValidator.normalize(tags), root.path("usage").path("prompt_tokens").asInt(0),
				root.path("usage").path("completion_tokens").asInt(0));
	}
}
