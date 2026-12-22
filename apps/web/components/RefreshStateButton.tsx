"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RefreshStateButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className="btn btn-dark refresh-button"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Refreshing" : "Refresh live state"}
    </button>
  );
}
