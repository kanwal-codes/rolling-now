"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSettings } from "@/lib/settings";
import { useAccount } from "@/lib/account";
import { useSyncStatus } from "./sync-provider";

// Sends first-time visitors to onboarding. Reads storage directly so it never acts on the pre-hydration default.
export function FirstRun() {
  const router = useRouter();
  const account = useAccount();
  const sync = useSyncStatus();
  // Someone signed in on a new browser has already onboarded; wait until their account is loaded before deciding.
  const waiting = account.enabled && (!account.loaded || (account.signedIn && sync !== "ready"));
  useEffect(() => {
    if (!waiting && !getSettings().onboarded) router.replace("/welcome");
  }, [router, waiting]);
  return null;
}
