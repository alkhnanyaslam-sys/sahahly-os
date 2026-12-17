import { MessageCircle } from "lucide-react";
import { requirePermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function WhatsAppPage() {
  await requirePermission("billing.manage");

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-ink">ربط رقم الواتساب</h1>
        <p className="mt-1 text-sm text-ink-muted">
          اربط رقم السنتر ليرسل حضور الطلاب والنتائج وتذكيرات الدفع لأولياء الأمور تلقائيًا
          من رقمك.
        </p>
      </header>

      <section className="card p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <MessageCircle size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">الشاشة قيد الاستكمال</h2>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-soft">
              خادم الإعدادات جاهز على المسار <span dir="ltr">/api/whatsapp/settings</span>،
              وباقٍ واجهة الإدخال التي تُدخل فيها معرّف الـ Instance والتوكن وتجرّب الربط.
              لن تُرسل أي رسالة من هذه الشاشة قبل اكتمالها.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
