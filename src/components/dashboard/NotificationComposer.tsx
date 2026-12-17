"use client";

import { countPhrase, STUDENTS } from "@/lib/arabic-count";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, Check, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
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
/** عدد المجموعات بالعربية الصحيحة: واحدة، مجموعتين، 3 مجموعات، 11 مجموعة. */
function groupsPhrase(count: number): string {
  if (count === 0) return "مفيش مجموعات";
  if (count === 1) return "مجموعة واحدة";
  if (count === 2) return "مجموعتين";
  if (count <= 10) return `${count} مجموعات`;
  return `${count} مجموعة`;
}

export default function NotificationComposer({
  studentCount,
  groups,
  sent,
  recipients,
}: {
  studentCount: number;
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
  // الاختيار لكل إشعار على حدة. واتساب لا يسمح بإرسال جماعي من رابط،
  // فالاختيار هنا يعني: انسخ النص مرة، وافتح محادثة طالب واحد، وكمّل من القائمة.
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [copied, setCopied] = useState<string | null>(null);

  function toggle(notificationId: string, phone: string) {
    setSelected((prev) => {
      const current = prev[notificationId] ?? [];
      const next = current.includes(phone)
        ? current.filter((item) => item !== phone)
        : [...current, phone];
      return { ...prev, [notificationId]: next };
    });
  }

  function selectAll(notificationId: string, phones: string[]) {
    setSelected((prev) => {
      const current = prev[notificationId] ?? [];
      return { ...prev, [notificationId]: current.length === phones.length ? [] : phones };
    });
  }

  async function copyMessage(item: SentItem) {
    try {
      await navigator.clipboard.writeText(`${item.title}\n\n${item.body}`);
      setCopied(item.id);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
    }
  }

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
        setError(json.error ?? "مقدرناش نحفظ الإشعار. جرّب تاني.");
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
          <fieldset>
            <legend className="label">لمين</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setAudience("all")}
                aria-pressed={audience === "all"}
                className={`flex items-center justify-between gap-2 rounded-card border px-4 py-3 text-start ${
                  audience === "all"
                    ? "border-sky-300 bg-sky-50 text-sky-900"
                    : "border-line bg-white text-ink-soft"
                }`}
              >
                <span className="text-sm font-bold">كل الطلبة</span>
                <span className="rounded-pill bg-white px-2 py-0.5 text-xs font-bold text-sky-800">
                  {countPhrase(studentCount, STUDENTS)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => groups.length && setAudience("group")}
                disabled={groups.length === 0}
                aria-pressed={audience === "group"}
                className={`flex items-center justify-between gap-2 rounded-card border px-4 py-3 text-start ${
                  audience === "group"
                    ? "border-sky-300 bg-sky-50 text-sky-900"
                    : "border-line bg-white text-ink-soft"
                }`}
              >
                <span className="text-sm font-bold">مجموعة واحدة</span>
                <span className="rounded-pill bg-white px-2 py-0.5 text-xs font-bold text-sky-800">
                  {groupsPhrase(groups.length)}
                </span>
              </button>
            </div>
            {audience === "group" ? (
              <label className="label mt-2 block" htmlFor="notification-group">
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
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy || title.trim().length < 2 || body.trim().length < 2}
              className="btn-primary px-5 py-2.5"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <BellPlus size={16} aria-hidden="true" />}
              {audience === "all" ? `ابعت لـ ${countPhrase(studentCount, STUDENTS)}` : "ابعت للمجموعة"}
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
                  <div className="mt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectAll(item.id, recipients[item.id]!.map((s) => s.phone))}
                        className="btn-secondary rounded-pill px-3 py-1.5 text-xs font-bold"
                      >
                        تحديد الكل
                      </button>
                      <span className="px-1 text-xs font-semibold text-ink-soft">
                        محدد {selected[item.id]?.length ?? 0} من {recipients[item.id]!.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyMessage(item)}
                        className="btn-secondary rounded-pill px-3 py-1.5 text-xs font-bold"
                      >
                        <Copy size={13} className="inline" aria-hidden="true" /> انسخ الرسالة
                      </button>
                      {selected[item.id]?.length ? (
                        <a
                          href={
                            whatsappUrl(
                              selected[item.id]![0]!,
                              `${item.title}\n\n${item.body}`
                            ) ?? "#"
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-pill bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          افتح واتساب أول طالب
                        </a>
                      ) : (
                        <span
                          aria-disabled="true"
                          title="اختار طالبًا واحدًا على الأقل"
                          className="cursor-not-allowed rounded-pill bg-emerald-600/40 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          افتح واتساب أول طالب
                        </span>
                      )}
                      {copied === item.id ? (
                        <span className="text-xs font-semibold text-success-700">النص اتنسخ</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-5 text-ink-muted">
                      واتساب بيفتح محادثة واحدة كل مرة، فمفيش إرسال جماعي من هنا. انسخ النص وكمّل
                      بالترتيب، أو اعمل قائمة بث على تليفونك مرة واحدة.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {recipients[item.id]!.map((student) => {
                        const isSelected = (selected[item.id] ?? []).includes(student.phone);
                        return (
                          <span
                            key={`${item.id}-${student.phone}`}
                            className={`flex items-center gap-1 rounded-pill border px-2.5 py-1 text-xs font-semibold ${
                              isSelected
                                ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                                : "border-emerald-200 bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggle(item.id, student.phone)}
                              aria-pressed={isSelected}
                              className="flex items-center gap-1"
                            >
                              {isSelected ? <Check size={13} aria-hidden="true" /> : <span className="inline-block size-3 rounded-sm border border-emerald-400" aria-hidden="true" />}
                              {student.name}
                            </button>
                            <a
                              href={whatsappUrl(student.phone, `${item.title}\n\n${item.body}`) ?? "#"}
                              target="_blank"
                              rel="noreferrer"
                              title={`افتح محادثة واتساب مع ${student.name}`}
                              aria-label={`افتح محادثة واتساب مع ${student.name}`}
                              className="ms-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white"
                            >
                              <MessageCircle size={11} aria-hidden="true" />
                            </a>
                          </span>
                        );
                      })}
                    </div>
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
