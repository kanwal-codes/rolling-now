/** Supabase Auth over its REST API, called only from the server. The publishable key is meant to be public; the logins it opens are limited to what the person themselves may do. */
const url = () => process.env.SUPABASE_URL?.replace(/\/+$/, "");
const key = () => process.env.SUPABASE_PUBLISHABLE_KEY;

export const authConfigured = () => !!url() && !!key();

export type Tokens = { access_token: string; refresh_token: string };
export type Outcome<T = object> = ({ ok: true } & T) | { ok: false; error: string };

type Failure = { code?: string; error_code?: string; msg?: string; message?: string; error_description?: string };

const friendly = (f: Failure, fallback: string) => {
  switch (f.error_code ?? f.code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_not_confirmed":
      return "Confirm your email first: check your inbox for the link we sent.";
    case "user_already_exists":
    case "email_exists":
      return "An account with that email already exists. Try signing in.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts right now. Wait a little and try again.";
    case "weak_password":
      return f.msg || "Choose a stronger password (at least 8 characters).";
    case "signup_disabled":
      return "Sign-ups are turned off.";
    default:
      return f.msg || f.message || f.error_description || fallback;
  }
};

async function call(path: string, init: { method?: string; body?: unknown; bearer?: string } = {}): Promise<{ status: number; json: Record<string, unknown> & Failure }> {
  const res = await fetch(`${url()}/auth/v1${path}`, {
    method: init.method ?? "POST",
    headers: { apikey: key()!, "content-type": "application/json", ...(init.bearer ? { authorization: `Bearer ${init.bearer}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  let json: Record<string, unknown> & Failure = {};
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

const tokensOf = (j: Record<string, unknown>): Tokens | null =>
  typeof j.access_token === "string" && typeof j.refresh_token === "string" ? { access_token: j.access_token, refresh_token: j.refresh_token } : null;

const down = { ok: false as const, error: "Could not reach the sign-in service. Try again in a moment." };

/** With email confirmation on (the default) there are no tokens yet: the person must open the link we emailed. */
export async function signUp(email: string, password: string, name?: string): Promise<Outcome<{ tokens: Tokens | null }>> {
  try {
    const { status, json } = await call("/signup", { body: { email, password, data: name ? { name } : {} } });
    if (status >= 400) return { ok: false, error: friendly(json, "Could not create the account.") };
    return { ok: true, tokens: tokensOf(json) };
  } catch {
    return down;
  }
}

export async function signIn(email: string, password: string): Promise<Outcome<{ tokens: Tokens }>> {
  try {
    const { status, json } = await call("/token?grant_type=password", { body: { email, password } });
    const tokens = tokensOf(json);
    if (status >= 400 || !tokens) return { ok: false, error: friendly(json, "Could not sign in.") };
    return { ok: true, tokens };
  } catch {
    return down;
  }
}

/** Fresh tokens; null when Supabase refuses the login; undefined when it could not be asked, which says nothing about the login. */
export async function refresh(refreshToken: string): Promise<Tokens | null | undefined> {
  try {
    const { status, json } = await call("/token?grant_type=refresh_token", { body: { refresh_token: refreshToken } });
    if (status === 429 || status >= 500) return undefined;
    return status < 400 ? tokensOf(json) : null;
  } catch {
    return undefined;
  }
}

export async function logout(accessToken: string): Promise<void> {
  try {
    await call("/logout", { bearer: accessToken });
  } catch {}
}

/** True when the token belongs to a real signed-in user (used before trusting tokens that arrive in a link). */
export async function isValid(accessToken: string): Promise<boolean> {
  try {
    return (await call("/user", { method: "GET", bearer: accessToken })).status === 200;
  } catch {
    return false;
  }
}

/** Sends the confirmation email again. */
export async function resend(email: string): Promise<void> {
  try {
    await call("/resend", { body: { type: "signup", email } });
  } catch {}
}

export async function recover(email: string, redirectTo: string): Promise<void> {
  try {
    await call(`/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { body: { email } });
  } catch {}
}

export async function updatePassword(accessToken: string, password: string): Promise<Outcome> {
  try {
    const { status, json } = await call("/user", { method: "PUT", bearer: accessToken, body: { password } });
    return status < 400 ? { ok: true } : { ok: false, error: friendly(json, "Could not change the password. The link may have expired.") };
  } catch {
    return down;
  }
}
