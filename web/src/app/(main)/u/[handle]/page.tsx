import { Suspense } from "react";
import { UserProfileView } from "@/components/user-profile";

export const metadata = { title: "Profile · Rolling Now", robots: { index: false } };

async function Body({ params }: { params: Promise<{ handle: string }> }) {
  return <UserProfileView handle={(await params).handle} />;
}

export default function Page({ params }: PageProps<"/u/[handle]">) {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <Body params={params} />
    </Suspense>
  );
}
