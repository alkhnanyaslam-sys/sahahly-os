"use client";

import { useCallback, useEffect, useState } from "react";
import { MagicStat, SpotlightCard, VideoHero, VideoMarquee } from "./VideoMagic";

/** تحكم المالك الكامل في قسم الفيديو: أي شيء، أي وقت، بسجل تدقيق. */

interface Data {
  settings: Record<string, number | boolean>;
  storageConfigured: boolean;
  playbackConfigured: boolean;
  subscriptions: {
    id: string;
    teacher_id: string;
    teacherName: string;
    status: string;
    agreed_videos_per_month: number;
    agreed_seats: number;
    base_price: number;
    ends_at: string | null;
  }[];
  orders: {
    id: string;
    kind: string;
    teacherName: string;
    quantity: number;
    amount: number;
    status: string;
    created_at: string;
  }[];
  lectures: {
    id: string;
    title: string;
    teacherName: string;
    groupName: string;
    status: string;
    expires_at: string | null;
    homework_assessment_id: string | null;
    exam_assessment_id: string | null;
  }[];
  codes: { id: string; lecture_id: string; status: string; grant_views: number; price: number; teacher_share_pct: number; teacher_commission_amount: number; owner_amount: number; expires_at: string | null }[];
  groups: { id: string; teacher_id: string; name: string }[];
  seats: { id: string; teacher_id: string; student_id: string }[];
  assets: { id: string; lecture_id: string; kind: string; title: string }[];
  analytics: { lectureId: string; viewers: number; sessions: number; watchedMinutes: number; avgCompletionPct: number; exhausted: number }[];
  teachers: { id: string; name: string; plan: string | null }[];
  audit: { id: string; actor_type: string; action: string; entity: string; created_at: string }[];
  totals: { sessions: number; approvedRevenue: number; lectures: number; activeSubscriptions: number; seats: number; codesUnused: number; reactivationGross: number; reactivationTeacherCommission: number; reactivationOwnerAmount: number };
}

const ORDER_LABELS: Record<string, string> = {
  addon_activation: "تفعيل قسم الفيديو",
  seat_increase: "مقاعد مدفوعة",
  video_increase: "فيديوهات زيادة",
  reactivation: "إعادة تفعيل طالب",
};

