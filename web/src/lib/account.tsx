"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { currentSession, signOut as signOutAction, type SessionInfo } from "@/app/auth-actions";
import { library } from "./library";
import { collections } from "./collections";
import { settings } from "./settings";
import { suspendSync } from "./sync-state";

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
    void currentSession().then((s) => live && setInfo(s));
    return () => {
      live = false;
    };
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
  return <Context value={value}>{children}</Context>;
}
