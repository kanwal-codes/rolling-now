"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { finishPasswordReset, requestPasswordReset } from "@/app/auth-actions";
import { useAccount } from "@/lib/account";
import { field, PasswordField } from "./auth-form";
import { BackButton } from "./back-button";
import { Reel } from "./pill-nav";

const button = "rounded-full bg-white px-7 py-3.5 text-[15px] font-medium text-black transition-opacity disabled:opacity-60";

function Shell({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 py-16">
      <BackButton fallback="/sign-in" escape={false} />
      <div className="w-full max-w-[420px]">
        <Link href="/" aria-label="Rolling Now home" className="mb-10 grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10">
          <Reel className="size-6" />
        </Link>
        <h1 className="text-5xl font-extralight leading-[1.05] tracking-tight">{title}</h1>
        <p className="mt-4 text-base font-light text-white/60">{body}</p>
        {children}
      </div>
    </main>
  );
}

/** Asks for the email and sends the reset link. It says the same thing whether or not there is an account. */
export function ForgotPasswordForm() {
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <Shell title="Check your email" body={`If there is an account for ${email}, we sent a link to choose a new password. It can take a minute to arrive.`}>
        <p className="mt-8 text-[15px] font-light text-white/60">
          <Link href="/sign-in" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
            Back to sign in
          </Link>
        </p>
      </Shell>
    );
  return (
    <Shell title="Reset your password" body="Enter your email and we will send you a link to choose a new one.">
      <form
        className="mt-9 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            await requestPasswordReset(email);
            setSent(true);
          });
        }}
      >
        <label htmlFor="reset-email" className="sr-only">
          Email
        </label>
        <input id="reset-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="Email" className={field} />
        <button type="submit" disabled={pending} className={`${button} mt-3`}>
          {pending ? "One moment..." : "Send the link"}
        </button>
      </form>
    </Shell>
  );
}

const noop = () => () => {};

/** The page the reset email opens. The link carries a short-lived login in the address; with it the person chooses a new password and is signed in. */
export function ResetPasswordForm() {
  const router = useRouter();
  const { refresh } = useAccount();
  const hash = useSyncExternalStore(noop, () => window.location.hash, () => "");
  const link = useMemo(() => {
    const p = new URLSearchParams(hash.slice(1));
    const access = p.get("access_token");
    const refreshToken = p.get("refresh_token");
    return access && refreshToken ? { access, refresh: refreshToken } : null;
  }, [hash]);
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  if (!link)
    return (
      <Shell title="This link has expired" body="Reset links work once and only for a short time. Ask for a new one.">
        <p className="mt-8 text-[15px] font-light text-white/60">
          <Link href="/forgot-password" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
            Send me a new link
          </Link>
        </p>
      </Shell>
    );
  return (
    <Shell title="Choose a new password" body="Pick something you have not used elsewhere. You will be signed in afterwards.">
      <form
        className="mt-9 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          start(async () => {
            const res = await finishPasswordReset(link.access, link.refresh, password);
            if (!res.ok) return setError(res.error);
            await refresh();
            router.replace("/");
          });
        }}
      >
        <PasswordField id="new-password" value={password} onChange={setPassword} autoComplete="new-password" placeholder="New password (at least 8 characters)" minLength={8} />
        <p role="alert" aria-live="polite" className="min-h-6 px-2 text-sm text-white/75">
          {error}
        </p>
        <button type="submit" disabled={pending} className={button}>
          {pending ? "One moment..." : "Save password"}
        </button>
      </form>
    </Shell>
  );
}
