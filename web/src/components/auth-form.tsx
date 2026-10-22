"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signIn, signUp } from "@/app/auth-actions";
import { useAccount } from "@/lib/account";
import { Reel } from "./pill-nav";

const field = "w-full rounded-full bg-white/[0.08] px-5 py-3.5 text-base text-white ring-1 ring-white/15 outline-none placeholder:text-white/40 focus:ring-2 focus:ring-white/70";

/** One form for both: sign-in asks for email and password, sign-up also takes a name. On success the page asks the server who is signed in, then goes home. */
export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const up = mode === "sign-up";
  const router = useRouter();
  const { refresh } = useAccount();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      const res = up ? await signUp({ email, password, name: name.trim() || undefined }) : await signIn({ email, password });
      if (!res.ok) return setError(res.error);
      await refresh();
      router.replace("/");
    });
  };

  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <Link href="/" aria-label="Rolling Now home" className="mb-10 grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
          <Reel className="size-6" />
        </Link>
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
          <input id="auth-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="Email" className={field} />
          <label htmlFor="auth-password" className="sr-only">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={up ? 8 : undefined}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={up ? "new-password" : "current-password"}
            placeholder={up ? "Password (at least 8 characters)" : "Password"}
            className={field}
          />
          <p role="alert" aria-live="polite" className="min-h-6 px-2 text-sm text-white/75">
            {error}
          </p>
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
        <p className="mt-3 text-sm font-light text-white/40">
          <Link href="/" className="hover:text-white/70">
            Continue without an account
          </Link>
        </p>
      </div>
    </main>
  );
}
