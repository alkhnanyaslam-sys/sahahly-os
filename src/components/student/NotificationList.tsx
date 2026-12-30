"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/student/StudentUI";
import StudentSections from "@/components/student/StudentSections";
import DemoIcon, { type DemoIconName } from "@/components/student/DemoIcon";
import { formatDateTimeAr } from "@/lib/utils";
import { whatsappUrl } from "@/lib/whatsapp-link";
import type { StudentNotification } from "@/lib/notifications";

/**
 * إشعارات الطالب بجسم الديمو حرفيًا: لوحة «إشعاراتك مصنفة» أولًا
 * (x-notif-cats)، ثم الرجوع والعنوان وزر «تعليم الكل كمقروء»،
 * ثم صفوف row-item. التصنيف من نص الإشعار الحقيقي.
 */
const CATS = ["الكل", "واجبات", "نتائج", "غياب", "اشتراك", "إعلانات"] as const;

function categoryOf(item: StudentNotification): (typeof CATS)[number] {
  // إعلان مالك المنصة تصنيفه «إعلانات» دائمًا، مهما كان نصه.
  if (item.source === "platform") return "إعلانات";
  const text = `${item.title} ${item.body}`;
  if (/واجب|تكليف|اختبار قصير/.test(text)) return "واجبات";
  if (/نتيجة|درجة|جولة|كويز/.test(text)) return "نتائج";
  if (/غياب|حضور|حصة/.test(text)) return "غياب";
  if (/اشتراك|دفع|تفعيل|فاتورة/.test(text)) return "اشتراك";
  return "إعلانات";
}

function iconOf(cat: (typeof CATS)[number]): DemoIconName {
  switch (cat) {
    case "واجبات": return "clipboard";
    case "نتائج": return "bars";
    case "غياب": return "calendar";
    case "اشتراك": return "wallet";
    default: return "bell";
  }
}

export default function NotificationList({
  items,
  teacher,
}: {
  items: StudentNotification[];
  teacher: { name: string; phone: string } | null;
}) {
  const router = useRouter();
  const [cat, setCat] = useState<(typeof CATS)[number]>("الكل");
  const unread = items.filter((i) => !i.readAt).length;
  const shown = cat === "الكل" ? items : items.filter((i) => categoryOf(i) === cat);

  useEffect(() => {
    if (items.some((item) => !item.readAt)) {
      void fetch("/api/student/notifications/read", { method: "POST" });
    }
  }, [items]);

  async function markAll() {
    await fetch("/api/student/notifications/read", { method: "POST" }).catch(() => null);
    router.refresh();
  }

  return (
    <>
      <StudentSections variant="bar" />
      <div className="x-panel" id="x-notif-cats">
        <h3>
          <DemoIcon name="bell" /> إشعاراتك مصنفة
        </h3>
        <p className="card-sub">واجبات ونتائج وغياب واشتراك وإعلانات المنصة — اضغط أي إشعار يوديك للقسم الصح.</p>
        <div className="chips">
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip${cat === c ? " on" : ""}`}
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      <PageHeader
        demoIcon="bell"
        title="الإشعارات"
        description={unread ? `عندك ${unread} إشعارات جديدة` : "كل الإشعارات مقروءة"}
        className="mt-5"
        actions={
          <button type="button" className="btn sm line" onClick={() => void markAll()}>
            تعليم الكل كمقروء
          </button>
        }
      />
      {shown.length === 0 ? (
        <EmptyState
          demoIcon="bell"
          title={items.length === 0 ? "مفيش إشعارات لحد دلوقتي" : `مفيش إشعارات ${cat} دلوقتي`}
          description="رسائل مدرسك وإعلانات المنصة هتظهر هنا."
        />
      ) : (
        <section className="card" aria-label="إشعاراتك">
          <div className="rows">
            {shown.map((item) => {
              const c = categoryOf(item);
              const wa =
                item.source === "teacher" && teacher?.phone
                  ? whatsappUrl(teacher.phone, `بخصوص إشعار «${item.title}»`)
                  : null;
              return (
                <div className="row-item" key={item.id}>
                  <span
                    className="ric"
                    style={{
                      background: item.readAt ? "var(--d-line2)" : "var(--d-blue-soft)",
                      color: "var(--d-blue)",
                    }}
                  >
                    <DemoIcon name={iconOf(c)} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <b>
                      {item.title}
                      {!item.readAt ? <> <span className="pill rose">جديد</span></> : null}
                    </b>
                    <span className="sub">
                      <b>{item.source === "platform" ? "من إدارة نظملي" : `من ${item.teacherName || "مدرسك"}${item.subject ? ` — ${item.subject}` : ""}${item.groupName ? ` — ${item.groupName}` : ""}`}</b>
                      {" • "}{c}{" • "}{item.body} • {formatDateTimeAr(item.createdAt)}
                    </span>
                  </div>
                  <span className="end">
                    {item.actionUrl ? (
                      <Link href={item.actionUrl} className="mini-btn" style={{ textDecoration: "none" }}>افتح دلوقتي</Link>
                    ) : wa ? (
                      <a href={wa} target="_blank" rel="noreferrer" className="mini-btn" style={{ textDecoration: "none" }}>
                        <DemoIcon name="message" size={13} /> افتح
                      </a>
                    ) : (
                      <span className="pill grey">{c}</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
