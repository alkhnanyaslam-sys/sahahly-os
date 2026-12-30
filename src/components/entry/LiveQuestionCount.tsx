"use client";

import { useEffect, useState } from "react";
import { NumberTicker } from "@/components/magic/Magic";

/**
 * عدّاد أسئلة البنك على لاندنج الزائر: بيبدأ برقم الخادم الحالي،
 * وبيحدّث نفسه كل دقيقة من `/api/question-count` عشان الرقم
 * يفضل حي أول بأول حتى لو الصفحة فضلت مفتوحة.
 */
export default function LiveQuestionCount({ initial }: { initial: number | null }) {
  const [value, setValue] = useState<number | null>(initial);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await fetch("/api/question-count", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { total?: unknown };
        if (!cancelled && typeof body.total === "number" && body.total > 0) {
          setValue(body.total);
        }
      } catch {
        // الرقم الحالي يفضل ظاهر؛ المحاولة الجاية بعد دقيقة.
      }
    };
    if (initial === null) void refresh();
    const timer = setInterval(refresh, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [initial]);

  if (value === null) return <span className="nz-num">—</span>;
  return <NumberTicker value={value} />;
}
