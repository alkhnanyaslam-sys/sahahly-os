import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth, type AuthContext } from "@/lib/auth";
import { firstZodError } from "@/lib/validation";
import { guardTeacherSubjectRequest } from "@/lib/teacher-subject-lock-server";

export const runtime = "nodejs";

/**
 * روابط انضمام المجموعات: كل مجموعة لها رابط /join/<token> وQR وكود،
 * والطالب اللي يبعت من الرابط بيظهر في طلبات التقديم والمدرس يوافق أو يرفض.
 * كل العمليات مقيّدة بـ teacher_id الخاص بصاحب الجلسة، والمجموعة لازم
 * تكون بتاعته هو. لو جدول group_invites مش موجود في قاعدة البيانات،
 * الرد available:false والواجهة تعرض حالة صادقة من غير ما تقع.
 */

const TABLE = "group_invites";

// عمر رابط الانضمام الجديد: 90 يومًا من إنشائه/تجديده، وبعدها يقف
// لوحده والمدرس يعمل رابطًا جديدًا. الروابط القديمة اللي بلا تاريخ
// انتهاء ما بتتكسرش فجأة — بتفضل شغالة لحد ما المدرس يجدّد بنفسه،
// وساعتها كل القديم بيبطل فورًا (تحذير صريح في الواجهة قبل التجديد).
const INVITE_TTL_DAYS = 90;

const createSchema = z.object({ group_id: z.string().uuid() });
const toggleSchema = z.object({ group_id: z.string().uuid(), is_open: z.boolean() });

interface InviteRow {
  id: string;
  group_id: string;
  token: string;
  is_open: boolean;
  expires_at: string | null;
  created_at: string | null;
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || (error.message ?? "").includes(TABLE);
}

