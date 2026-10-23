"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSettings } from "@/lib/settings";
import { useAccount } from "@/lib/account";
import { useSyncStatus } from "./sync-provider";

/**
 * Sends someone to the welcome questions once, and only if they have never answered them.
 * Where accounts exist, that is a signed-in person whose account says they have not been through it: it waits until we know who is signed in and their account is loaded,
 * so a returning person on a new browser is never asked again, and a visitor who has not signed in is not interrupted. Without accounts, it is the first visit on this browser.
 * Reads storage directly so it never acts on the pre-hydration default.
 */
export function FirstRun() {
  const router = useRouter();
  const account = useAccount();
  const sync = useSyncStatus();
  useEffect(() => {
    if (!account.loaded) return;
    if (account.enabled && (!account.signedIn || sync !== "ready")) return;
    if (!getSettings().onboarded) router.replace("/welcome");
  }, [router, account.loaded, account.enabled, account.signedIn, sync]);
  return null;
}
