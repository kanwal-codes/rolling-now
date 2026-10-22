"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useAuth, useClerk, useUser } from "@clerk/nextjs";

/** Who is using the app. When sign-in is not configured, {@code enabled} is false and everything stays local to the browser. */
export type Account = {
  enabled: boolean;
  loaded: boolean;
  signedIn: boolean;
  name?: string;
  imageUrl?: string;
  signOut: () => void;
};

const Context = createContext<Account>({ enabled: false, loaded: true, signedIn: false, signOut: () => {} });

export const useAccount = () => useContext(Context);

/** Only rendered inside ClerkProvider. */
export function ClerkAccount({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  return (
    <Context
      value={{
        enabled: true,
        loaded: isLoaded,
        signedIn: !!isSignedIn,
        name: user?.firstName ?? user?.username ?? undefined,
        imageUrl: user?.imageUrl,
        signOut: () => void signOut({ redirectUrl: "/" }),
      }}
    >
      {children}
    </Context>
  );
}
