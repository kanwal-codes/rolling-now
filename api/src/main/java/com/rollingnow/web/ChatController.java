package com.rollingnow.web;

import com.rollingnow.chat.ChatAgent;
import com.rollingnow.chat.ChatLimits;
import com.rollingnow.chat.Criteria;
import com.rollingnow.chat.ChatService;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api")
class ChatController {

	private static final Logger log = LoggerFactory.getLogger(ChatController.class);

	private final ChatService chat;
	private final ChatAgent agent;
	private final ChatLimits limits;

	ChatController(ChatService chat, ChatAgent agent, ChatLimits limits) {
		this.chat = chat;
		this.agent = agent;
		this.limits = limits;
	}

	/**
	 * The conversational guide, streamed. Events: text (a piece of the reply), cards (films with why they fit), criteria (what was searched, for the filter chips),
	 * suggestions (next things to say), error (a message to show), done. A request the agent cannot serve is answered 503 so the client can use /api/chat instead.
	 */
	@PostMapping(path = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	SseEmitter stream(@RequestBody ChatAgent.Request body, @AuthenticationPrincipal Jwt jwt, HttpServletRequest http) {
		var messages = body.messages();
		if (messages == null || messages.isEmpty() || messages.get(messages.size() - 1) == null || messages.get(messages.size() - 1).text() == null
				|| messages.get(messages.size() - 1).text().isBlank() || messages.get(messages.size() - 1).text().length() > 400) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "the last message must be 1 to 400 characters");
		}
		if (!agent.enabled()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chat is not configured");
		}
		limits.check(client(http));
		java.util.UUID user = null; // signed in: the guide reads their saved library and taste from the database
		if (jwt != null) {
			try {
				user = java.util.UUID.fromString(jwt.getSubject());
			}
			catch (IllegalArgumentException ignored) {
				// not one of our tokens: treat as a visitor
			}
		}
		final var who = user;
		var emitter = new SseEmitter(120_000L);
		Thread.startVirtualThread(() -> {
			try {
				agent.run(body, who, new ChatAgent.Sink() {
					public void text(String delta) {
						send(emitter, "text", Map.of("delta", delta));
					}

					public void cards(List<ChatAgent.Card> cards) {
						send(emitter, "cards", cards);
					}

					public void criteria(Criteria criteria) {
						send(emitter, "criteria", criteria);
					}

					public void suggestions(List<String> chips) {
						send(emitter, "suggestions", chips);
					}

					public void retract() {
						send(emitter, "retract", Map.of());
					}
				});
				send(emitter, "done", Map.of());
			}
			catch (RuntimeException e) {
				log.warn("Chat stream failed: {}", e.getMessage());
				send(emitter, "error", Map.of("message", "I hit a problem answering that. Try again in a moment."));
			}
			finally {
				emitter.complete();
			}
		});
		return emitter;
	}

	private static void send(SseEmitter emitter, String name, Object data) {
		try {
			emitter.send(SseEmitter.event().name(name).data(data, MediaType.APPLICATION_JSON));
		}
		catch (IOException | IllegalStateException e) {
			throw new IllegalStateException("client went away");
		}
	}

	@PostMapping("/chat")
	ChatService.Response chat(@RequestBody ChatService.Request body, HttpServletRequest http) {
		if (body.message() == null || body.message().isBlank() || body.message().length() > 400) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "message must be 1 to 400 characters");
		}
		if (!chat.enabled()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chat is not configured");
		}
		limits.check(client(http));
		return chat.handle(body);
	}

	/** Re-run a search from edited criteria. Costs one explanation call, so it counts against the same limits. */
	@PostMapping("/chat/search")
	ChatService.Response search(@RequestBody ChatService.Request body, HttpServletRequest http) {
		if (body.criteria() == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "criteria are required");
		}
		if (!chat.enabled()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Chat is not configured");
		}
		limits.check(client(http));
		return chat.search(body);
	}

	/** ponytail: trusts X-Forwarded-For, which is right only behind our own proxy (Fly, Railway). A spoofed header just buys more free messages; the global cap still holds. */
	private static String client(HttpServletRequest http) {
		String forwarded = http.getHeader("X-Forwarded-For");
		return forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : http.getRemoteAddr();
	}
}
