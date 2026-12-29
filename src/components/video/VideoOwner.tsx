"use client";

import { useCallback, useEffect, useState } from "react";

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
    status: string;
    expires_at: string | null;
  }[];
  teachers: { id: string; name: string; plan: string | null }[];
  audit: { id: string; actor_type: string; action: string; entity: string; created_at: string }[];
  totals: { sessions: number; approvedRevenue: number };
}

const ORDER_LABELS: Record<string, string> = {
  addon_activation: "تفعيل قسم الفيديو",
  seat_increase: "مقاعد زيادة",
  video_increase: "فيديوهات زيادة",
  reactivation: "إعادة تفعيل طالب",
};

export default function VideoOwner() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [videos, setVideos] = useState(4);
  const [seats, setSeats] = useState(50);
  const [days, setDays] = useState(30);

  const load = useCallback(async () => {
    const response = await fetch("/api/video/owner");
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "مقدرناش نقرأ قسم الفيديو.");
      return;
    }
    setData(body as Data);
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

      <section className="rounded-2xl border p-4">
        <h2 className="text-lg font-bold">قسم الفيديو — تحكم كامل</h2>
        <p>
          السعر {String(s.base_price)} بدل {String(s.list_price)} (عرض إطلاق{" "}
          {s.launch_offer ? "شغال" : "واقف"})، الطالب الزيادة{" "}
          {String(s.extra_seat_price)}، إعادة التفعيل {String(s.reactivation_price)}،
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
      </section>

      <section className="rounded-2xl border p-4">
        <h3 className="font-bold">تفعيل مدرس بالاتفاق</h3>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="rounded-lg border p-2">
            <option value="">اختار مدرس</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.plan ?? "starter"})</option>
            ))}
          </select>
          <label>فيديوهات/شهر <input type="number" value={videos} onChange={(e) => setVideos(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <label>مقاعد <input type="number" value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <label>أيام <input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-20 rounded-lg border p-2" /></label>
          <button
            className="rounded-xl bg-teal-700 px-4 py-2 text-white disabled:opacity-50"
            disabled={!teacherId}
            onClick={() => void act({ action: "activate", teacherId, agreedVideos: videos, agreedSeats: seats, days }, "المدرس اتفعّل بالاتفاق المحدد.")}
          >
            فعّل
          </button>
        </div>
      </section>

      <section className="rounded-2xl border p-4">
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
              <span className="flex gap-2">
                <button className="rounded-lg border px-2 py-1" onClick={() => void act({ action: "update_subscription", subscriptionId: sub.id, agreedSeats: sub.agreed_seats + 10 }, "زودنا 10 مقاعد.")}>+10 مقاعد</button>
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
      </section>

      <section className="rounded-2xl border p-4">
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
      </section>

      <section className="rounded-2xl border p-4">
        <h3 className="font-bold">المحاضرات</h3>
        {data.lectures.length === 0 && <p>لسه مفيش محاضرات.</p>}
        <ul className="space-y-2">
          {data.lectures.map((lecture) => (
            <li key={lecture.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <span><strong>{lecture.title}</strong> — {lecture.teacherName} — {lecture.status}</span>
              <span className="flex gap-2">
                <button className="rounded-lg border px-2 py-1" onClick={async () => {
                  const body = await act({ action: "create_code", lectureId: lecture.id }, "الكود اتعمل.");
                  if (body?.code) setNotice(`كود إعادة تفعيل مرة واحدة: ${body.code}`);
                }}>كود</button>
                <button className="rounded-lg border px-2 py-1 text-red-700" onClick={() => void act({ action: "delete_lecture", lectureId: lecture.id }, "المحاضرة اتحذفت.")}>احذف</button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border p-4">
        <h3 className="font-bold">سجل التدقيق</h3>
        <ul className="text-sm">
          {data.audit.slice(0, 20).map((row) => (
            <li key={row.id}>
              {new Date(row.created_at).toLocaleString("ar-EG")} — {row.actor_type} — {row.action} — {row.entity}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
