"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { library } from "./library";
import { collections } from "./collections";
import { settings } from "./settings";
import { suspendSync } from "./sync-state";

/** Who is using the app. When sign-in is not configured, {@code enabled} is false and everything stays local to the browser. */
export type Account = {
  enabled: boolean;
  loaded: boolean;
  signedIn: boolean;
  userId?: string;
  name?: string;
  imageUrl?: string;
  signOut: () => void;
};

const Context = createContext<Account>({ enabled: false, loaded: true, signedIn: false, signOut: () => {} });

export const useAccount = () => useContext(Context);

/** Only rendered inside ClerkProvider. */
export function ClerkAccount({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  return (
    <Context
      value={{
        enabled: true,
        loaded: isLoaded,
        signedIn: !!isSignedIn,
        userId: userId ?? undefined,
        name: user?.firstName ?? user?.username ?? undefined,
        imageUrl: user?.imageUrl,
        signOut: () => {
          // The next person on this browser must not see this account's library, and clearing it must not be sent to the server as deletions.
          suspendSync();
          library.reset();
          collections.reset();
          settings.reset();
          settings.finishOnboarding(); // signing out is not a new visitor; do not send them through the welcome tour
          void signOut({ redirectUrl: "/" });
        },
      }}
    >
      {children}
    </Context>
  );
}
