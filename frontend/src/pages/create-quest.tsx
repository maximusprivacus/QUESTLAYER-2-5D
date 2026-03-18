"use client";

import { useRouter } from "next/router";
import { useEffect } from "react";

export default function CreateQuestPage() {
  const router = useRouter();
  useEffect(() => {
    void router.replace("/?open=create");
  }, [router]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-[color:var(--quest-app-bg)] text-sm text-[color:var(--quest-muted)]">
      …
    </div>
  );
}
