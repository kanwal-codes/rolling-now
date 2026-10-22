package com.rollingnow.user;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Where to verify sign-in tokens (Clerk). Without a JWKS URL no token is accepted and /api/me answers 401. */
@ConfigurationProperties("rollingnow.auth")
public record AuthProperties(String jwkSetUri, String issuer) {

	public boolean configured() {
		return jwkSetUri != null && !jwkSetUri.isBlank();
	}
}
