package com.rollingnow.chat;

import java.time.LocalDate;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Daily limits on the chat: per client and in total (a spend cap). ponytail: in memory, one instance, resets at midnight UTC of the server
 * clock; move to the database or Redis if the api is ever scaled out. Set hard monthly caps in the Anthropic and OpenAI consoles as well.
 */
@Component
public class ChatLimits {

	private final int perClient;
	private final int total;
	private final ConcurrentHashMap<String, AtomicInteger> counts = new ConcurrentHashMap<>();
	private volatile LocalDate day = LocalDate.now();

	public ChatLimits(@Value("${rollingnow.chat.per-client-per-day:20}") int perClient, @Value("${rollingnow.chat.total-per-day:3000}") int total) {
		this.perClient = perClient;
		this.total = total;
	}

	public void check(String client) {
		var today = LocalDate.now();
		if (!today.equals(day)) {
			synchronized (this) {
				if (!today.equals(day)) {
					counts.clear();
					day = today;
				}
			}
		}
		// A rejected request costs nothing, so it must not use up anyone's budget.
		var mine = counts.computeIfAbsent(client, k -> new AtomicInteger());
		if (mine.incrementAndGet() > perClient) {
			mine.decrementAndGet();
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "You have used today's chat messages. Search still works, and chat resets tomorrow.");
		}
		var everyone = counts.computeIfAbsent("*", k -> new AtomicInteger());
		if (everyone.incrementAndGet() > total) {
			everyone.decrementAndGet();
			mine.decrementAndGet();
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Chat is resting for today. Try again tomorrow, or use search.");
		}
	}
}
