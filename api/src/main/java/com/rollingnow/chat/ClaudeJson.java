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
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** One structured-output call to Claude through the official Java SDK. Thinking off, effort low: these are small translation tasks. */
@Component
public class ClaudeJson {

	private static final JsonMapper JSON = JsonMapper.builder().build();
	private static final Set<String> UNSUPPORTED = Set.of("maxItems", "minItems", "minimum", "maximum");

	private final LlmProperties.Provider config;
	private volatile AnthropicClient client;

	public ClaudeJson(LlmProperties props) {
		this.config = props.anthropic();
	}

	public boolean enabled() {
		return config != null && config.configured();
	}

	public String model() {
		return config.model();
	}

	/** Returns the model's JSON answer. Throws LlmFailure on a refusal, an empty answer or output that is not JSON. */
	public JsonNode call(String system, String user, Map<String, Object> schema, int maxTokens) {
		var s = JsonOutputFormat.Schema.builder();
		simplify(schema).forEach((k, v) -> s.putAdditionalProperty(k, JsonValue.from(v)));
		MessageCreateParams params = MessageCreateParams.builder().model(config.model()).maxTokens((long) maxTokens).system(system)
				.thinking(ThinkingConfigDisabled.builder().build())
				.outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.LOW).format(JsonOutputFormat.builder().schema(s.build()).build()).build())
				.addUserMessage(user).build();
		Message res = client().messages().create(params);
		if (res.stopReason().map(StopReason.REFUSAL::equals).orElse(false)) {
			throw new LlmFailure("the model declined this request");
		}
		String text = res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text()).findFirst().orElse("");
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
					client = AnthropicOkHttpClient.builder().apiKey(config.apiKey()).maxRetries(3).build();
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
