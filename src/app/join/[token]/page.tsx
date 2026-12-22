import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import BrandMark from "@/components/BrandMark";
import BrandLockup from "@/components/BrandLockup";
import JoinForm from "@/components/join/JoinForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تقديم على مجموعة",
  robots: { index: false, follow: false },
};

/**
 * صفحة التقديم العامة: الطالب بيملا بياناته من لينك المجموعة،
 * والطلب بيروح للمدرس يقبله أو يرفضه. مفيش حساب بيتعمل هنا.
 */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: invite } = await admin
    .from("group_invites")
    .select("id, is_open, expires_at, teacher_id, group_id")
    .eq("token", token)
    .abortSignal(AbortSignal.timeout(5000))
    .maybeSingle<{
      id: string;
      is_open: boolean;
      expires_at: string | null;
      teacher_id: string;
      group_id: string | null;
    }>();

  const closed =
    !invite
    || !invite.is_open
    || Boolean(invite.expires_at && new Date(invite.expires_at).getTime() < Date.now());

  let teacherName = "";
  let groupName = "";
  if (invite) {
    const [{ data: teacher }, { data: group }] = await Promise.all([
      admin.from("teachers").select("name").eq("id", invite.teacher_id).abortSignal(AbortSignal.timeout(5000)).maybeSingle<{ name: string }>(),
      invite.group_id
        ? admin.from("groups").select("name").eq("id", invite.group_id).abortSignal(AbortSignal.timeout(5000)).maybeSingle<{ name: string }>()
        : Promise.resolve({ data: null }),
    ]);
    teacherName = teacher?.name ?? "";
    groupName = (group as { name?: string } | null)?.name ?? "";
  }

  return (
    <main className="min-h-screen bg-surface-muted">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-page items-center gap-2 px-4 text-sky-600 sm:px-6">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white">
            <BrandMark className="h-[20px] w-[20px]" />
          </span>
          <BrandLockup />
        </div>
      </header>

      <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        {closed ? (
          <section className="card px-5 py-8 text-center">
            <h1 className="text-lg font-extrabold text-ink">اللينك ده مش شغال</h1>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              ممكن اللينك يكون قديم أو التقديم على المجموعة اتقفل. كلّم المدرس وهو يبعتلك لينك جديد.
            </p>
          </section>
        ) : (
          <>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">قدّم على المجموعة</h1>
            <p className="mt-2 text-sm leading-7 text-ink-soft">
              {groupName ? `مجموعة ${groupName}` : "مجموعة"}
              {teacherName ? ` مع ${teacherName}` : ""}. املا بياناتك والمدرس هيراجع الطلب
              ويقولك المقبول أو المرفوض.
            </p>
            <JoinForm token={token} />
          </>
        )}
      </div>
    </main>
  );
}
