"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { adoptSession, currentSession, signOut as signOutAction, type SessionInfo } from "@/app/auth-actions";
import { gate } from "./gate";
import { library } from "./library";
import { collections } from "./collections";
import { settings } from "./settings";
import { suspendSync } from "./sync-state";
import { SignInPrompt } from "@/components/sign-in-prompt";

/** Who is using the app. When accounts are not available, {@code enabled} is false and everything stays local to the browser. */
export type Account = {
  enabled: boolean;
  loaded: boolean;
  signedIn: boolean;
  userId?: string;
  name?: string;
  email?: string;
  imageUrl?: string;
  signOut: () => void;
  /** Ask the server again who is signed in, e.g. right after signing in or up. */
  refresh: () => Promise<void>;
};

const Context = createContext<Account>({ enabled: false, loaded: true, signedIn: false, signOut: () => {}, refresh: async () => {} });

export const useAccount = () => useContext(Context);

export function AccountProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [info, setInfo] = useState<SessionInfo | null>(null);

  const refresh = useCallback(async () => setInfo(await currentSession()), []);
  useEffect(() => {
    let live = true;
    const hash = window.location.hash;
    const link = hash.includes("access_token=") ? new URLSearchParams(hash.slice(1)) : null;
    const access = link?.get("access_token");
    const refresh = link?.get("refresh_token");
    if (access && refresh && link?.get("type") === "recovery") {
      if (window.location.pathname !== "/reset-password") router.replace(`/reset-password${hash}`); // the reset email lands on any page; send it where the form is
    } else if (access && refresh) {
      // the confirmation email's link: keep the login it carries, so confirming an account also signs the person in
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      void adoptSession(access, refresh).then(() => currentSession()).then((s) => live && setInfo(s));
      return () => {
        live = false;
      };
    }
    void currentSession().then((s) => live && setInfo(s));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on load
  }, []);

  const signOut = useCallback(() => {
    // The next person on this browser must not see this account's library, and clearing it must not be sent to the server as deletions.
    suspendSync();
    library.reset();
    collections.reset();
    settings.reset();
    settings.finishOnboarding(); // signing out is not a new visitor; do not send them through the welcome tour
    void signOutAction().then(() => {
      setInfo({ enabled: true, signedIn: false });
      router.replace("/");
    });
  }, [router]);

  const value = useMemo<Account>(
    () => ({ enabled: !!info?.enabled, loaded: info !== null, signedIn: !!info?.signedIn, userId: info?.id, name: info?.name, email: info?.email, signOut, refresh }),
    [info, signOut, refresh],
  );
  // Until we know who is signed in nothing is blocked; after that, only a signed-in person (or a copy without accounts) may save and rate.
  useEffect(() => gate.set(!value.enabled || !value.loaded || value.signedIn), [value.enabled, value.loaded, value.signedIn]);
  return (
    <Context value={value}>
      {children}
      <SignInPrompt />
    </Context>
  );
}
