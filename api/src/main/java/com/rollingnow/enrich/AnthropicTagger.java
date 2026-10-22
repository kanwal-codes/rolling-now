package com.rollingnow.enrich;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.ThinkingConfigDisabled;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Tags with Claude through the official Java SDK. JSON-schema output; thinking off and effort low, since this is classification. */
public class AnthropicTagger implements Tagger {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private static final Set<String> UNSUPPORTED = Set.of("maxItems", "minItems", "minimum", "maximum");

	private final AnthropicClient client;
	private final String model;

	public AnthropicTagger(LlmProperties.Provider p) {
		this(AnthropicOkHttpClient.builder().apiKey(p.apiKey()).maxRetries(4).build(), p.model());
	}

	AnthropicTagger(AnthropicClient client, String model) {
		this.client = client;
		this.model = model;
	}

	/** Anthropic structured output rejects size and range keywords; TagValidator enforces them after the fact. */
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

	@Override
	public String model() {
		return model;
	}

	@Override
	public Tagged tag(TagInput in) {
		var schema = JsonOutputFormat.Schema.builder();
		simplify(Vocabulary.schema()).forEach((k, v) -> schema.putAdditionalProperty(k, JsonValue.from(v)));
		MessageCreateParams params = MessageCreateParams.builder().model(model).maxTokens(1024L).system(TagPrompt.SYSTEM)
				.thinking(ThinkingConfigDisabled.builder().build())
				.outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.LOW)
						.format(JsonOutputFormat.builder().schema(schema.build()).build()).build())
				.addUserMessage(TagPrompt.user(in)).build();
		Message res = client.messages().create(params);
		if (res.stopReason().map(StopReason.REFUSAL::equals).orElse(false)) {
			throw new TagFailure("refusal: " + res.stopDetails().map(Object::toString).orElse("no details"));
		}
		String text = res.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text()).findFirst().orElse("");
		if (text.isBlank()) {
			throw new TagFailure("empty response (stop_reason=" + res.stopReason().map(Object::toString).orElse("?") + ")");
		}
		JsonNode tags;
		try {
			tags = JSON.readTree(text);
		}
		catch (RuntimeException e) {
			throw new TagFailure("not JSON: " + text.substring(0, Math.min(80, text.length())));
		}
		return new Tagged(TagValidator.normalize(tags), (int) res.usage().inputTokens(), (int) res.usage().outputTokens());
	}
}
