"use client";

import { useMemo, useState } from "react";
import { LoaderCircle, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { subjectLabel } from "@/lib/utils";

type OwnerTeacher = {
  id: string;
  name: string;
  subject: string;
  phone: string;
  subscriptionStatus: "trial" | "active" | "expired";
  createdAtLabel: string;
};

const subscriptionLabels: Record<OwnerTeacher["subscriptionStatus"], string> = {
  trial: "تجريبية",
  active: "نشطة",
  expired: "منتهية",
};

export function TeacherTable({ initialTeachers }: { initialTeachers: OwnerTeacher[] }) {
  const [teachers, setTeachers] = useState(initialTeachers);
  const [query, setQuery] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const filteredTeachers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("ar");
    if (!normalizedQuery) return teachers;

    return teachers.filter((teacher) => [
      teacher.name,
      teacher.subject,
      teacher.phone,
    ].some((value) => value.toLocaleLowerCase("ar").includes(normalizedQuery)));
  }, [query, teachers]);

  async function updateSubscriptionStatus(
    teacher: OwnerTeacher,
    subscriptionStatus: OwnerTeacher["subscriptionStatus"]
  ) {
    if (subscriptionStatus === teacher.subscriptionStatus) return;
    if (
      subscriptionStatus === "expired" &&
      !window.confirm(`إنهاء اشتراك ${teacher.name} هيوقف وصوله للمنصة. متأكد؟`)
    ) {
      return;
    }

    setPendingId(teacher.id);
    setNotice("");
    setError("");

    try {
      const response = await fetch(`/api/owner/teachers/${teacher.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscriptionStatus }),
      });
      const result = await response.json().catch(() => null) as {
        teacher?: { subscriptionStatus?: OwnerTeacher["subscriptionStatus"] };
        error?: string;
      } | null;

      if (!response.ok || !result?.teacher?.subscriptionStatus) {
        setError(result?.error || "مقدرناش نحدّث الاشتراك.");
        return;
      }

      setTeachers((current) => current.map((item) => item.id === teacher.id
        ? { ...item, subscriptionStatus: result.teacher!.subscriptionStatus! }
        : item));
      setNotice(`تم تحديث اشتراك ${teacher.name} إلى ${subscriptionLabels[result.teacher.subscriptionStatus]}.`);
    } catch {
      setError("مفيش اتصال. جرّب تاني.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-line px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-ink">حسابات المدرسين</h2>
          <p className="mt-1 text-sm text-ink-muted">إدارة الوصول وحالة الاشتراك للحسابات المسجلة.</p>
        </div>
        <label className="search block w-full sm:max-w-xs">
          <span className="sr-only">البحث عن مدرس</span>
          <Search aria-hidden="true" className="search-icon" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث بالاسم أو المادة أو الهاتف"
            className="input"
          />
        </label>
      </div>

      {notice ? <p role="status" className="alert-success rounded-none border-x-0 px-5">{notice}</p> : null}
      {error ? <p role="alert" className="alert-error rounded-none border-x-0 px-5">{error}</p> : null}

      <div className="table-wrap rounded-none border-0">
        <table className="table-clean tabular-nums">
          <caption className="sr-only">قائمة المدرسين المسجلين وحالة حساباتهم</caption>
          <thead>
            <tr>
              <th scope="col" className="px-5 py-3.5">المدرس</th>
              <th scope="col" className="px-4 py-3.5">رقم الهاتف</th>
              <th scope="col" className="px-4 py-3.5">الاشتراك</th>
              <th scope="col" className="px-4 py-3.5">حالة الوصول</th>
              <th scope="col" className="px-4 py-3.5">تاريخ التسجيل</th>
            </tr>
          </thead>
          <tbody>
            {filteredTeachers.map((teacher) => {
              const isPending = pendingId === teacher.id;

              return (
                <tr key={teacher.id} className="transition-colors hover:bg-surface-raised">
                  <td className="px-5 py-4">
                    <span className="block font-bold text-ink">{teacher.name}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{subjectLabel(teacher.subject)}</span>
                  </td>
                  <td dir="ltr" className="px-4 py-4 text-left font-medium text-ink-soft">{teacher.phone}</td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <label className="sr-only" htmlFor={`teacher-subscription-${teacher.id}`}>
                        تغيير اشتراك {teacher.name}
                      </label>
                      <select
                        id={`teacher-subscription-${teacher.id}`}
                        value={teacher.subscriptionStatus}
                        onChange={(event) => updateSubscriptionStatus(
                          teacher,
                          event.target.value as OwnerTeacher["subscriptionStatus"]
                        )}
                        disabled={pendingId !== null}
                        className="input min-h-11 w-auto py-2 text-xs font-bold"
                      >
                        {Object.entries(subscriptionLabels).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                      {isPending ? <LoaderCircle size={14} className="animate-spin text-brand dark:text-blue-400" aria-label="بيحدّث الاشتراك" /> : null}
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <span className={teacher.subscriptionStatus === "expired" ? "badge-danger" : "badge-success"}>
                      {teacher.subscriptionStatus === "expired"
                        ? <ShieldAlert size={14} aria-hidden="true" />
                        : <ShieldCheck size={14} aria-hidden="true" />}
                      {teacher.subscriptionStatus === "expired" ? "موقوف" : "متاح"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-ink-muted">{teacher.createdAtLabel}</td>
                </tr>
              );
            })}
            {filteredTeachers.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="empty-state border-0 bg-transparent py-10">
                    <p className="text-sm font-semibold">{teachers.length === 0 ? "مفيش حسابات مدرسين لسه." : "مفيش نتائج مطابقة للبحث."}</p>
                  </div>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {teachers.length >= 100 ? (
        <p className="border-t border-line px-5 py-3 text-xs text-ink-muted">تعرض القائمة أحدث 100 حساب.</p>
      ) : null}
    </section>
  );
}
