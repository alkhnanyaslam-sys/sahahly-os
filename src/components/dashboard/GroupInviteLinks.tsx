"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Download, Link2, Loader2, MessageCircle, RefreshCw } from "lucide-react";

interface GroupInvite {
  id: string;
  name: string;
  gradeLevel: string;
  invite: { token: string; isOpen: boolean; expiresAt: string | null } | null;
}

/**
 * رابط وQR وكود انضمام لكل مجموعة: الطالب يبعت طلب تقديم من الرابط،
 * والمدرس يوافق أو يرفض من صفحة طلبات التقديم. المشاركة نسخ/واتساب
 * من حساب المدرس نفسه، مفيش إرسال آلي.
 */
export default function GroupInviteLinks() {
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

  return (
    <section className="card px-5 py-5" aria-label="روابط انضمام المجموعات">
      <h2 className="text-lg font-bold text-ink">روابط انضمام المجموعات</h2>
      <p className="mt-2 text-sm leading-7 text-ink-soft">
        كل مجموعة لها رابط وQR وكود انضمام. الطالب يبعت طلب تقديم من الرابط، وإنت توافق أو
        ترفض من صفحة طلبات التقديم — محدش بيدخل مجموعتك من غير موافقتك.
      </p>

      {loadError ? (
        <p className="alert-error mt-4 px-3 py-2 text-sm" role="alert">{loadError}</p>
      ) : groups === null ? (
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-ink-muted" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          بنقرأ روابط الانضمام...
        </p>
      ) : !available ? (
        <p className="alert-warning mt-4 px-3 py-2 text-sm" role="status">
          يتفعل بعد تحديث قاعدة البيانات. باقي صفحة الطلاب شغالة عادي.
        </p>
      ) : groups.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">
          لسه مفيش مجموعات. اعمل مجموعة الأول وبعدها اعملها رابط انضمام من هنا.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {groups.map((group) => {
            const link = group.invite
              ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${group.invite.token}`
              : null;
            const shareText = link
              ? `سجّل في مجموعة ${group.name} على نظملي من الرابط ده: ${link} (كود الانضمام: ${group.invite!.token})`
              : "";
            return (
              <li key={group.id} className="rounded-xl border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-ink">
                    {group.name}
                    <span className="block text-xs font-normal text-ink-muted">{group.gradeLevel}</span>
                  </p>
                  {group.invite ? (
                    <span className={group.invite.isOpen ? "badge badge-success" : "badge badge-quiet"}>
                      {group.invite.isOpen ? "التقديم مفتوح" : "التقديم مقفول"}
                    </span>
                  ) : (
                    <span className="badge badge-quiet">لسه مفيش رابط</span>
                  )}
                </div>

                {group.invite && link ? (
                  <div className="mt-3 flex flex-wrap items-start gap-4">
                    {qrs[group.id] ? (
                      <figure className="space-y-2 text-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={qrs[group.id]}
                          alt={`QR انضمام مجموعة ${group.name}`}
                          width={140}
                          height={140}
                          className="rounded-lg border border-line bg-white p-2"
                        />
                        <a
                          href={qrs[group.id]}
                          download={`nazemly-join-${group.invite.token}.png`}
                          className="btn btn-secondary min-h-11 px-3"
                        >
                          <Download size={15} aria-hidden="true" /> نزّل QR
                        </a>
                      </figure>
                    ) : null}
                    <div className="min-w-64 flex-1 space-y-2.5">
                      <code dir="ltr" className="block truncate rounded-lg bg-surface-muted px-3 py-2 text-sm text-ink-soft">
                        {link}
                      </code>
                      <p className="text-sm text-ink-soft">
                        كود الانضمام:{" "}
                        <code dir="ltr" className="rounded bg-surface-muted px-2 py-0.5 font-extrabold tracking-wider text-ink">
                          {group.invite.token}
                        </code>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn btn-secondary min-h-11 px-3" onClick={() => copy(`link-${group.id}`, link)}>
                          <Copy size={15} aria-hidden="true" /> {copied === `link-${group.id}` ? "اتنسخ" : "انسخ الرابط"}
                        </button>
                        <button type="button" className="btn btn-secondary min-h-11 px-3" onClick={() => copy(`code-${group.id}`, group.invite!.token)}>
                          <Copy size={15} aria-hidden="true" /> {copied === `code-${group.id}` ? "اتنسخ" : "انسخ الكود"}
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-success-100 bg-success-50 px-3 py-2 text-sm font-semibold text-success-700 hover:bg-success-100"
                        >
                          <MessageCircle size={15} aria-hidden="true" /> شارك على واتساب
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary min-h-11 px-3"
                          disabled={busyId === group.id}
                          onClick={() =>
                            act(
                              group.id,
                              () =>
                                fetch("/api/groups/invite", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ group_id: group.id, is_open: !group.invite!.isOpen }),
                                }),
                              group.invite!.isOpen ? "قفلنا التقديم على المجموعة." : "فتحنا التقديم على المجموعة."
                            )
                          }
                        >
                          {group.invite.isOpen ? "اقفل التقديم" : "افتح التقديم"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary min-h-11 px-3"
                          disabled={busyId === group.id}
                          onClick={() =>
                            act(
                              group.id,
                              () =>
                                fetch("/api/groups/invite", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ group_id: group.id }),
                                }),
                              "اتعمل رابط جديد والرابط القديم بطل يشتغل."
                            )
                          }
                        >
                          <RefreshCw size={15} aria-hidden="true" /> رابط جديد
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-primary mt-3 min-h-11 px-4"
                    disabled={busyId === group.id}
                    onClick={() =>
                      act(
                        group.id,
                        () =>
                          fetch("/api/groups/invite", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ group_id: group.id }),
                          }),
                        "اتعمل رابط انضمام للمجموعة."
                      )
                    }
                  >
                    <Link2 size={16} aria-hidden="true" />
                    {busyId === group.id ? "بيتعمل..." : "اعمل رابط انضمام"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {feedback ? (
        <p
          className={`${feedback.kind === "ok" ? "alert-success" : "alert-error"} mt-4 px-3 py-2 text-sm`}
          role={feedback.kind === "ok" ? "status" : "alert"}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  );
}
