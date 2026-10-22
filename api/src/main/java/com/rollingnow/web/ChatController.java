package com.rollingnow.web;

import com.rollingnow.chat.ChatLimits;
import com.rollingnow.chat.ChatService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class ChatController {

	private final ChatService chat;
	private final ChatLimits limits;

	ChatController(ChatService chat, ChatLimits limits) {
		this.chat = chat;
		this.limits = limits;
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
