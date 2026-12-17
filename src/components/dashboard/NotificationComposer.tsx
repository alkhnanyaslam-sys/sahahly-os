"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, Loader2, MessageCircle } from "lucide-react";
import { whatsappUrl } from "@/lib/whatsapp-link";

interface GroupOption {
  id: string;
  name: string;
}

interface SentItem {
  id: string;
  title: string;
  body: string;
  audience: "all" | "group";
  groupName: string | null;
  createdAtLabel: string;
  readCount: number;
}

interface Recipient {
  name: string;
  phone: string;
}

/**
 * إنشاء إشعار داخلي، وقائمة المُرسل مع زر واتساب لكل طالب على حدة.
 * واتساب هنا رابط جاهز فقط: المدرس هو من يضغط ويرسل من تطبيقه.
 */
export default function NotificationComposer({
  groups,
  sent,
  recipients,
}: {
  groups: GroupOption[];
  sent: SentItem[];
  recipients: Record<string, Recipient[]>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"all" | "group">("all");
  const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          audience,
          group_id: audience === "group" ? groupId : null,
        }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(json.error ?? "تعذر حفظ الإشعار.");
        return;
      }
      setTitle("");
      setBody("");
      setOk("الإشعار محفوظ. الطالب هيشوفه أول ما يفتح المنصة.");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="text-lg font-bold text-ink">إشعار جديد</h2>
        <p className="mt-1 text-sm text-ink-soft">
          يوصل داخل المنصة فقط. مفيش رسالة بتتبعت لوحدها على واتساب.
        </p>

        <div className="mt-4 space-y-3">
          <label className="label" htmlFor="notification-title">
            العنوان
            <input
              id="notification-title"
              className="input mt-1 w-full"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
            />
          </label>
          <label className="label" htmlFor="notification-body">
            النص
            <textarea
              id="notification-body"
              className="input mt-1 min-h-24 w-full"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={2000}
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <label className="label" htmlFor="notification-audience">
              لمين
              <select
                id="notification-audience"
                className="input mt-1"
                value={audience}
                onChange={(event) => setAudience(event.target.value as "all" | "group")}
              >
                <option value="all">كل الطلبة</option>
                <option value="group" disabled={groups.length === 0}>
                  مجموعة واحدة
                </option>
              </select>
            </label>
            {audience === "group" ? (
              <label className="label" htmlFor="notification-group">
                المجموعة
                <select
                  id="notification-group"
                  className="input mt-1"
                  value={groupId}
                  onChange={(event) => setGroupId(event.target.value)}
                >
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy || title.trim().length < 2 || body.trim().length < 2}
              className="btn-primary px-5 py-2.5"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <BellPlus size={16} aria-hidden="true" />}
              احفظ الإشعار
            </button>
          </div>
          {error ? <p role="alert" className="text-xs font-semibold text-danger-700">{error}</p> : null}
          {ok ? <p className="text-xs font-semibold text-success-700">{ok}</p> : null}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-bold text-ink">اللي بعتّه</h2>
        {sent.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">لسه مفيش إشعارات.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {sent.map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-ink">{item.title}</p>
                  <p className="text-xs text-ink-muted">
                    {item.audience === "all" ? "كل الطلبة" : item.groupName ?? "مجموعة"} · {item.createdAtLabel} · اتقرأ {item.readCount}
                  </p>
                </div>
                <p className="mt-1 text-sm leading-7 text-ink-soft">{item.body}</p>
                {recipients[item.id]?.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {recipients[item.id]!.map((student) => (
                      <a
                        key={`${item.id}-${student.phone}`}
                        href={whatsappUrl(student.phone, `${item.title}\n\n${item.body}`) ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="tap gap-1 rounded-pill border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                      >
                        <MessageCircle size={13} aria-hidden="true" />
                        {student.name}
                      </a>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
