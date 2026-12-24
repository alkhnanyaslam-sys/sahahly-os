import { redirect } from "next/navigation";

/**
 * البرومو كود الخاص بالمدرس وعمولاته في إعداداته الشخصية بس —
 * المسار القديم بيحوّل هناك على طول.
 */
export default function TeacherGrowthPage() {
  redirect("/dashboard/settings#promo");
}
