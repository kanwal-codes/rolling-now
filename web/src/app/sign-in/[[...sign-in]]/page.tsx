import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { StatusPage } from "@/components/status-page";
import { clerkConfigured } from "@/lib/clerk-config";

export const metadata = { title: "Sign in · Rolling Now" };

export default function Page() {
  if (!clerkConfigured) return <StatusPage title="Sign-in is not set up here." body="This copy of Rolling Now has no sign-in configured, so everything stays in this browser." />;
  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 py-16">
      <Suspense fallback={null}>
        <SignIn />
      </Suspense>
    </main>
  );
}
