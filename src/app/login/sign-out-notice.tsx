"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/** جلسة قائمة لحساب غير مدرس: نوضّح ونعطي مخرجًا بدل ما نلفّ المستخدم. */
export default function SignOutNotice({ email }: { email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await createClient().auth.signOut({ scope: "local" });
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-card border border-warning-100 bg-warning-50 p-4 text-sm leading-7 text-warning-700" role="status">
      <p>
        إنت مسجّل الآن بحساب <span dir="ltr" className="font-latin">{email}</span>، والحساب ده مش حساب
        مدرس أو مساعد. دي صفحة دخول المدرس.
      </p>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={busy}
        className="btn-secondary mt-3 w-full"
      >
        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LogOut size={15} aria-hidden="true" />}
        اخرج من الحساب الحالي
      </button>
    </div>
  );
}
