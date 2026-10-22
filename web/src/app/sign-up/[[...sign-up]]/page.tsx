import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import { StatusPage } from "@/components/status-page";
import { clerkConfigured } from "@/lib/clerk-config";

export const metadata = { title: "Create account · Rolling Now" };

export default function Page() {
  if (!clerkConfigured) return <StatusPage title="Sign-up is not set up here." body="This copy of Rolling Now has no sign-in configured, so everything stays in this browser." />;
  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 py-16">
      <Suspense fallback={null}>
        <SignUp />
      </Suspense>
    </main>
  );
}
