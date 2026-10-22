package com.rollingnow.user;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Everything is public except /api/me, which needs a valid bearer token. The web app (server side) forwards the signed-in user's token; the
 * browser never calls this api directly, so there is no CORS and no cookie session, and therefore no CSRF.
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
		var decoder = NimbusJwtDecoder.withJwkSetUri(auth.jwkSetUri()).build();
		if (auth.issuer() != null && !auth.issuer().isBlank()) {
			OAuth2TokenValidator<Jwt> validator = new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(auth.issuer()));
			decoder.setJwtValidator(validator);
		}
		return decoder;
	}
}
