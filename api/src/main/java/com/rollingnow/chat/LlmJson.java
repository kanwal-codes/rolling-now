package com.rollingnow.chat;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.ThinkingConfigDisabled;
import com.rollingnow.enrich.LlmProperties;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * One structured-output call. Claude through the official Java SDK is the primary model (thinking off, effort low: these are small translation
 * tasks). If Claude is unavailable (no key, no credit, an outage) the same request goes to Cerebras, so chat keeps working. After a billing or
 * auth failure Claude is skipped for ten minutes rather than tried on every request.
 */
@Component
public class LlmJson {

	private static final Logger log = LoggerFactory.getLogger(LlmJson.class);
	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final Set<String> UNSUPPORTED = Set.of("maxItems", "minItems", "minimum", "maximum");
	private static final long PAUSE_MS = 10 * 60 * 1000;

	private final LlmProperties.Provider claude;
	private final LlmProperties.Provider cerebras;
	private final RestClient cerebrasHttp;
	private volatile AnthropicClient client;
	private volatile long claudePausedUntil = 0;

	@Autowired
	public LlmJson(LlmProperties props) {
		this(props, RestClient.builder());
	}

	public LlmJson(LlmProperties props, RestClient.Builder cerebrasBuilder) {
		this.claude = props.anthropic();
		this.cerebras = props.cerebras();
		this.cerebrasHttp = cerebras != null && cerebras.configured() ? cerebrasBuilder.baseUrl(cerebras.baseUrl())
				.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + cerebras.apiKey()).defaultHeader(HttpHeaders.USER_AGENT, "rolling-now/1.0").build() : null;
	}

	public boolean enabled() {
		return claudeConfigured() || cerebrasHttp != null;
	}

	private boolean claudeConfigured() {
		return claude != null && claude.configured();
	}

	/** Returns the model's JSON answer. Throws LlmFailure when no model could produce one. */
	public JsonNode call(String system, String user, Map<String, Object> schema, int maxTokens) {
		if (claudeConfigured() && System.currentTimeMillis() >= claudePausedUntil) {
			try {
				return callClaude(system, user, schema, maxTokens);
			}
			catch (RuntimeException e) {
				String why = String.valueOf(e.getMessage());
				if (why.contains("credit balance") || why.contains("401") || why.contains("403") || why.contains("authentication")) {
					claudePausedUntil = System.currentTimeMillis() + PAUSE_MS;
					log.warn("Claude is unavailable (billing or auth), using the fallback for 10 minutes");
				}
				else {
					log.warn("Claude call failed: {}", why.length() > 160 ? why.substring(0, 160) : why);
				}
				if (cerebrasHttp == null) {
					throw e instanceof LlmFailure ? e : new LlmFailure("Claude call failed");
				}
			}
		}
		if (cerebrasHttp == null) {
			throw new LlmFailure("no model available");
		}
		return callCerebras(system, user, schema, maxTokens);
	}

	private JsonNode callClaude(String system, String user, Map<String, Object> schema, int maxTokens) {
		var s = JsonOutputFormat.Schema.builder();
		simplify(schema).forEach((k, v) -> s.putAdditionalProperty(k, JsonValue.from(v)));
		MessageCreateParams params = MessageCreateParams.builder().model(claude.model()).maxTokens((long) maxTokens).system(system)
				.thinking(ThinkingConfigDisabled.builder().build())
				.outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.LOW).format(JsonOutputFormat.builder().schema(s.build()).build()).build())
				.addUserMessage(user).build();
		Message res = client().messages().create(params);
		if (res.stopReason().map(StopReason.REFUSAL::equals).orElse(false)) {
			throw new LlmFailure("the model declined this request");
		}
		String text = res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text()).findFirst().orElse("");
		return parse(text);
	}

	private JsonNode callCerebras(String system, String user, Map<String, Object> schema, int maxTokens) {
		var body = Map.of("model", cerebras.model(), "temperature", 0, "max_completion_tokens", Math.max(maxTokens, 1500), "reasoning_effort", "low", "messages",
				List.of(Map.of("role", "system", "content", system), Map.of("role", "user", "content", user)), "response_format",
				Map.of("type", "json_schema", "json_schema", Map.of("name", "answer", "strict", true, "schema", schema)));
		String raw = cerebrasHttp.post().uri("/chat/completions").contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(String.class);
		return parse(JSON.readTree(raw).path("choices").path(0).path("message").path("content").asString(""));
	}

	private static JsonNode parse(String text) {
		if (text.isBlank()) {
			throw new LlmFailure("empty answer");
		}
		try {
			return JSON.readTree(text);
		}
		catch (RuntimeException e) {
			throw new LlmFailure("answer was not JSON");
		}
	}

	private AnthropicClient client() {
		var c = client;
		if (c == null) {
			synchronized (this) {
				if (client == null) {
					client = AnthropicOkHttpClient.builder().apiKey(claude.apiKey()).maxRetries(2).build();
				}
				c = client;
			}
		}
		return c;
	}

	@SuppressWarnings("unchecked")
	static Map<String, Object> simplify(Map<String, Object> schema) {
		var out = new LinkedHashMap<String, Object>();
		schema.forEach((k, v) -> {
			if (!UNSUPPORTED.contains(k)) {
				out.put(k, v instanceof Map<?, ?> m ? simplify((Map<String, Object>) m) : v);
			}
		});
		return out;
	}

	public static class LlmFailure extends RuntimeException {
		public LlmFailure(String message) {
			super(message);
		}
	}
}
