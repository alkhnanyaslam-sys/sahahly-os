"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell from "@/components/AuthShell";

/**
 * ردّ دخول Google للطالب: اختيار الحساب في Google وبس — تبادل
 * كود OAuth بجلسة Supabase ثم على طول: ملف مكتمل يدخل لوحته،
 * وحساب جديد يكمّل التأهيل الدراسي فقط. بلا كود تحقق ولا كلمة سر.
 */
function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const oauthError =
          searchParams.get("error_description") ?? searchParams.get("error");
        if (oauthError) {
          throw new Error(
            "دخول Google ما كمّلش. لو المزوّد لسه مش مفعّل على المنصة، ادخل ببريدك وكلمة السر."
          );
        }
        const supabase = createClient();
        const authCode = searchParams.get("code");
        if (authCode) {
          const { error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(authCode);
          if (exchangeError) {
            throw new Error("رابط دخول Google انتهى أو اتستخدم. جرّب تدخل تاني.");
          }
        }
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("مفيش جلسة Google قائمة. سجّل دخول من صفحة الدخول.");
        }
        const profileResponse = await fetch("/api/student/profile", {
          signal: AbortSignal.timeout(20_000),
        });
        const profile = (await profileResponse.json().catch(() => ({}))) as {
          complete?: boolean;
        };
        router.replace(profile.complete ? "/student" : "/student/onboarding");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "مقدرناش نكمّل دخول Google.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthShell audience="student" step={1} bubble="أهلًا بيك! بنفتح منصتك على طول.">
      {error ? (
        <div>
          <p role="alert" className="warn-strip">
            {error}
          </p>
          <div className="ob-nav">
            <Link href="/student/login" className="btn">
              الدخول بالبريد
            </Link>
            <Link href="/student/signup" className="btn line">
              اعمل حساب طالب
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ padding: "2rem 0", textAlign: "center" }} role="status" aria-live="polite">
          <Loader2 size={28} className="animate-spin" aria-hidden="true" />
          <p className="small muted" style={{ marginTop: ".7rem" }}>
            بنكمّل دخول Google وبنفتح منصتك…
          </p>
        </div>
      )}
    </AuthShell>
  );
}

export default function StudentGoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="nz-auth" aria-busy="true">
          <div className="ob-bg">
            <div className="ob-wrap" style={{ textAlign: "center", paddingTop: "4rem" }}>
              <Loader2 size={28} className="animate-spin" aria-hidden="true" />
              <span className="sr-only">بيحمّل…</span>
            </div>
          </div>
        </main>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
