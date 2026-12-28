"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { toArabicDigits } from "@/lib/utils";

interface GroupInvite {
  id: string;
  name: string;
  gradeLevel: string;
  invite: { token: string; isOpen: boolean; expiresAt: string | null } | null;
}

/**
 * رابط وQR وكود انضمام لكل مجموعة: الطالب يبعت طلب تقديم من الرابط،
 * والمدرس يوافق أو يرفض من صفحة طلبات الانضمام. المشاركة نسخ/واتساب
 * من حساب المدرس نفسه، مفيش إرسال آلي.
 */
export interface GroupCardMeta {
  id: string;
  name: string;
  count: number;
  time: string;
  /** نسبة حضور النهاردة الحقيقية (لا تقدم منهج وهمي). */
  attPct: number | null;
  color: string;
  soft: string;
}

/**
 * بطاقات مجموعات الديمو حرفيًا (grid g2): أيقونة، اسم، عدد وموعد،
 * حبة «نشطة»، شريط، وأزرار صفحة المجموعة/الحضور/تقييم/تقرير —
 * وبطاقة مشاركة الانضمام (رابط/QR/كود/واتساب) جوه كل بطاقة مجموعة.
 */
export default function GroupInviteLinks({ cards }: { cards: GroupCardMeta[] }) {
  const [groups, setGroups] = useState<GroupInvite[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/groups/invite", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        available?: boolean;
        groups?: GroupInvite[];
        error?: string;
      };
      if (!response.ok || data.available === undefined) {
        setLoadError(data.error || "مقدرناش نقرأ روابط الانضمام. حدّث الصفحة وجرّب تاني.");
        return;
      }
      setAvailable(data.available);
      setGroups(data.groups ?? []);
    } catch {
      setLoadError("مفيش اتصال. حدّث الصفحة وجرّب تاني.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!groups) return;
    let cancelled = false;
    (async () => {
      const QRCode = (await import("qrcode")).default;
      const next: Record<string, string> = {};
      for (const group of groups) {
        if (!group.invite) continue;
        try {
          next[group.id] = await QRCode.toDataURL(
            `${window.location.origin}/join/${group.invite.token}`,
            { width: 280, margin: 2 }
          );
        } catch {
          // QR ما اتعملش لمجموعة: الرابط والكود شغالين عادي.
        }
      }
      if (!cancelled) setQrs(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [groups]);

  async function act(groupId: string, run: () => Promise<Response>, okText: string) {
    setBusyId(groupId);
    setFeedback(null);
    try {
      const response = await run();
      const data = (await response.json().catch(() => ({}))) as {
        available?: boolean;
        error?: string;
        message?: string;
      };
      if (data.available === false) {
        setAvailable(false);
        setFeedback({ kind: "error", text: data.message || "يتفعل بعد تحديث قاعدة البيانات." });
        return;
      }
      if (!response.ok) {
        setFeedback({ kind: "error", text: data.error || "مقدرناش نكمل. جرّب تاني." });
        return;
      }
      await load();
      setFeedback({ kind: "ok", text: okText });
    } catch {
      setFeedback({ kind: "error", text: "مفيش اتصال. جرّب تاني." });
    } finally {
      setBusyId(null);
    }
  }

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setFeedback({ kind: "error", text: "النسخ ما اشتغلش. انسخ يدويًا." });
    }
  }

  if (cards.length === 0) {
    return (
      <section className="nz-tcard" aria-label="المجموعات">
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-[16px]" style={{ background: "var(--nz-violet-soft)", color: "var(--nz-violet-d)" }}>
            <DemoIcon name="layers" size={22} />
          </span>
          <p className="mt-1 text-sm font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">لسه مفيش مجموعات</p>
          <p className="max-w-md text-sm leading-7 text-[light-dark(#5d6d8c,#a9b8d2)]">اعمل أول مجموعة من نموذج الإدارة تحت، وبطاقة مشاركتها برابط وQR هتظهر هنا على طول.</p>
          <a href="#group-name" className="nz-btn nz-violet nz-sm" style={{ marginTop: ".4rem" }}>+ مجموعة جديدة</a>
        </div>
      </section>
    );
  }

  return (
    <div aria-label="بطاقات المجموعات ومشاركتها">
      {loadError ? (
        <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)] mb-3 px-3 py-2 text-sm" role="alert">{loadError}</p>
      ) : null}
      {!available && groups !== null ? (
        <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3ddae,#6b5218)] bg-[light-dark(#fff8ec,#2a2110)] text-[light-dark(#92600d,#f2c169)] mb-3 px-3 py-2 text-sm" role="status">
          روابط الانضمام تتفعل بعد تحديث قاعدة البيانات. بطاقات المجموعات وباقي الصفحة شغالة عادي.
        </p>
      ) : null}
      <div className="nz-g2">
        {cards.map((card) => {
          const group = groups?.find((g) => g.id === card.id) ?? null;
          const link = group?.invite
            ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${group.invite.token}`
            : null;
          const shareText = link
            ? `سجّل في مجموعة ${card.name} على نظملي من الرابط ده: ${link} (كود الانضمام: ${group!.invite!.token})`
            : "";
          return (
            <section key={card.id} className="nz-tcard">
              <div style={{ display: "flex", gap: ".8rem", alignItems: "center" }}>
                <span style={{ background: card.soft, color: card.color, width: 48, height: 48, borderRadius: 14, display: "grid", placeItems: "center", flex: "none" }}>
                  <DemoIcon name="users" size={24} />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate">{card.name}</h3>
                  <p className="nz-card-sub">
                    {toArabicDigits(card.count)} طالب{card.time ? ` • ${card.time}` : ""}
                  </p>
                </div>
                <span className="nz-pill2 teal" style={{ marginInlineStart: "auto" }}>نشطة</span>
              </div>
              <div style={{ marginTop: "1rem" }}>
                <div className="nz-bar"><i style={{ width: `${card.attPct ?? 0}%`, background: card.color }} /></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".82rem", color: "var(--nz-muted)", marginTop: ".4rem" }}>
                  <span>حضور النهاردة</span>
                  <b>{card.attPct === null ? "لسه ما اتسجلش" : `${toArabicDigits(card.attPct)}٪`}</b>
                </div>
              </div>
              <div style={{ display: "flex", gap: ".5rem", marginTop: "1rem", flexWrap: "wrap" }}>
                <a href="#group-name" className="nz-btn nz-violet nz-sm">صفحة المجموعة وتعديلها</a>
                <Link href="/dashboard/attendance" className="nz-ghost-btn">الحضور</Link>
                <Link href="/dashboard/assessments" className="nz-ghost-btn">تقييم</Link>
                <Link href="/dashboard/reports" className="nz-ghost-btn">تقرير المجموعة</Link>
              </div>

              {/* بطاقة مشاركة الانضمام جوه بطاقة المجموعة نفسها */}
              <div style={{ marginTop: "1rem", borderTop: "1px solid var(--nz-line2)", paddingTop: "1rem" }}>
                <p style={{ display: "flex", alignItems: "center", gap: ".45rem", fontWeight: 800, fontSize: ".92rem" }}>
                  <DemoIcon name="link" size={17} /> شارك المجموعة مع طلابك
                  {group?.invite ? (
                    <span className={`nz-pill2 ${group.invite.isOpen ? "green" : "grey"}`} style={{ marginInlineStart: "auto" }}>
                      {group.invite.isOpen ? "التقديم مفتوح" : "التقديم مقفول"}
                    </span>
                  ) : null}
                </p>
                {groups === null && !loadError ? (
                  <p className="mt-2 inline-flex items-center gap-2 text-sm text-[light-dark(#5d6d8c,#a9b8d2)]" role="status">
                    <DemoIcon name="loader" size={15} className="animate-spin" aria-hidden="true" /> بنقرأ رابط الانضمام...
                  </p>
                ) : group?.invite && link ? (
                  <div className="mt-3 flex flex-wrap items-start gap-4">
                    {qrs[card.id] ? (
                      <figure className="space-y-2 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] p-2.5 text-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrs[card.id]} alt={`QR انضمام مجموعة ${card.name}`} width={120} height={120} loading="lazy" decoding="async" className="rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] nz-qr-white p-2" />
                        <a href={qrs[card.id]} download={`nazemly-join-${group.invite.token}.png`} className="nz-ghost-btn min-h-11 px-3">
                          <DemoIcon name="download" size={15} /> نزّل QR
                        </a>
                      </figure>
                    ) : null}
                    <div className="min-w-56 flex-1 space-y-2.5">
                      <code dir="ltr" className="block truncate rounded-[12px] bg-[light-dark(#edf1f8,#1b2947)] px-3 py-2 text-sm text-[light-dark(#334155,#c3d2ea)]">{link}</code>
                      <p className="text-sm text-[light-dark(#334155,#c3d2ea)]">
                        كود الانضمام:{" "}
                        <code dir="ltr" className="rounded bg-[light-dark(#edf1f8,#1b2947)] px-2 py-0.5 font-extrabold tracking-wider text-[light-dark(#0a1e46,#f2f6ff)]">{group.invite.token}</code>
                      </p>
                      <p className="text-sm leading-6 text-[light-dark(#5d6d8c,#a9b8d2)]">
                        {group.invite.expiresAt
                          ? `الرابط ده صالح لحد ${new Date(group.invite.expiresAt).toLocaleDateString("ar-EG")}، وبعدها هيقف لوحده وتعمل رابط جديد.`
                          : "ده رابط قديم من غير تاريخ انتهاء. لو جدّدته، الرابط الجديد هيكون صالح ٩٠ يوم وكل الروابط القديمة هتبطل فورًا."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="nz-ghost-btn min-h-11 px-3" onClick={() => copy(`link-${card.id}`, link)}>
                          <DemoIcon name="link" size={15} /> {copied === `link-${card.id}` ? "اتنسخ" : "انسخ الرابط"}
                        </button>
                        <button type="button" className="nz-ghost-btn min-h-11 px-3" onClick={() => copy(`code-${card.id}`, group.invite!.token)}>
                          <DemoIcon name="doc" size={15} /> {copied === `code-${card.id}` ? "اتنسخ" : "انسخ الكود"}
                        </button>
                        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className="nz-btn nz-teal nz-sm min-h-11 px-3.5">
                          <DemoIcon name="send" size={15} /> شارك على واتساب
                        </a>
                        <button
                          type="button"
                          className="nz-ghost-btn min-h-11 px-3"
                          disabled={busyId === card.id}
                          onClick={() =>
                            act(
                              card.id,
                              () =>
                                fetch("/api/groups/invite", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ group_id: card.id, is_open: !group.invite!.isOpen }),
                                }),
                              group.invite!.isOpen ? "قفلنا التقديم على المجموعة." : "فتحنا التقديم على المجموعة."
                            )
                          }
                        >
                          {group.invite.isOpen ? "اقفل التقديم" : "افتح التقديم"}
                        </button>
                        <button
                          type="button"
                          className="nz-ghost-btn min-h-11 px-3"
                          disabled={busyId === card.id}
                          onClick={() => {
                            if (
                              !window.confirm(
                                "تجديد الرابط هيبطل كل الروابط وأكواد QR القديمة للمجموعة دي فورًا، وأي طالب معاه الرابط القديم مش هيقدر يقدّم بيه. الرابط الجديد هيكون صالح ٩٠ يوم. أكمل التجديد؟"
                              )
                            ) {
                              return;
                            }
                            void act(
                              card.id,
                              () =>
                                fetch("/api/groups/invite", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ group_id: card.id }),
                                }),
                              "اتعمل رابط جديد صالح ٩٠ يوم، وكل الروابط القديمة بطلت تشتغل."
                            );
                          }}
                        >
                          <DemoIcon name="refresh" size={15} /> رابط جديد
                        </button>
                      </div>
                    </div>
                  </div>
                ) : available ? (
                  <button
                    type="button"
                    className="nz-btn nz-violet nz-sm"
                    style={{ marginTop: ".7rem" }}
                    disabled={busyId === card.id}
                    onClick={() =>
                      act(
                        card.id,
                        () =>
                          fetch("/api/groups/invite", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ group_id: card.id }),
                          }),
                        "اتعمل رابط انضمام للمجموعة."
                      )
                    }
                  >
                    <DemoIcon name="link" size={15} /> {busyId === card.id ? "بيتعمل..." : "اعمل رابط انضمام"}
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
      {feedback ? (
        <p className={`${feedback.kind === "ok" ? "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]" : "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"} mt-4 px-3 py-2 text-sm`} role={feedback.kind === "ok" ? "status" : "alert"}>
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
