import { publicMetadata } from "@/lib/seo";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContestContext } from "@/lib/contest/auth";
import ContestLoginForm from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata({
  title: "دخول المسابقة",
  description: "ادخل مسابقة نظملي بنفس حسابك على المنصة.",
  path: "/contest/login",
  ogTitle: "دخول المسابقة | مسابقة نظملي",
  index: false,
});

export default async function ContestLoginPage() {
  const context = await getContestContext();
  if (context) redirect(context.participant ? "/contest" : "/contest/register");

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header>
        <h1 className="title">دخول المسابقة</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          نفس حسابك على نظملي. لو معندكش حساب، اعمل واحد من بوابة الطالب وارجع هنا.
        </p>
      </header>
      <ContestLoginForm />
      <p className="text-center text-xs text-ink-muted">
        حساب جديد؟{" "}
        <Link href="/student/signup" className="inline-flex min-h-11 items-center font-bold text-brand-deep dark:text-blue-300 underline-offset-4 hover:underline">
          سجّل من بوابة الطالب
        </Link>
      </p>
    </div>
  );
}
