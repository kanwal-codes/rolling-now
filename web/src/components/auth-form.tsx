"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";
import { resendConfirmation, signIn, signUp } from "@/app/auth-actions";
import { useAccount } from "@/lib/account";
import { BackButton } from "./back-button";
import { Reel } from "./pill-nav";

export const field = "w-full rounded-full bg-white/[0.08] px-5 py-3.5 text-base text-white ring-1 ring-white/15 outline-none placeholder:text-white/40 focus:ring-2 focus:ring-white/70";

/** A password box with a show and hide toggle, so a typo is easy to catch. */
export function PasswordField({ id, value, onChange, autoComplete, placeholder, minLength }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; placeholder: string; minLength?: number }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input id={id} type={shown ? "text" : "password"} required minLength={minLength} maxLength={72} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} className={`${field} pr-14`} />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-white/55 hover:text-white">
        {shown ? <EyeSlash size={20} /> : <Eye size={20} />}
      </button>
    </div>
  );
}

/** One form for both: sign-in asks for email and password, sign-up also takes a name. On success the page asks the server who is signed in, then goes home. */
export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const up = mode === "sign-up";
  const router = useRouter();
  const { refresh, signedIn } = useAccount();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(false); // the account exists but its email still has to be confirmed
  const [resent, setResent] = useState(false);
  const unconfirmed = error.startsWith("Confirm your email");

  // Someone who is already signed in has no use for these screens.
  useEffect(() => {
    if (signedIn) router.replace("/");
  }, [signedIn, router]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      const res = up ? await signUp({ email, password, name: name.trim() || undefined }) : await signIn({ email, password });
      if (!res.ok) return setError(res.error);
      if (res.confirm) return setConfirm(true);
      await refresh();
      router.replace("/");
    });
  };

  const resend = () =>
    start(async () => {
      await resendConfirmation(email);
      setResent(true);
    });

  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 py-16">
      <BackButton escape={false} />
      <div className="w-full max-w-[420px]">
        <Link href="/" aria-label="Rolling Now home" className="mb-10 grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
          <Reel className="size-6" />
        </Link>

        {confirm ? (
          <>
            <h1 className="text-5xl font-extralight leading-[1.05] tracking-tight">Check your email</h1>
            <p className="mt-4 text-base font-light text-white/60">
              We sent a link to <span className="text-white">{email}</span>. Open it to confirm your account and you will be signed in. It can take a minute to arrive; check your spam folder too.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button type="button" onClick={resend} disabled={pending || resent} className="rounded-full px-6 py-3 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10 disabled:opacity-60">
                {resent ? "Sent again" : pending ? "One moment..." : "Send it again"}
              </button>
              <button type="button" onClick={() => setConfirm(false)} className="text-[15px] font-light text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
                Use a different email
              </button>
            </div>
            <p className="mt-8 text-[15px] font-light text-white/60">
              <Link href="/" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
                Back to Rolling Now
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1 className="text-5xl font-extralight leading-[1.05] tracking-tight">{up ? "Create your account" : "Welcome back"}</h1>
            <p className="mt-4 text-base font-light text-white/60">{up ? "Keep your watchlist and taste on every device, and get picks that learn from you." : "Sign in to get your library and picks back."}</p>

            <form onSubmit={submit} className="mt-9 flex flex-col gap-3">
              {up && (
                <>
                  <label htmlFor="auth-name" className="sr-only">
                    Your name
                  </label>
                  <input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="given-name" placeholder="Your name (optional)" className={field} />
                </>
              )}
              <label htmlFor="auth-email" className="sr-only">
                Email
              </label>
              <input id="auth-email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="Email" className={field} />
              <PasswordField id="auth-password" value={password} onChange={setPassword} autoComplete={up ? "new-password" : "current-password"} placeholder={up ? "Password (at least 8 characters)" : "Password"} minLength={up ? 8 : undefined} />
              <div role="alert" aria-live="polite" className="min-h-6 px-2 text-sm text-white/75">
                {error}
                {unconfirmed && (
                  <>
                    {" "}
                    <button type="button" onClick={resend} disabled={pending || resent} className="text-white underline decoration-white/30 underline-offset-4 disabled:opacity-60">
                      {resent ? "Sent again" : "Send it again"}
                    </button>
                  </>
                )}
              </div>
              <button type="submit" disabled={pending} className="rounded-full bg-white px-7 py-3.5 text-[15px] font-medium text-black transition-opacity disabled:opacity-60">
                {pending ? "One moment..." : up ? "Create account" : "Sign in"}
              </button>
            </form>

            <p className="mt-8 text-[15px] font-light text-white/60">
              {up ? "Already have an account? " : "New here? "}
              <Link href={up ? "/sign-in" : "/sign-up"} className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
                {up ? "Sign in" : "Create one"}
              </Link>
            </p>
            {!up && (
              <p className="mt-3 text-sm font-light text-white/50">
                <Link href="/forgot-password" className="hover:text-white/80">
                  Forgot your password?
                </Link>
              </p>
            )}
            <p className="mt-3 text-sm font-light text-white/40">
              <Link href="/" className="hover:text-white/70">
                Continue without an account
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
