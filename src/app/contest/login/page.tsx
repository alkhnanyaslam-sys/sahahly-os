import Link from "next/link";
import { redirect } from "next/navigation";
import { getContestContext } from "@/lib/contest/auth";
import ContestLoginForm from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "دخول المسابقة" };

export default async function ContestLoginPage() {
  const context = await getContestContext();
  if (context) redirect(context.participant ? "/contest" : "/contest/register");

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">دخول المسابقة</h1>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          نفس حسابك على نظملي. لو معندكش حساب، اعمل واحد من بوابة الطالب وارجع هنا.
        </p>
      </header>
      <ContestLoginForm />
      <p className="text-center text-xs text-slate-500">
        حساب جديد؟{" "}
        <Link href="/student/signup" className="font-bold text-sky-700">
          سجّل من بوابة الطالب
        </Link>
      </p>
    </div>
  );
}