export default function VideoOwner() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [videos, setVideos] = useState(4);
  const [seats, setSeats] = useState(0);
  const [days, setDays] = useState(30);
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({});
  const [subEdits, setSubEdits] = useState<Record<string, { videos: number; seats: number; price: number; days: number }>>({});
  const [newLecture, setNewLecture] = useState({ teacherId: "", groupId: "", title: "" });

  const load = useCallback(async () => {
    const response = await fetch("/api/video/owner");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "مقدرناش نقرأ قسم الفيديو.");
      return;
    }
    setData(body as Data);
    setSeats(Number(body.settings?.included_seats ?? 0));
    setSettingsForm(Object.fromEntries(Object.entries(body.settings ?? {}).map(([key, value]) => [key, String(value)])));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(payload: Record<string, unknown>, success: string) {
    setError("");
    const response = await fetch("/api/video/owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "العملية فشلت.");
      return null;
    }
    setNotice(success);
    await load();
    return body;
  }

  if (!data) return <p className="p-4">{error || "بنحمّل…"}</p>;
  const s = data.settings;

  return (
    <div className="space-y-5">
      {error && <div className="rounded-xl bg-red-50 p-3 text-red-800">{error}</div>}
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{notice}</div>}

      <VideoHero eyebrow="لوحة مالك • وصول وتحكم كامل" title="قسم الفيديو" glow="تحكم كامل">
        <p>
          سعر الباقة لوحدها {String(s.base_price)} بدل {String(s.list_price)} (عرض إطلاق{" "}
          {s.launch_offer ? "شغال" : "واقف"})، المقاعد المشمولة {String(s.included_seats ?? 0)}، وكل طالب فيديو{" "}
          {String(s.extra_seat_price)} فوق الباقة، إعادة التفعيل {String(s.reactivation_price)}،
          مرات المشاهدة {String(s.views_per_lecture)}، الحذف بعد{" "}
          {String(s.retention_days)} يوم، حد الأجهزة {String(s.max_devices)}.
        </p>
        <p className="mt-1">
          تخزين R2: {data.storageConfigured ? "مربوط ✓" : "لسه مش مربوط بمفاتيح (حالة آمنة)"} —
          بوابة التشغيل: {data.playbackConfigured ? "مربوطة ✓" : "لسه مش مربوطة"} —
          جلسات مشاهدة: {data.totals.sessions} — إيراد معتمد: {data.totals.approvedRevenue} جنيه
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="rounded-lg border px-3 py-1" onClick={() => void act({ action: "update_settings", settings: { launch_offer: !s.launch_offer } }, "عرض الإطلاق اتبدّل.")}>
            {s.launch_offer ? "اوقف عرض الإطلاق" : "شغّل عرض الإطلاق"}
          </button>
        </div>
      </VideoHero>
      <VideoMarquee items={["صفر مقعد مشمول وكل طالب بسعر مقعد","أسعار وأكواد قابلة للتغيير","تفعيل وإيقاف وإلغاء","تحليل مشاهدة كامل","سجل تدقيق لكل إجراء","محاضرة لمجموعة واحدة","حذف تلقائي بعد شهر"]} />
      <div className="nz-video-stats">
        <MagicStat label="اشتراكات نشطة" value={data.totals.activeSubscriptions} />
        <MagicStat label="محاضرات" value={data.totals.lectures} />
        <MagicStat label="مقاعد مسندة" value={data.totals.seats} />
        <MagicStat label="جلسات مشاهدة" value={data.totals.sessions} />
        <MagicStat label="أكواد غير مستخدمة" value={data.totals.codesUnused} />
        <MagicStat label="إيراد معتمد" value={data.totals.approvedRevenue} suffix=" جنيه" />
        <MagicStat label="إعادة تفعيل للمالك" value={data.totals.reactivationOwnerAmount} suffix=" جنيه" />
        <MagicStat label="عمولات مدرسين إعادة تفعيل" value={data.totals.reactivationTeacherCommission} suffix=" جنيه" />
      </div>

      <SpotlightCard>
        <h3 className="font-bold">إعدادات وأسعار القسم — غيّر أي حاجة في أي وقت</h3>
        <div className="nz-video-settings mt-3">
          {([
            ["base_price", "سعر الباقة لوحدها"], ["list_price", "سعر القائمة"], ["included_seats", "المقاعد المشمولة في الباقة"], ["extra_seat_price", "سعر كل طالب فيديو فوق الباقة"],
            ["reactivation_price", "سعر إعادة التفعيل/الكود"], ["teacher_reactivation_share_pct", "نسبة المدرس من إعادة التفعيل ٪ (اختيارية)"], ["views_per_lecture", "مرات المشاهدة"],
            ["retention_days", "أيام بقاء المحاضرة"], ["max_devices", "حد الأجهزة"], ["max_height", "أقصى جودة"],
            ["max_duration_minutes", "أقصى مدة بالدقائق"], ["target_video_kbps", "ضغط الفيديو kbps"],
            ["target_audio_kbps", "ضغط الصوت kbps"],
          ] as const).map(([key, label]) => (
            <label key={key}>{label}
              <input type="number" value={settingsForm[key] ?? ""} onChange={(e) => setSettingsForm({ ...settingsForm, [key]: e.target.value })} />
            </label>
          ))}
          <label>عرض الإطلاق
            <select value={settingsForm.launch_offer ?? "true"} onChange={(e) => setSettingsForm({ ...settingsForm, launch_offer: e.target.value })}>
              <option value="true">شغال</option><option value="false">واقف</option>
            </select>
          </label>
        </div>
        <button className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine" onClick={() => void act({ action: "update_settings", settings: {
          base_price: Number(settingsForm.base_price), list_price: Number(settingsForm.list_price),
          included_seats: Number(settingsForm.included_seats || 0), extra_seat_price: Number(settingsForm.extra_seat_price), reactivation_price: Number(settingsForm.reactivation_price), teacher_reactivation_share_pct: Number(settingsForm.teacher_reactivation_share_pct || 0),
          views_per_lecture: Number(settingsForm.views_per_lecture), retention_days: Number(settingsForm.retention_days),
          max_devices: Number(settingsForm.max_devices), max_height: Number(settingsForm.max_height),
          max_duration_minutes: Number(settingsForm.max_duration_minutes), target_video_kbps: Number(settingsForm.target_video_kbps),
          target_audio_kbps: Number(settingsForm.target_audio_kbps), launch_offer: settingsForm.launch_offer === "true",
        } }, "إعدادات وأسعار قسم الفيديو اتحفظت وسرت فورًا.")}>احفظ الإعدادات والأسعار</button>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">تفعيل مدرس بالاتفاق</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="rounded-lg border p-2">
            <option value="">اختار مدرس</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.plan ?? "starter"})</option>
            ))}
          </select>
          <label>فيديوهات/شهر <input type="number" value={videos} onChange={(e) => setVideos(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <label>مقاعد مدفوعة <input type="number" min={0} value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <label>أيام <input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <button
            className="rounded-xl bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
            disabled={!teacherId}
            onClick={() => void act({ action: "activate", teacherId, agreedVideos: videos, agreedSeats: seats, days }, "المدرس اتفعّل بالاتفاق المحدد.")}
          >
            فعّل
          </button>
        </div>
        <p className="mt-2 text-sm">
          الحساب: {String(s.launch_offer ? s.base_price : s.list_price)} للباقة لوحدها +{" "}
          {Math.max(0, seats - Number(s.included_seats ?? 0))} مقعد مدفوع ×{" "}
          {String(s.extra_seat_price)} ={" "}
          <strong>
            {Number(s.launch_offer ? s.base_price : s.list_price) +
              Math.max(0, seats - Number(s.included_seats ?? 0)) * Number(s.extra_seat_price)}{" "}
            جنيه
          </strong>
        </p>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">الاشتراكات</h3>
        {data.subscriptions.length === 0 && <p>لسه مفيش اشتراكات فيديو.</p>}
        <ul className="space-y-2">
          {data.subscriptions.map((sub) => (
            <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <span>
                <strong>{sub.teacherName}</strong> — {sub.status} — فيديوهات{" "}
                {sub.agreed_videos_per_month}/شهر — مقاعد {sub.agreed_seats} —{" "}
                {sub.base_price} جنيه
                {sub.ends_at && ` — لحد ${new Date(sub.ends_at).toLocaleDateString("ar-EG")}`}
              </span>
              <span className="flex flex-wrap items-end gap-2">
                <label>فيديوهات<input type="number" className="mx-1 w-20 rounded-lg border p-1" value={subEdits[sub.id]?.videos ?? sub.agreed_videos_per_month} onChange={(e) => setSubEdits({ ...subEdits, [sub.id]: { videos: Number(e.target.value), seats: subEdits[sub.id]?.seats ?? sub.agreed_seats, price: subEdits[sub.id]?.price ?? sub.base_price, days: subEdits[sub.id]?.days ?? 30 } })} /></label>
                <label>مقاعد متفق عليها<input type="number" className="mx-1 w-20 rounded-lg border p-1" value={subEdits[sub.id]?.seats ?? sub.agreed_seats} onChange={(e) => setSubEdits({ ...subEdits, [sub.id]: { videos: subEdits[sub.id]?.videos ?? sub.agreed_videos_per_month, seats: Number(e.target.value), price: subEdits[sub.id]?.price ?? sub.base_price, days: subEdits[sub.id]?.days ?? 30 } })} /></label>
                <label>سعر<input type="number" className="mx-1 w-24 rounded-lg border p-1" value={subEdits[sub.id]?.price ?? sub.base_price} onChange={(e) => setSubEdits({ ...subEdits, [sub.id]: { videos: subEdits[sub.id]?.videos ?? sub.agreed_videos_per_month, seats: subEdits[sub.id]?.seats ?? sub.agreed_seats, price: Number(e.target.value), days: subEdits[sub.id]?.days ?? 30 } })} /></label>
                <label>أيام<input type="number" className="mx-1 w-20 rounded-lg border p-1" value={subEdits[sub.id]?.days ?? 30} onChange={(e) => setSubEdits({ ...subEdits, [sub.id]: { videos: subEdits[sub.id]?.videos ?? sub.agreed_videos_per_month, seats: subEdits[sub.id]?.seats ?? sub.agreed_seats, price: subEdits[sub.id]?.price ?? sub.base_price, days: Number(e.target.value) } })} /></label>
                <button className="rounded-lg bg-teal-700 px-2 py-1 text-white nz-magic-shine" onClick={() => void act({ action: "update_subscription", subscriptionId: sub.id, agreedVideos: subEdits[sub.id]?.videos ?? sub.agreed_videos_per_month, agreedSeats: subEdits[sub.id]?.seats ?? sub.agreed_seats, basePrice: subEdits[sub.id]?.price ?? sub.base_price, days: subEdits[sub.id]?.days ?? 30 }, "اتفاق المدرس اتحدّث فورًا.")}>احفظ الاتفاق</button>
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_subscription", subscriptionId: sub.id, agreedSeats: sub.agreed_seats + 10 }, "زودنا 10 مقاعد بمنحة مالك.")}>+10 مقاعد بمنحة مالك</button>
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_subscription", subscriptionId: sub.id, agreedVideos: sub.agreed_videos_per_month + 1 }, "زودنا فيديو شهريًا.")}>+فيديو</button>
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "activate", subscriptionId: sub.id, days: 30 }, "اتجدد 30 يوم.")}>جدّد شهر</button>
                {sub.status === "active" ? (
                  <button className="rounded-lg border px-2 py-1 text-red-700" onClick={() => void act({ action: "suspend", subscriptionId: sub.id }, "اتوقف فورًا.")}>اوقف</button>
                ) : (
                  <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "activate", subscriptionId: sub.id, days: 30 }, "اتفعّل.")}>فعّل</button>
                )}
                <button className="rounded-lg border px-2 py-1 text-red-700" onClick={() => void act({ action: "cancel", subscriptionId: sub.id }, "اتلغى الاشتراك.")}>الغِ</button>
              </span>
            </li>
          ))}
        </ul>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">طلبات الاعتماد</h3>
        {data.orders.filter((o) => o.status === "pending").length === 0 && <p>مفيش طلبات معلّقة.</p>}
        <ul className="space-y-2">
          {data.orders.filter((o) => o.status === "pending").map((order) => (
            <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <span>
                {ORDER_LABELS[order.kind] ?? order.kind} — {order.teacherName} — كمية{" "}
                {order.quantity} — {order.amount} جنيه
              </span>
              <span className="flex gap-2">
                <button className="rounded-lg bg-teal-700 px-3 py-1 text-white" onClick={() => void act({ action: "approve_order", orderId: order.id, agreedVideos: videos, agreedSeats: seats, days }, "الطلب اتعتمد واتطبق.")}>
                  اعتمد وطبّق
                </button>
                <button className="rounded-lg border px-3 py-1 text-red-700" onClick={() => void act({ action: "reject_order", orderId: order.id }, "الطلب اترفض.")}>
                  ارفض
                </button>
              </span>
            </li>
          ))}
        </ul>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">المحاضرات</h3>
        {data.lectures.length === 0 && <p>لسه مفيش محاضرات.</p>}
        <ul className="space-y-2">
          {data.lectures.map((lecture) => (
            <li key={lecture.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <span>
                <strong>{lecture.title}</strong> — {lecture.teacherName} — مجموعة {lecture.groupName} — {lecture.status}
                {lecture.expires_at && ` — تتحذف ${new Date(lecture.expires_at).toLocaleDateString("ar-EG")}`}
                {lecture.homework_assessment_id && " — واجب إلكتروني مربوط"}
                {lecture.exam_assessment_id && " — امتحان إلكتروني مربوط"}
                {` — ملفات ${data.assets.filter((a) => a.lecture_id === lecture.id).length}`}
                {(() => { const stats = data.analytics.find((a) => a.lectureId === lecture.id); return stats ? ` — شاهد ${stats.viewers} طالب، ${stats.sessions} جلسة، ${stats.watchedMinutes} دقيقة، إكمال ${stats.avgCompletionPct}%` : ""; })()}
              </span>
              <span className="flex flex-wrap gap-2">
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_lecture", lectureId: lecture.id, lectureStatus: "published", expiresDays: Number(s.retention_days ?? 30) }, "المحاضرة اتنشرت لمجموعتها ووصل إشعار لطلابها.")}>انشر</button>
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_lecture", lectureId: lecture.id, lectureStatus: "archived" }, "المحاضرة اتأرشفت.")}>أرشف</button>
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_lecture", lectureId: lecture.id, expiresDays: Number(s.retention_days ?? 30) }, "مدة المحاضرة اتمددت شهر من دلوقتي.")}>مدّد شهر</button>
                <button className="rounded-lg border px-2 py-1" onClick={async () => {
                  const body = await act({ action: "create_code", lectureId: lecture.id }, "الكود اتعمل.");
                  if (body?.code) setNotice(`كود إعادة تفعيل مرة واحدة من المالك: ${body.code} — السعر ${body.price}، للمالك ${body.ownerAmount}، عمولة المدرس ${body.teacherCommission} (${body.teacherSharePct}٪)`);
                }}>كود</button>
                <button className="rounded-lg border px-2 py-1 text-red-700" onClick={() => void act({ action: "delete_lecture", lectureId: lecture.id }, "المحاضرة اتحذفت.")}>احذف</button>
              </span>
            </li>
          ))}
        </ul>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">إضافة محاضرة وأكواد إعادة التفعيل</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select value={newLecture.teacherId} onChange={(e) => setNewLecture({ ...newLecture, teacherId: e.target.value, groupId: "" })} className="rounded-lg border p-2">
            <option value="">اختار مدرس</option>
            {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select value={newLecture.groupId} onChange={(e) => setNewLecture({ ...newLecture, groupId: e.target.value })} className="rounded-lg border p-2">
            <option value="">اختار مجموعة واحدة</option>
            {data.groups.filter((g) => g.teacher_id === newLecture.teacherId).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <input value={newLecture.title} onChange={(e) => setNewLecture({ ...newLecture, title: e.target.value })} placeholder="عنوان المحاضرة" className="rounded-lg border p-2" />
          <button className="rounded-xl bg-teal-700 px-4 py-2 text-white nz-magic-shine" disabled={!newLecture.teacherId || !newLecture.groupId || newLecture.title.trim().length < 2} onClick={() => void act({ action: "create_lecture", ...newLecture }, "المحاضرة اتضافت بانتظار الرفع/التخزين.")}>أضف محاضرة</button>
        </div>
        <ul className="mt-3 space-y-2">
          {data.codes.length === 0 && <li>لسه مفيش أكواد إعادة تفعيل.</li>}
          {data.codes.slice(0, 50).map((code) => (
            <li key={code.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <span>كود محاضرة — {code.status === "unused" ? "غير مستخدم" : code.status === "used" ? "اتستخدم مرة واحدة" : "ملغي"} — يمنح {code.grant_views} مرات — {code.price} جنيه — للمالك {code.owner_amount} — عمولة مدرس {code.teacher_commission_amount} ({code.teacher_share_pct}٪)</span>
              {code.status === "unused" && <button className="rounded-lg border px-2 py-1 text-red-700" onClick={() => void act({ action: "revoke_code", codeId: code.id }, "الكود اتلغى.")}>الغِ الكود</button>}
            </li>
          ))}
        </ul>
      </SpotlightCard>

      <SpotlightCard>
        <h3 className="font-bold">سجل التدقيق</h3>
        <ul className="text-sm">
          {data.audit.slice(0, 20).map((row) => (
            <li key={row.id}>
              {new Date(row.created_at).toLocaleString("ar-EG")} — {row.actor_type} — {row.action} — {row.entity}
            </li>
          ))}
        </ul>
      </SpotlightCard>
    </div>
  );
}
