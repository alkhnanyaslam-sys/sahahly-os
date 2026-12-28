import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * مفاتيح تشغيل الباقات من إعدادات المالك، وصلاحية الوصول الكامل.
 *
 * الباقة المقفولة بتختفي من صفحة الأسعار وبتترفض في نفس اللحظة اللي بيتعمل فيها
 * الفعل، مش بس بتختفي من الشاشة. والوصول الكامل استثناء مكتوب باسم اللي منحه
 * وتاريخه، وبيتقرا من account_entitlements.
 */
export type PackageKind = "teacher" | "student";

export const PACKAGE_IDS: Record<PackageKind, string[]> = {
  teacher: ["starter", "pro", "center"],
  student: ["free", "smart", "camp"],
};

type PackagesMap = Partial<Record<PackageKind, Record<string, boolean>>>;

/** قراءة حية من الإعدادات — لشاشة المالك ومسار الكتابة بس. */
export async function packagesStateFresh(): Promise<PackagesMap> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("platform_settings")
    .select("packages")
    .eq("id", 1)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{ packages: PackagesMap | null }>();
  return data?.packages ?? {};
}

// الحالة بتتقرا في اللاندنج (ISR) وفي كل فحص باقة: كاش ٦٠ ثانية مشترك،
// ومسار المالك بيعمل revalidateTag بعد الكتابة فالإغلاق بيبان فورًا.
const cachedPackagesState = unstable_cache(packagesStateFresh, ["packages-state-v1"], {
  revalidate: 60,
  tags: ["packages-state"],
});

/** الحالة المقروءة من الإعدادات: أي باقة مش مكتوبة صراحةً تعتبر شغالة. */
export async function packagesState(): Promise<PackagesMap> {
  try {
    return await cachedPackagesState();
  } catch {
    return {};
  }
}

export async function packageEnabled(kind: PackageKind, id: string): Promise<boolean> {
  const state = await packagesState();
  const value = state?.[kind]?.[id];
  return value !== false;
}

/** وصول كامل ممنوح من المالك: بيتجاوز حالة تشغيل الباقة. */
export async function hasFullAccess(kind: PackageKind, subjectId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("account_entitlements")
    .select("full_access, status")
    .eq("kind", kind)
    .eq("subject_id", subjectId)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{ full_access: boolean | null; status: string | null }>();
  // حساب موقوف لا يحتفظ بتجاوز الوصول الكامل.
  return data?.full_access === true && data.status !== "stopped";
}

/** الباقة مسموحة لو شغالة، أو لو الحساب عنده وصول كامل. */
export async function packageAllowed(
  kind: PackageKind,
  id: string,
  subjectId: string
): Promise<boolean> {
  if (await packageEnabled(kind, id)) return true;
  return hasFullAccess(kind, subjectId);
}

export function packageOffMessage(kind: PackageKind, label: string): string {
  return kind === "teacher"
    ? `باقة ${label} متقفلة حاليًا. كلّمنا على واتساب ونظبطها معاك.`
    : `باقة ${label} متقفلة حاليًا. اختار باقة تانية من صفحة الاشتراك أو كلّمنا على واتساب.`;
}
