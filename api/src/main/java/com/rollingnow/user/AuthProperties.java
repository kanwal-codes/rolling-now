package com.rollingnow.user;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The Supabase project that handles sign-in, e.g. https://abcd.supabase.co. Its signing keys verify every login token. Without it /api/me answers 401. */
@ConfigurationProperties("rollingnow.auth")
public record AuthProperties(String supabaseUrl) {

	public boolean configured() {
		return supabaseUrl != null && supabaseUrl.startsWith("https://");
	}

	public String base() {
		return supabaseUrl.replaceAll("/+$", "");
	}
}
