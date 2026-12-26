"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const RETRY_DELAY_MS = 150_000;

export default function RetryGradingButton({
  submissionId,
  submittedAt,
}: {
  submissionId: string;
  submittedAt: string;
}) {
  const router = useRouter();
  const [retryAvailable, setRetryAvailable] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const submittedAtMs = Date.parse(submittedAt);
    if (!Number.isFinite(submittedAtMs)) return;

    const timeout = window.setTimeout(
      () => setRetryAvailable(true),
      Math.max(0, submittedAtMs + RETRY_DELAY_MS - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [submittedAt]);

  async function retryGrading() {
    setRetrying(true);
    setError(null);

    try {
      const response = await fetch("/api/ai/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submission_id: submissionId }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setError(body.error ?? "مقدرناش نعيد التصحيح. جرّب تاني.");
        setRetrying(false);
        return;
      }

      router.refresh();
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
      setRetrying(false);
    }
  }

  if (!retryAvailable) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[light-dark(#fdf3e0,#3a2c10)] px-2.5 py-1 text-xs font-bold text-[light-dark(#92600d,#f2c169)]" role="status">
        <DemoIcon name="loader" size={13} className="animate-spin" aria-hidden="true" />
        بيتصحح...
      </span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void retryGrading()}
        disabled={retrying}
        className="nz-ghost-btn px-3 py-1.5"
      >
        {retrying ? (
          <DemoIcon name="loader" size={15} className="animate-spin" aria-hidden="true" />
        ) : (
          <DemoIcon name="refresh" size={15} aria-hidden="true" />
        )}
        {retrying ? "بيعيد التصحيح..." : "إعادة المحاولة"}
      </button>
      {error ? (
        <span role="alert" className="max-w-48 text-xs text-danger-700">
          {error}
        </span>
      ) : null}
    </div>
  );
}
