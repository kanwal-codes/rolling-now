package com.rollingnow.user;

import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Everything is public except /api/me, which needs a valid Supabase login token. People sign up and in with Supabase Auth; the web app (server side) keeps
 * the token in an HTTP-only cookie and forwards it here, and we check its signature against the project's published keys. The browser never calls this api
 * directly, so there is no CORS and no CSRF. Chat accepts a token too, but works without one.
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
	JwtDecoder jwtDecoder(AuthProperties auth) {
		if (!auth.configured()) {
			return token -> {
				throw new BadJwtException("Accounts are not configured on this server");
			};
		}
		var decoder = NimbusJwtDecoder.withJwkSetUri(auth.base() + "/auth/v1/.well-known/jwks.json").jwsAlgorithms(a -> {
			a.add(SignatureAlgorithm.ES256);
			a.add(SignatureAlgorithm.RS256);
		}).build();
		OAuth2TokenValidator<Jwt> audience = jwt -> jwt.getAudience() != null && jwt.getAudience().contains("authenticated") ? OAuth2TokenValidatorResult.success()
				: OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Not a signed-in user's token", null));
		decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(List.of(JwtValidators.createDefaultWithIssuer(auth.base() + "/auth/v1"), audience)));
		return decoder;
	}
}
