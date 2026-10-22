import { Suspense } from "react";
import { TasteView } from "@/components/taste-view";

export const metadata = { title: "Taste · Rolling Now" };

export default function Page() {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <TasteView />
    </Suspense>
  );
}
