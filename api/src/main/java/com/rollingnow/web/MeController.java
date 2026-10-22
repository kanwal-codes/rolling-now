package com.rollingnow.web;

import com.rollingnow.personalize.FeedService;
import com.rollingnow.personalize.TasteService;
import com.rollingnow.user.UserService;
import com.rollingnow.user.UserViews;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** The signed-in person's own data. Every method is scoped to the user in the token; there is no way to name another user. */
@RestController
@RequestMapping("/api/me")
class MeController {

	private final UserService users;
	private final com.rollingnow.user.AuthService auth;
	private final FeedService feed;
	private final TasteService taste;

	MeController(UserService users, com.rollingnow.user.AuthService auth, FeedService feed, TasteService taste) {
		this.users = users;
		this.auth = auth;
		this.feed = feed;
		this.taste = taste;
	}

	private UUID me(Jwt jwt) {
		return users.requireUser(jwt.getSubject());
	}

	/** Who the token belongs to: how the web app knows someone is signed in, and shows their name. */
	@GetMapping("/session")
	Map<String, Object> session(@AuthenticationPrincipal Jwt jwt) {
		var account = auth.find(me(jwt)).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in again."));
		return AuthController.user(account);
	}

	@GetMapping
	UserViews.Profile profile(@AuthenticationPrincipal Jwt jwt) {
		return users.profile(me(jwt));
	}

	@PatchMapping
	UserViews.Profile update(@AuthenticationPrincipal Jwt jwt, @RequestBody Map<String, Object> patch) {
		return users.updateProfile(me(jwt), patch);
	}

	/** The personalised homepage: Picked for you and friends once there is enough to go on, editorial sections otherwise. */
	@GetMapping("/feed")
	FeedService.Feed feed(@AuthenticationPrincipal Jwt jwt) {
		return feed.feed(me(jwt), null);
	}

	/** What we think this person likes, with how sure we are, so they can check it and correct it. */
	@GetMapping("/taste")
	Map<String, Object> tasteSummary(@AuthenticationPrincipal Jwt jwt) {
		return feed.summary(me(jwt));
	}

	/** "I don't actually like this": ignore one inferred preference, e.g. key=genres:Horror. */
	@PutMapping("/taste/muted")
	ResponseEntity<Void> mute(@AuthenticationPrincipal Jwt jwt, @RequestParam String key) {
		if (!key.matches("(languages|genres|moods|decades|people):.{1,80}")) {
			throw new IllegalArgumentException("key must look like genres:Horror");
		}
		taste.mute(me(jwt), key);
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/taste/muted")
	ResponseEntity<Void> unmute(@AuthenticationPrincipal Jwt jwt, @RequestParam String key) {
		taste.unmute(me(jwt), key);
		return ResponseEntity.noContent().build();
	}

	@GetMapping("/library")
	UserViews.Library library(@AuthenticationPrincipal Jwt jwt) {
		return users.library(me(jwt));
	}

	@PutMapping("/titles/{mediaType}/{id}")
	Map<String, Object> setTitle(@AuthenticationPrincipal Jwt jwt, @PathVariable String mediaType, @PathVariable int id, @RequestBody Map<String, Object> patch,
			@RequestParam(defaultValue = "detail") String source) {
		var s = users.setTitle(me(jwt), mediaType, id, patch, source.length() > 20 ? "detail" : source);
		return Map.of("saved", s.saved(), "watched", s.watched(), "verdict", s.verdict() == null ? "" : s.verdict(), "rating", s.rating() == null ? "" : s.rating(), "remind", s.remind());
	}

	@PostMapping("/lists")
	UserViews.LibraryList createList(@AuthenticationPrincipal Jwt jwt, @RequestBody Map<String, Object> body) {
		Integer first = body.get("filmId") instanceof Number n ? n.intValue() : null;
		return users.createList(me(jwt), String.valueOf(body.get("name")), first);
	}

	@PatchMapping("/lists/{id}")
	ResponseEntity<Void> renameList(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestBody Map<String, Object> body) {
		users.renameList(me(jwt), id, String.valueOf(body.get("name")));
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/lists/{id}")
	ResponseEntity<Void> deleteList(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		users.deleteList(me(jwt), id);
		return ResponseEntity.noContent().build();
	}

	@PutMapping("/lists/{id}/items/{filmId}")
	ResponseEntity<Void> addToList(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @PathVariable int filmId) {
		users.addToList(me(jwt), id, filmId);
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/lists/{id}/items/{filmId}")
	ResponseEntity<Void> removeFromList(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @PathVariable int filmId) {
		users.removeFromList(me(jwt), id, filmId);
		return ResponseEntity.noContent().build();
	}

	/** Bring in what the browser already had, on first sign-in. */
	@PostMapping("/import")
	UserViews.ImportResult importLocal(@AuthenticationPrincipal Jwt jwt, @RequestBody Map<String, Object> body) {
		return users.importLocal(me(jwt), body);
	}

	@GetMapping("/export")
	Map<String, Object> export(@AuthenticationPrincipal Jwt jwt) {
		return users.export(me(jwt));
	}

	@PostMapping("/reset-taste")
	ResponseEntity<Void> resetTaste(@AuthenticationPrincipal Jwt jwt) {
		users.resetTaste(me(jwt));
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping
	ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt) {
		users.deleteAccount(me(jwt));
		return ResponseEntity.noContent().build();
	}

	@ExceptionHandler(IllegalArgumentException.class)
	ResponseEntity<Map<String, String>> badRequest(IllegalArgumentException e) {
		return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
	}

	@ExceptionHandler(NoSuchElementException.class)
	ResponseEntity<Map<String, String>> notFound(NoSuchElementException e) {
		return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
	}
}
