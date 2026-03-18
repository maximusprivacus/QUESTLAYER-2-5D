"use client";

import { useRouter } from "next/router";
import { useEffect } from "react";

/** Chat lives in main map shell (dock). Legacy /messages URL opens it there. */
export default function MessagesPage() {
  const router = useRouter();

  useEffect(() => {
    void router.replace("/?open=messages");
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[color:var(--quest-app-bg)] text-[color:var(--quest-muted)]">
      Opening chat…
    </div>
  );
}
