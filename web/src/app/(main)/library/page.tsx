import { Suspense } from "react";
import { LibraryView } from "@/components/library-view";

export const metadata = { title: "Library · Rolling Now" };

type Props = { searchParams: Promise<{ tab?: string | string[] }> };

/** "?tab=lists" opens on the lists, for the links on your profile. */
async function Library({ searchParams }: Props) {
  return <LibraryView start={(await searchParams).tab === "lists" ? "lists" : "watchlist"} />;
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<LibraryView />}>
      <Library {...props} />
    </Suspense>
  );
}