function newToken(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

async function authorize(): Promise<
  { auth: AuthContext; response: null } | { auth: null; response: Response }
> {
  try {
    return { auth: await requireApiAuth("students.manage"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك. اعمل تسجيل خروج وادخل تاني." }, { status: 500 });
    return { auth: null, response };
  }
}

async function ownGroup(teacherId: string, groupId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("groups")
    .select("id, name")
    .eq("id", groupId)
    .eq("teacher_id", teacherId)
    .maybeSingle();
  return data;
}

function invitesTable() {
  const admin = createAdminClient();
  // group_invites مش في أنواع قاعدة البيانات المولّدة.
  return admin.from(TABLE) as any;
}

export async function GET(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    new URL(request.url).searchParams
  );
  if (subjectGuard) return subjectGuard;

  const admin = createAdminClient();
  const [groupsResult, invitesResult] = await Promise.all([
    admin.from("groups").select("id, name, grade_level").eq("teacher_id", auth.teacherId).order("name"),
    invitesTable()
      .select("id, group_id, token, is_open, expires_at, created_at")
      .eq("teacher_id", auth.teacherId)
      .order("created_at", { ascending: false }),
  ]);

  if (invitesResult.error) {
    if (isMissingTable(invitesResult.error)) {
      return Response.json({ available: false, message: "يتفعل بعد تحديث قاعدة البيانات." });
    }
    return Response.json({ error: "مقدرناش نقرأ روابط الانضمام. جرّب تاني." }, { status: 500 });
  }

  const latestByGroup = new Map<string, InviteRow>();
  for (const invite of (invitesResult.data ?? []) as InviteRow[]) {
    if (!latestByGroup.has(invite.group_id)) latestByGroup.set(invite.group_id, invite);
  }

  return Response.json({
    available: true,
    groups: (groupsResult.data ?? []).map((group) => {
      const invite = latestByGroup.get(group.id as string);
      return {
        id: group.id,
        name: group.name,
        gradeLevel: group.grade_level,
        invite: invite
          ? { token: invite.token, isOpen: invite.is_open, expiresAt: invite.expires_at }
          : null,
      };
    }),
  });
}

/**
 * إنشاء رابط انضمام أو تجديده.
 * التجديد بيبطل **كل** الروابط القديمة للمجموعة، مش أحدث صف بس:
 * لو فيه صفوف مكررة من سباق إنشاء قديم، توكناتها كانت بتفضل شغالة
 * بعد التجديد لأن صفحة الانضمام بتدور بالتوكن في أي صف.
 */
export async function POST(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;
  if (auth.readOnly) {
    return Response.json({ error: "الحساب شغال للقراءة بس دلوقتي. فعّل اشتراكك للمتابعة." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  const group = await ownGroup(auth.teacherId, parsed.data.group_id);
  if (!group) return Response.json({ error: "المجموعة دي مش موجودة في حسابك." }, { status: 404 });

  const token = newToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000).toISOString();
  const { data: existingRows, error: readError } = await invitesTable()
    .select("id")
    .eq("teacher_id", auth.teacherId)
    .eq("group_id", parsed.data.group_id)
    .order("created_at", { ascending: false });
  if (readError) {
    if (isMissingTable(readError)) {
      return Response.json({ available: false, message: "يتفعل بعد تحديث قاعدة البيانات." }, { status: 503 });
    }
    return Response.json({ error: "مقدرناش نعمل الرابط. جرّب تاني." }, { status: 500 });
  }

  const rows = (existingRows ?? []) as Array<{ id: string }>;
  const latest = rows[0] ?? null;

  if (latest && rows.length > 1) {
    // إبطال كل الصفوف الأقدم أولًا: قفل + انتهاء فوري، فتوكناتها
    // تموت حتى لو خطوة تحديث الصف الأحدث فشلت بعدها (ساعتها الرابط
    // الحالي يفضل شغال والمدرس يعيد التجديد).
    const { error: revokeError } = await invitesTable()
      .update({ is_open: false, expires_at: now.toISOString() })
      .eq("teacher_id", auth.teacherId)
      .eq("group_id", parsed.data.group_id)
      .neq("id", latest.id);
    if (revokeError) {
      if (isMissingTable(revokeError)) {
        return Response.json({ available: false, message: "يتفعل بعد تحديث قاعدة البيانات." }, { status: 503 });
      }
      return Response.json({ error: "مقدرناش نبطل الروابط القديمة. جرّب تاني." }, { status: 500 });
    }
  }

  const result = latest
    ? await invitesTable()
        .update({ token, is_open: true, expires_at: expiresAt })
        .eq("id", latest.id)
        .eq("teacher_id", auth.teacherId)
    : await invitesTable().insert({
        teacher_id: auth.teacherId,
        group_id: parsed.data.group_id,
        token,
        is_open: true,
        expires_at: expiresAt,
      });

  if (result.error) {
    if (isMissingTable(result.error)) {
      return Response.json({ available: false, message: "يتفعل بعد تحديث قاعدة البيانات." }, { status: 503 });
    }
    return Response.json({ error: "مقدرناش نعمل الرابط. جرّب تاني." }, { status: 500 });
  }
  return Response.json({
    available: true,
    groupId: parsed.data.group_id,
    token,
    isOpen: true,
    expiresAt,
    revokedOldLinks: Math.max(0, rows.length - 1),
  });
}

/** فتح/قفل التقديم على مجموعة من غير تغيير الرابط. */
export async function PATCH(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "البيانات مش مظبوطة. حدّث الصفحة وجرّب تاني." }, { status: 400 });
  }
  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });

  const subjectGuard = await guardTeacherSubjectRequest(
    auth.teacherId,
    body as Record<string, unknown>
  );
  if (subjectGuard) return subjectGuard;

  const group = await ownGroup(auth.teacherId, parsed.data.group_id);
  if (!group) return Response.json({ error: "المجموعة دي مش موجودة في حسابك." }, { status: 404 });

  const { error } = await invitesTable()
    .update({ is_open: parsed.data.is_open })
    .eq("teacher_id", auth.teacherId)
    .eq("group_id", parsed.data.group_id);
  if (error) {
    if (isMissingTable(error)) {
      return Response.json({ available: false, message: "يتفعل بعد تحديث قاعدة البيانات." }, { status: 503 });
    }
    return Response.json({ error: "مقدرناش نغيّر حالة التقديم. جرّب تاني." }, { status: 500 });
  }
  return Response.json({ available: true, groupId: parsed.data.group_id, isOpen: parsed.data.is_open });
}
