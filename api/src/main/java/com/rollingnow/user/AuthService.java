package com.rollingnow.user;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Creating accounts and checking passwords. Passwords are stored only as bcrypt hashes; the login token carries the user's id, never the email. */
@Service
public class AuthService {

	public record Account(UUID id, String email, String name) {
	}

	static final Duration SESSION = Duration.ofDays(30);
	private static final String EMAIL = "^[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}$";

	private final JdbcClient db;
	private final PasswordEncoder encoder;
	private final JwtEncoder jwt;
	private final AuthProperties auth;
	private final String dummyHash;

	public AuthService(JdbcClient db, PasswordEncoder encoder, JwtEncoder jwt, AuthProperties auth) {
		this.db = db;
		this.encoder = encoder;
		this.jwt = jwt;
		this.auth = auth;
		this.dummyHash = encoder.encode("not-a-real-password"); // checked when the email is unknown, so timing does not reveal which emails have accounts
	}

	public boolean enabled() {
		return auth.configured();
	}

	public Account register(String email, String password, String name) {
		String e = email == null ? "" : email.trim().toLowerCase();
		if (e.length() > 254 || !e.matches(EMAIL)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid email address.");
		}
		if (password == null || password.length() < 8 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use a password of 8 to 72 characters.");
		}
		String n = name == null ? null : name.trim();
		if (n != null && n.length() > 30) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Your name can be at most 30 characters.");
		}
		try {
			var id = db.sql("insert into app_user (email, password_hash, display_name) values (:e, :h, :n) returning id").param("e", e).param("h", encoder.encode(password))
					.param("n", n == null || n.isEmpty() ? null : n).query(UUID.class).single();
			return new Account(id, e, n);
		}
		catch (DuplicateKeyException dup) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists. Try signing in.");
		}
	}

	/** The account when the email and password match, empty otherwise. */
	public Optional<Account> login(String email, String password) {
		String e = email == null ? "" : email.trim().toLowerCase();
		var row = db.sql("select id, email, display_name, password_hash from app_user where lower(email) = :e").param("e", e)
				.query((rs, i) -> new Object[] { rs.getObject("id", UUID.class), rs.getString("email"), rs.getString("display_name"), rs.getString("password_hash") }).optional();
		String hash = row.map(r -> (String) r[3]).orElse(dummyHash);
		boolean ok = password != null && password.length() <= 200 && encoder.matches(password, hash == null ? dummyHash : hash);
		if (!ok || row.isEmpty()) {
			return Optional.empty();
		}
		var r = row.get();
		return Optional.of(new Account((UUID) r[0], (String) r[1], (String) r[2]));
	}

	public Optional<Account> find(UUID id) {
		return db.sql("select id, email, display_name from app_user where id = :u").param("u", id).query((rs, i) -> new Account(rs.getObject("id", UUID.class), rs.getString("email"), rs.getString("display_name")))
				.optional();
	}

	/** A signed token for this account, good for 30 days. */
	public String token(UUID id) {
		var now = Instant.now();
		var claims = JwtClaimsSet.builder().issuer("rolling-now").subject(id.toString()).issuedAt(now).expiresAt(now.plus(SESSION)).build();
		return jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
	}
}
