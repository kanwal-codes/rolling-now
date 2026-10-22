"use client";

import { useEffect } from "react";
import { StatusLink, StatusPage, statusButton } from "@/components/status-page";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage title="Something slipped on our side." body="The page failed to load. It is usually brief, so trying again often works.">
      <button type="button" onClick={() => retry()} className={statusButton.primary}>
        Try again
      </button>
      <StatusLink href="/" quiet>
        Back to Discover
      </StatusLink>
    </StatusPage>
  );
}
