/** ثوابت وأنواع الأشخاص المشتركة بين الخادم والعميل (بدون أي كود خادم). */

export const TEACHER_PLAN_LABELS: Record<string, string> = {
  starter: "البداية",
  pro: "الاحتراف",
  center: "السنتر والمؤسسات",
};

export const SUBSCRIPTION_LABELS: Record<string, string> = {
  trial: "تجريبي",
  active: "نشط",
  expired: "منتهي",
};

export const PAYMENT_LABELS: Record<string, string> = {
  paid: "مدفوع",
  partial: "جزئي",
  unpaid: "غير مدفوع",
};

export const LANGUAGE_LABELS: Record<string, string> = {
  ar: "العربية",
  en: "الإنجليزية",
  fr: "الفرنسية",
  de: "الألمانية",
};

export type PersonType = "teacher" | "platform" | "center";

export interface PersonRow {
  key: string;
  type: PersonType;
  id: string;
  name: string;
  phone: string | null;
  detail: string | null;
  statusLabel: string;
  statusTone: "success" | "warning" | "danger" | "quiet" | "sky";
  createdAt: string;
  href: string;
}

export const PERSON_TYPE_LABELS: Record<PersonType, string> = {
  teacher: "مدرس",
  platform: "طالب منصة",
  center: "طالب سنتر",
};
