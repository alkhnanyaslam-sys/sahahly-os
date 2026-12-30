"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { countPhrase, STUDENTS } from "@/lib/arabic-count";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState, IconTile, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { whatsappUrl } from "@/lib/whatsapp-link";
import { teacherAnnouncementMessage, teacherNotificationTitle } from "@/lib/notification-copy";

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
  teacherName,
  teacherSubject,
  studentCount,
  groups,
  sent,
  recipients,
}: {
  teacherName: string;
  teacherSubject: string | null;
  studentCount: number;
  groups: GroupOption[];
  sent: SentItem[];
  recipients: Record<string, Recipient[]>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"all" | "group">("all");
  const [groupIds, setGroupIds] = useState<string[]>(groups[0] ? [groups[0].id] : []);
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
      await navigator.clipboard.writeText(teacherAnnouncementMessage({ teacherName, subject: teacherSubject, groupName: item.groupName, title: item.title, body: item.body }));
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
          group_ids: audience === "group" ? groupIds : [],
        }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(json.error ?? "مقدرناش نحفظ الإشعار. جرّب تاني.");
        return;
      }
      setTitle("");
      setBody("");
      setOk("الإشعار اتبعت وهيظهر للطالب على الشاشة جوه المنصة.");
      router.refresh();
    } catch {
      setError("مفيش اتصال.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionCard title="إشعار جديد" subtitle="اختار مجموعة أو أكثر، والإشعار هيظهر للطالب على الشاشة جوه المنصة" icon="bellPlus" tone="amber" bodyClassName="p-4 sm:p-5">
        <div className="space-y-3">
          <label className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]" htmlFor="notification-title">
            العنوان
            <input
              id="notification-title"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 w-full"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
            />
          </label>
          <label className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]" htmlFor="notification-body">
            النص
            <textarea
              id="notification-body"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 mt-1 min-h-24 w-full"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={2000}
            />
          </label>
          <div className="overflow-hidden rounded-[18px] border border-[#bfd4ff] bg-gradient-to-l from-[#0a1e46] via-[#123a7d] to-[#1457e6] p-4 text-white shadow-[0_18px_40px_-18px_rgba(20,87,230,.75)]" aria-label="معاينة الإشعار الخارجي">
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/icon-192.png" alt="نظملي" className="size-11 shrink-0 rounded-2xl bg-white object-cover ring-2 ring-white/50" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-sky-200">نظملي • إشعار خارجي</p>
                <p className="mt-0.5 break-words text-sm font-black leading-6">{teacherNotificationTitle({ teacherName, subject: teacherSubject, groupName: audience === "all" ? "كل مجموعاتك" : groups.filter((group) => groupIds.includes(group.id)).map((group) => group.name).join("، ") || "مجموعتك", kind: "announcement", headline: title || "عنوان الإعلان" })}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-5 text-sky-100">{body || "نص الإعلان هيظهر هنا، والطالب هيعرف إنه منك قبل ما يفتح."}</p>
              </div>
            </div>
          </div>
          <fieldset>
            <legend className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">لمين</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setAudience("all")}
                aria-pressed={audience === "all"}
                data-state={audience === "all" ? "selected" : undefined}
                className="option items-center justify-between"
              >
                <span className="text-sm font-bold">كل الطلبة</span>
                <StatusPill tone="blue" dot={false}>{countPhrase(studentCount, STUDENTS)}</StatusPill>
              </button>
              <button
                type="button"
                onClick={() => groups.length && setAudience("group")}
                disabled={groups.length === 0}
                aria-pressed={audience === "group"}
                data-state={audience === "group" ? "selected" : undefined}
                className="option items-center justify-between disabled:opacity-50"
              >
                <span className="text-sm font-bold">مجموعة أو أكثر</span>
                <StatusPill tone="violet" dot={false}>{groupsPhrase(groups.length)}</StatusPill>
              </button>
            </div>
            {audience === "group" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {groups.map((group) => {
                  const checked = groupIds.includes(group.id);
                  return (
                    <label key={group.id} className="option items-center justify-between" style={{ cursor: "pointer" }}>
                      <span className="text-sm font-bold">{group.name}</span>
                      <input type="checkbox" checked={checked} onChange={(event) => {
                        setGroupIds((prev) => event.target.checked ? [...new Set([...prev, group.id])] : prev.filter((id) => id !== group.id));
                      }} />
                    </label>
                  );
                })}
              </div>
            ) : null}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy || title.trim().length < 2 || body.trim().length < 2 || (audience === "group" && groupIds.length === 0)}
              className="nz-btn nz-sm px-5 py-2.5"
            >
              {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : <DemoIcon name="bellPlus" size={16} aria-hidden="true" />}
              {audience === "all" ? `ابعت لـ ${countPhrase(studentCount, STUDENTS)}` : `ابعت لـ ${groupsPhrase(groupIds.length)}`}
            </button>
          </div>
          {error ? <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]">{error}</p> : null}
          {ok ? <p role="status" className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]">{ok}</p> : null}
        </div>
      </SectionCard>

      <SectionCard title="اللي بعتّه" subtitle="إشعاراتك السابقة ومين قراها، ونسخها لواتساب عند الحاجة" icon="history" tone="blue">
        {sent.length === 0 ? (
          <EmptyState icon="bell" tone="amber" title="لسه مفيش إشعارات" body="أول إشعار تبعته هيظهر هنا بعدد اللي قراه." />
        ) : (
          <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)] px-4 sm:px-5">
            {sent.map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2.5 font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]"><IconTile icon="bell" tone="amber" size="sm" />{item.title}</p>
                  <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                    {item.audience === "all" ? "كل الطلبة" : item.groupName ?? "مجموعة"} · {item.createdAtLabel} · اتقرأ {item.readCount}
                  </p>
                </div>
                <p className="mt-1 text-sm leading-7 text-[light-dark(#334155,#c3d2ea)]">{item.body}</p>
                {recipients[item.id]?.length ? (
                  <div className="mt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectAll(item.id, recipients[item.id]!.map((s) => s.phone))}
                        className="nz-ghost-btn rounded-full px-3 text-xs"
                      >
                        تحديد الكل
                      </button>
                      <span className="px-1 text-xs font-semibold text-[light-dark(#334155,#c3d2ea)]">
                        محدد {selected[item.id]?.length ?? 0} من {recipients[item.id]!.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyMessage(item)}
                        className="nz-ghost-btn rounded-full px-3 text-xs"
                      >
                        <DemoIcon name="copy" size={13} className="inline" aria-hidden="true" /> انسخ الرسالة
                      </button>
                      {selected[item.id]?.length ? (
                        <a
                          href={
                            whatsappUrl(
                              selected[item.id]![0]!,
                              teacherAnnouncementMessage({ teacherName, subject: teacherSubject, groupName: item.groupName, title: item.title, body: item.body })
                            ) ?? "#"
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="nz-btn nz-teal nz-sm min-h-11 rounded-full px-3.5 text-xs"
                        >
                          افتح واتساب أول طالب
                        </a>
                      ) : (
                        <span
                          aria-disabled="true"
                          title="اختار طالبًا واحدًا على الأقل"
                          className="inline-flex min-h-11 cursor-not-allowed items-center rounded-full bg-[#0a8a74]/40 px-3 text-xs font-bold text-white"
                        >
                          افتح واتساب أول طالب
                        </span>
                      )}
                      {copied === item.id ? (
                        <span className="text-xs font-extrabold text-[light-dark(#14663a,#7fe3ae)]">النص اتنسخ</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[light-dark(#5d6d8c,#a9b8d2)]">
                      واتساب بيفتح محادثة واحدة كل مرة، فمفيش إرسال جماعي من هنا. انسخ النص وكمّل
                      بالترتيب، أو اعمل قائمة بث على تليفونك مرة واحدة.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {recipients[item.id]!.map((student) => {
                        const isSelected = (selected[item.id] ?? []).includes(student.phone);
                        return (
                          <span
                            key={`${item.id}-${student.phone}`}
                            className={`flex min-h-11 items-center gap-1 rounded-full border ps-3 pe-1 text-xs font-semibold ${
                              isSelected
                                ? "border-[#0bb39a] bg-[light-dark(#e3f6f1,#0d2f2a)] text-[light-dark(#06705e,#5eead4)]"
                                : "border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] text-[light-dark(#334155,#c3d2ea)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggle(item.id, student.phone)}
                              aria-pressed={isSelected}
                              className="flex min-h-11 items-center gap-1"
                            >
                              {isSelected ? <DemoIcon name="check" size={13} aria-hidden="true" /> : <span className="inline-block size-3 rounded-[0.25rem] border border-[light-dark(#cbd6ea,#3a5480)]" aria-hidden="true" />}
                              {student.name}
                            </button>
                            <a
                              href={whatsappUrl(student.phone, teacherAnnouncementMessage({ teacherName, subject: teacherSubject, groupName: item.groupName, title: item.title, body: item.body })) ?? "#"}
                              target="_blank"
                              rel="noreferrer"
                              title={`افتح محادثة واتساب مع ${student.name}`}
                              aria-label={`افتح محادثة واتساب مع ${student.name}`}
                              className="flex size-11 items-center justify-center rounded-full text-[light-dark(#06705e,#5eead4)] hover:bg-[light-dark(#e3f6f1,#0d2f2a)]"
                            >
                              <DemoIcon name="message" size={16} aria-hidden="true" />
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
      </SectionCard>
    </div>
  );
}
