package com.rollingnow.web;

import com.rollingnow.user.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Sign up and sign in. Both answer with a token and the account; the web app puts the token in an HTTP-only cookie. */
@RestController
@RequestMapping("/api/auth")
class AuthController {

	record Credentials(String email, String password, String name) {
	}

	private final AuthService auth;
	private final com.rollingnow.user.AttemptGate gate;

	AuthController(AuthService auth, com.rollingnow.user.AttemptGate gate) {
		this.auth = auth;
		this.gate = gate;
	}

	@PostMapping("/register")
	Map<String, Object> register(@RequestBody Credentials body, HttpServletRequest http) {
		requireEnabled();
		gate.beforeRegister(ip(http));
		var account = auth.register(body.email(), body.password(), body.name());
		return result(account);
	}

	@PostMapping("/login")
	Map<String, Object> login(@RequestBody Credentials body, HttpServletRequest http) {
		requireEnabled();
		String key = ip(http) + "|" + (body.email() == null ? "" : body.email().trim().toLowerCase());
		gate.beforeLogin(key);
		var account = auth.login(body.email(), body.password());
		if (account.isEmpty()) {
			gate.failedLogin(key);
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong email or password.");
		}
		gate.succeeded(key);
		return result(account.get());
	}

	private Map<String, Object> result(AuthService.Account a) {
		return Map.of("token", auth.token(a.id()), "user", user(a));
	}

	static Map<String, Object> user(AuthService.Account a) {
		var m = new java.util.LinkedHashMap<String, Object>();
		m.put("id", a.id().toString());
		m.put("email", a.email());
		m.put("name", a.name());
		return m;
	}

	private void requireEnabled() {
		if (!auth.enabled()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Accounts are not set up on this server.");
		}
	}

	/** ponytail: trusts X-Forwarded-For, which is right only behind our own proxy. A spoofed header only helps someone get around the guess limit for their own attempts. */
	private static String ip(HttpServletRequest http) {
		String forwarded = http.getHeader("X-Forwarded-For");
		return forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : http.getRemoteAddr();
	}
}
