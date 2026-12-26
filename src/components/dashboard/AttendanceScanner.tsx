"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AvatarInitials, EmptyState, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { cn, currentMonthKey, formatNumber } from "@/lib/utils";

export interface AttendanceGroupOption {
  id: string;
  name: string;
  grade_level: string;
}

interface AttendanceScannerProps {
  groups: AttendanceGroupOption[];
  initialTodayCount: number;
}

interface ScanResponse {
  ok?: boolean;
  error?: string;
  already_recorded?: boolean;
  student?: { id: string; name: string };
  attendance_status?: "present" | "absent" | "late" | "makeup_session";
  is_makeup?: boolean;
  payment?: { month: string; status: "paid" | "partial" | "unpaid"; is_paid: boolean };

}

interface ScanOutcome {
  kind: "paid" | "unpaid" | "error";
  studentId?: string;
  studentName?: string;
  message: string;
  detail?: string;
  at: number;
}

interface RecentScan {
  key: string;
  name: string;
  paid: boolean;
  time: string;
}

const SCANNER_ELEMENT_ID = "attendance-qr-reader";
const DUPLICATE_WINDOW_MS = 3000;

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Cairo",
  }).format(date);
}

export default function AttendanceScanner({
  groups,
  initialTodayCount,
}: AttendanceScannerProps) {
  const [manualCode, setManualCode] = useState("");
  const [groupId, setGroupId] = useState("");
  const [isMakeup, setIsMakeup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const [todayCount, setTodayCount] = useState(initialTodayCount);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);

  const busyRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const groupRef = useRef(groupId);
  const makeupRef = useRef(isMakeup);
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const manualInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    groupRef.current = groupId;
  }, [groupId]);

  useEffect(() => {
    makeupRef.current = isMakeup;
  }, [isMakeup]);

  const submitScan = useCallback(async (rawCode: string) => {
    const code = rawCode.trim();
    if (code.length < 3 || busyRef.current) return;

    const last = lastScanRef.current;
    const now = Date.now();
    if (last && last.code === code && now - last.at < DUPLICATE_WINDOW_MS) return;
    lastScanRef.current = { code, at: now };

    busyRef.current = true;
    setBusy(true);

    try {
      const response = await fetch("/api/attendance/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_code: code,
          ...(groupRef.current ? { group_id: groupRef.current } : {}),
          ...(makeupRef.current ? { is_makeup: true } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as ScanResponse;

      if (!response.ok || !body.student || !body.payment) {
        setOutcome({
          kind: "error",
          message: body.error ?? "مقدرناش نسجّل الحضور. جرّب تاني.",
          at: Date.now(),
        });
        return;
      }

      const paid = body.payment.is_paid;
      const details: string[] = [];
      if (body.already_recorded) details.push("حضوره متسجل النهاردة قبل كده.");
      if (body.is_makeup) details.push("حصة تعويضية.");
      if (!paid && body.payment.status === "partial") details.push("الاشتراك مدفوع جزئيًا.");

      setOutcome({
        kind: paid ? "paid" : "unpaid",
        studentId: body.student.id,
        studentName: body.student.name,
        message: paid ? "حاضر - الاشتراك مدفوع" : "حاضر - لم يسدد اشتراك الشهر",
        detail: details.join(" "),
        at: Date.now(),
      });

      if (!body.already_recorded) {
        setTodayCount((count) => count + 1);
        setRecent((prev) =>
          [
            {
              key: `${body.student?.id}-${Date.now()}`,
              name: body.student?.name ?? "",
              paid,
              time: timeLabel(new Date()),
            },
            ...prev,
          ].slice(0, 8)
        );
      }
    } catch {
      setOutcome({
        kind: "error",
        message: "مفيش اتصال. اتأكد من النت.",
        at: Date.now(),
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
      setManualCode("");
      manualInputRef.current?.focus();
    }
  }, []);

  const stopCamera = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner) {
      try {
        await scanner.stop();
      } catch {
        // الكاميرا متوقفة بالفعل.
      }
      try {
        scanner.clear();
      } catch {
        // لا يوجد عنصر لتنظيفه.
      }
    }
    setCameraOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void submitScan(decodedText);
        },
        () => {
          // أخطاء قراءة الإطارات الفارغة متوقعة ولا تحتاج عرضًا.
        }
      );
      setCameraOn(true);
    } catch {
      scannerRef.current = null;
      setCameraOn(false);
      setCameraError("مقدرناش نفتح الكاميرا. اسمح للمتصفح يستخدمها، أو سجّل الحضور بإيدك.");
    }
  }, [submitScan]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    manualInputRef.current?.focus();
  }, []);

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitScan(manualCode);
  }

  async function handleQuickPay() {
    if (!outcome?.studentId) return;
    setPayingId(outcome.studentId);

    const amountInput = window.prompt("أدخل مبلغ الاشتراك المسدد (بالجنيه):");
    if (amountInput === null) {
      setPayingId(null);
      return;
    }

    const amount = Number(amountInput.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setOutcome({
        ...outcome,
        detail: "المبلغ مش مظبوط. اكتب رقم أكبر من صفر.",
        at: Date.now(),
      });
      setPayingId(null);
      return;
    }

    try {
      const response = await fetch("/api/payments/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: outcome.studentId,
          month: currentMonthKey(),
          amount,
          status: "paid",
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setOutcome({
          ...outcome,
          detail: body.error ?? "مقدرناش نسجّل الدفع.",
          at: Date.now(),
        });
        return;
      }

      setOutcome({
        kind: "paid",
        studentId: outcome.studentId,
        studentName: outcome.studentName,
        message: "حاضر - الاشتراك مدفوع",
        detail: "اتسجل الدفع.",
        at: Date.now(),
      });
      setRecent((prev) =>
        prev.map((item) =>
          item.key.startsWith(`${outcome.studentId}-`) ? { ...item, paid: true } : item
        )
      );
    } catch {
      setOutcome({
        ...outcome,
        detail: "مفيش اتصال وإحنا بنسجّل الدفع. جرّب تاني.",
        at: Date.now(),
      });
    } finally {
      setPayingId(null);
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <SectionCard title="مسح كود الطالب" subtitle="كاميرا الهاتف أو قارئ باركود أو كود يدوي" icon="qr" tone="teal" ariaLabel="مسح كود الطالب" bodyClassName="p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="session-group" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
              المجموعة (اختياري)
            </label>
            <select
              id="session-group"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
            >
              <option value="">مجموعة الطالب الأصلية</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} - {group.grade_level}
                </option>
              ))}
            </select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-[light-dark(#334155,#c3d2ea)] sm:items-end sm:pb-2.5">
            <input
              type="checkbox"
              checked={isMakeup}
              onChange={(e) => setIsMakeup(e.target.checked)}
              className="h-4 w-4 accent-[#1457e6]"
            />
            حصة تعويضية
          </label>
        </div>

        <form onSubmit={handleManualSubmit} className="mt-4 flex gap-2" noValidate>
          <div className="flex-1">
            <label htmlFor="manual-code" className="sr-only">
              كود الطالب
            </label>
            <input
              id="manual-code"
              ref={manualInputRef}
              type="text"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="characters"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-center text-lg tracking-widest"
              placeholder="امسح أو اكتب كود الطالب"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              disabled={busy}
            />
          </div>
          <button type="submit" className="nz-btn nz-sm px-5" disabled={busy || manualCode.trim().length < 3}>
            {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : "تسجيل"}
          </button>
        </form>
        <p className="mt-1.5 text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
          قارئ الباركود يكتب الكود ويضغط Enter تلقائيًا، فاترك المؤشر داخل الخانة.
        </p>

        <div className="mt-5">
          <div
            id={SCANNER_ELEMENT_ID}
            className={cn(
              "overflow-hidden rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#edf1f8,#1b2947)]",
              cameraOn ? "block" : "hidden"
            )}
          />
          <button
            type="button"
            onClick={() => (cameraOn ? void stopCamera() : void startCamera())}
            className="nz-ghost-btn mt-3 w-full"
          >
            {cameraOn ? (
              <>
                <DemoIcon name="cameraOff" size={16} aria-hidden="true" />
                إيقاف الكاميرا
              </>
            ) : (
              <>
                <DemoIcon name="camera" size={16} aria-hidden="true" />
                تشغيل كاميرا الهاتف
              </>
            )}
          </button>
          {cameraError ? (
            <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] mt-3">
              {cameraError}
            </p>
          ) : null}
        </div>
      </SectionCard>

      <section className="space-y-4" aria-label="نتيجة المسح">
        <div
          key={outcome?.at ?? "empty"}
          role="status"
          aria-live="polite"
          className={cn(
            "nz-tcard p-5",
            outcome?.kind === "paid" && "border-[#22a35c] bg-[light-dark(#e6f5ec,#0f2c1c)]",
            outcome?.kind === "unpaid" && "border-[#ef5d7a] bg-[light-dark(#fdeef1,#3a1622)]",
            outcome?.kind === "error" && "border-[#f2a93b] bg-[light-dark(#fdf3e0,#3a2c10)]"
          )}
        >
          {!outcome ? (
            <EmptyState icon="qr" tone="teal" title="ستظهر نتيجة آخر مسح هنا" body="امسح كود طالب وهيبان اسمه وحالة اشتراكه على طول." className="py-6" />
          ) : (
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
                  outcome.kind === "paid" && "bg-[#0a8a74] text-white",
                  outcome.kind === "unpaid" && "bg-[#c22a4a] text-white",
                  outcome.kind === "error" && "bg-[#b45309] text-white"
                )}
              >
                {outcome.kind === "paid" ? (
                  <DemoIcon name="checkCircle" size={26} aria-hidden="true" />
                ) : (
                  <DemoIcon name="alert" size={26} aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                {outcome.studentName ? (
                  <p className="text-xl font-bold text-[light-dark(#0a1e46,#f2f6ff)]">{outcome.studentName}</p>
                ) : null}
                <p
                  className={cn(
                    "text-base font-semibold",
                    outcome.kind === "paid" && "text-[light-dark(#14663a,#7fe3ae)]",
                    outcome.kind === "unpaid" && "text-[light-dark(#b02a45,#ff9db2)]",
                    outcome.kind === "error" && "text-[light-dark(#92600d,#f2c169)]"
                  )}
                >
                  {outcome.message}
                </p>
                {outcome.detail ? (
                  <p className="mt-1 text-sm text-[light-dark(#334155,#c3d2ea)]">{outcome.detail}</p>
                ) : null}
                {outcome.kind === "unpaid" && outcome.studentId ? (
                  <button
                    type="button"
                    onClick={handleQuickPay}
                    disabled={payingId === outcome.studentId}
                    className="nz-btn nz-sm !bg-[#c22a4a] mt-3"
                  >
                    {payingId === outcome.studentId ? (
                      <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <DemoIcon name="wallet" size={16} aria-hidden="true" />
                    )}
                    تسجيل دفع سريع
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <SectionCard
          title="آخر من سُجّل حضورهم"
          icon="calendar"
          tone="blue"
          action={<StatusPill tone="blue" dot={false}>اليوم: {formatNumber(todayCount)}</StatusPill>}
        >
          {recent.length > 0 ? (
            <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
              {recent.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <span className="flex min-w-0 items-center gap-2.5 text-sm font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">
                    <AvatarInitials name={item.name} tone="teal" size={32} />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={item.paid ? "success" : "danger"}>
                      {item.paid ? "مدفوع" : "غير مدفوع"}
                    </StatusPill>
                    <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">{item.time}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="calendar" tone="blue" title="لسه ما اتسجّلش حضور في الجلسة دي" />
          )}
        </SectionCard>
      </section>
    </div>
  );
    }
