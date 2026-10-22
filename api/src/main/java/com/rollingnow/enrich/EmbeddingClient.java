package com.rollingnow.enrich;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** OpenAI embeddings (text-embedding-3-small, 1536 dimensions). */
@Component
public class EmbeddingClient {

	public static final int DIMENSIONS = 1536;
	private static final JsonMapper JSON = JsonMapper.builder().build();

	private final RestClient http;
	private final String model;
	private final boolean configured;

	@Autowired
	public EmbeddingClient(LlmProperties props) {
		this(props.openai(), RestClient.builder());
	}

	public EmbeddingClient(LlmProperties.Provider p, RestClient.Builder builder) {
		this.configured = p != null && p.configured();
		this.model = p == null ? "" : p.model();
		this.http = builder.baseUrl(p == null || p.baseUrl().isEmpty() ? "https://api.openai.com/v1" : p.baseUrl())
				.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + (p == null ? "" : p.apiKey())).defaultHeader(HttpHeaders.USER_AGENT, "rolling-now/1.0")
				.build();
	}

	public boolean enabled() {
		return configured;
	}

	public String model() {
		return model;
	}

	/** One vector per input, in order. Inputs are batched by the caller (OpenAI allows up to 2048 per request). */
	public List<float[]> embed(List<String> inputs) {
		if (inputs.isEmpty()) {
			return List.of();
		}
		String raw = HttpRetry.call("embeddings",
				() -> http.post().uri("/embeddings").contentType(MediaType.APPLICATION_JSON).body(Map.of("model", model, "input", inputs)).retrieve().body(String.class));
		JsonNode data = JSON.readTree(raw).path("data");
		var out = new ArrayList<float[]>(inputs.size());
		for (int i = 0; i < inputs.size(); i++) {
			JsonNode vec = data.path(i).path("embedding");
			float[] v = new float[vec.size()];
			for (int j = 0; j < v.length; j++) {
				v[j] = (float) vec.path(j).asDouble();
			}
			if (v.length != DIMENSIONS) {
				throw new IllegalStateException("expected " + DIMENSIONS + " dimensions, got " + v.length);
			}
			out.add(v);
		}
		return out;
	}
}
