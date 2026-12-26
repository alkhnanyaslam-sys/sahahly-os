"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DemoIcon, DemoSpinner } from "@/components/DemoIcon";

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
    <div className="warn-strip" style={{ marginBottom: "1rem" }} role="status">
      <p>
        إنت مسجّل الآن بحساب <span dir="ltr" className="font-latin">{email}</span>، والحساب ده مش حساب
        مدرس أو مساعد. دي صفحة دخول المدرس.
      </p>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={busy}
        className="btn line block" style={{ marginTop: ".7rem" }}
      >
        {busy ? <DemoSpinner size={15} /> : <DemoIcon name="logout" size={15} />}
        اخرج من الحساب الحالي
      </button>
    </div>
  );
}
