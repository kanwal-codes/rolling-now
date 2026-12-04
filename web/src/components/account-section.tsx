"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { changePassword, deleteAccount } from "@/app/auth-actions";
import { useAccount } from "@/lib/account";
import { toast } from "@/lib/toast";
import { PasswordField } from "./auth-form";

const btn = "rounded-full px-6 py-2.5 text-[15px] text-white/85 ring-1 ring-white/20 transition-colors hover:bg-white/10";

/** Change the password: asks for the current one, then the new one. */
function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={btn}>
        Change password
      </button>
    );
  return (
    <form
      className="flex w-[320px] max-w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        start(async () => {
          const res = await changePassword(current, next);
          if (!res.ok) return setMessage({ ok: false, text: res.error });
          setMessage({ ok: true, text: "Password changed." });
          setCurrent("");
          setNext("");
          setOpen(false);
        });
      }}
    >
      <PasswordField id="current-password" value={current} onChange={setCurrent} autoComplete="current-password" placeholder="Current password" />
      <PasswordField id="change-password" value={next} onChange={setNext} autoComplete="new-password" placeholder="New password (at least 8 characters)" minLength={8} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full bg-white px-6 py-2.5 text-[15px] font-medium text-black disabled:opacity-60">
          {pending ? "One moment..." : "Save password"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={btn}>
          Cancel
        </button>
      </div>
      <p role="alert" aria-live="polite" className="min-h-5 text-sm text-white/75">
        {message && !message.ok ? message.text : ""}
      </p>
    </form>
  );
}

/** Deleting the account: a second step that says what goes, and asks for the password. */
export function DeleteAccount() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={btn}>
        Delete my account
      </button>
    );
  return (
    <form
      className="flex w-[320px] max-w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await deleteAccount(password).catch(() => ({ ok: false as const, error: "Could not reach Rolling Now. Try again in a moment." }));
          if (!res.ok) return setError(res.error);
          toast({ key: "account-deleted", text: "Your account was deleted." });
          account.signOut(); // clears this browser's copy and goes home
        });
      }}
    >
      <PasswordField id="delete-password" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Your password" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-full bg-white px-6 py-2.5 text-[15px] font-medium text-black disabled:opacity-60">
          {pending ? "Deleting..." : "Delete for good"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setPassword("");
            setError("");
          }}
          className={btn}
        >
          Cancel
        </button>
      </div>
      <p role="alert" aria-live="polite" className="min-h-5 text-sm text-white/75">
        {error}
      </p>
    </form>
  );
}

/** The Account part of Settings: who you are signed in as, your password, and signing out. Without accounts configured it says nothing. */
export function AccountRows({ Row }: { Row: React.ComponentType<{ label: string; hint?: string; children: React.ReactNode }> }) {
  const account = useAccount();
  if (!account.enabled || !account.loaded) return null;
  if (!account.signedIn)
    return (
      <Row label="Sign in" hint="Keep your library, lists and taste on every device, and get picks that learn from you.">
        <div className="flex gap-2">
          <Link href="/sign-in" className="rounded-full bg-white px-6 py-2.5 text-[15px] font-medium text-black">
            Sign in
          </Link>
          <Link href="/sign-up" className={btn}>
            Create account
          </Link>
        </div>
      </Row>
    );
  return (
    <>
      <Row label="Email" hint="The address you sign in with.">
        <p className="text-[15px] text-white/80">{account.email}</p>
      </Row>
      <Row label="Password" hint="You will be asked for your current password first.">
        <ChangePassword />
      </Row>
      <Row label="Sign out" hint="Signs you out on this device and clears your library from it. Your account keeps everything.">
        <button type="button" onClick={account.signOut} className={btn}>
          Sign out
        </button>
      </Row>
    </>
  );
}
