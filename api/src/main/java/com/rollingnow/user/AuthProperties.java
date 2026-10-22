package com.rollingnow.user;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The secret that signs login tokens (at least 32 characters). Without one, sign-up and sign-in answer 503 and /api/me answers 401. */
@ConfigurationProperties("rollingnow.auth")
public record AuthProperties(String secret) {

	public boolean configured() {
		return secret != null && secret.length() >= 32;
	}
}
