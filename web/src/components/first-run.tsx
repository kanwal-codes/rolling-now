"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSettings } from "@/lib/settings";

// Sends first-time visitors to onboarding. Reads storage directly so it never acts on the pre-hydration default.
export function FirstRun() {
  const router = useRouter();
  useEffect(() => {
    if (!getSettings().onboarded) router.replace("/welcome");
  }, [router]);
  return null;
}
