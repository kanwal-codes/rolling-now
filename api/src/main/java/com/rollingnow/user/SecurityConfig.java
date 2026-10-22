package com.rollingnow.user;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Everything is public except /api/me, which needs a valid bearer token. Tokens are signed by this api (HS256) when someone signs up or in. The web app
 * (server side) keeps the token in an HTTP-only cookie and forwards it; the browser never calls this api directly, so there is no CORS and no CSRF.
 * Chat accepts a token too, but works without one.
 */
@Configuration
@ConditionalOnWebApplication // the CLI jobs run without a web server, and then there is nothing to secure
class SecurityConfig {

	@Bean
	SecurityFilterChain chain(HttpSecurity http) throws Exception {
		http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(a -> a.requestMatchers("/api/me", "/api/me/**").authenticated().anyRequest().permitAll())
				.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()));
		return http.build();
	}

	@Bean
	PasswordEncoder passwordEncoder() {
		return new BCryptPasswordEncoder(11);
	}

	private static SecretKey key(AuthProperties auth) {
		return new SecretKeySpec(auth.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
	}

	@Bean
	JwtDecoder jwtDecoder(AuthProperties auth) {
		if (!auth.configured()) {
			return token -> {
				throw new BadJwtException("Accounts are not configured on this server");
			};
		}
		return NimbusJwtDecoder.withSecretKey(key(auth)).macAlgorithm(MacAlgorithm.HS256).build();
	}

	@Bean
	JwtEncoder jwtEncoder(AuthProperties auth) {
		if (!auth.configured()) {
			return params -> {
				throw new IllegalStateException("Accounts are not configured on this server");
			};
		}
		return new NimbusJwtEncoder(new ImmutableSecret<>(key(auth)));
	}
}
