import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import {
  evaluateVideoGate,
  newLectureKey,
  presignedUploadUrl,
  sniffAssetKind,
  verifyUploadedObject,
  videoPlaybackConfigured,
  videoStorageConfigured,
  MAX_ASSET_BYTES,
} from "@/lib/video-provider";
import {
  activeSeatCount,
  auditVideo,
  notifyLectureGroup,
  openSubscription,
  subscriptionLive,
  teacherIsPro,
  videoSettings,
  videosThisMonth,
} from "@/lib/video-server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * قسم الفيديو للمدرس: نظرة عامة (باقة/اتفاق/مقاعد/محاضرات/تحليل)
 * وإجراءات محروسة بملكية المدرس. القسم للاحترافية فقط، والتفعيل
 * بالاتفاق (فيديوهات/شهر + مقاعد) باعتماد المالك، والمقاعد بطلب
 * مدفوع يدويًا بسعر كل طالب من إعدادات الفيديو — لا شيء مفتوح.
 */

async function authorize() {
  try {
    return { auth: await requireApiAuth("dashboard.view"), response: null };
  } catch (error) {
    const response =
      authErrorResponse(error) ??
      Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 });
    return { auth: null, response };
  }
}

export async function GET() {
  const { auth, response } = await authorize();
  if (!auth) return response;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const [settings, sub, isPro] = await Promise.all([
    videoSettings(admin),
    openSubscription(auth.teacherId, admin),
    teacherIsPro(auth.teacherId),
  ]);

  const [groups, lectures, seats, students, orders] = await Promise.all([
    admin.from("groups").select("id, name, grade_level").eq("teacher_id", auth.teacherId).order("name"),
    admin
      .from("video_lectures")
      .select("id, group_id, title, description, status, duration_seconds, width, height, original_size_bytes, compressed_size_bytes, gate, homework_assessment_id, exam_assessment_id, published_at, expires_at, created_at")
      .eq("teacher_id", auth.teacherId)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("video_seat_assignments")
      .select("id, student_id, assigned_at")
      .eq("teacher_id", auth.teacherId)
      .is("released_at", null),
    admin
      .from("students")
      .select("id, name, student_code, group_id, portal_user_id, is_active")
      .eq("teacher_id", auth.teacherId)
      .eq("is_active", true)
      .order("name")
      .limit(1000),
    admin
      .from("video_orders")
      .select("id, kind, quantity, amount, status, created_at")
      .eq("teacher_id", auth.teacherId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const lectureRows = lectures.data ?? [];
  const lectureIds = lectureRows.map((l: { id: string }) => l.id);
  let analytics: Record<string, unknown>[] = [];
  if (lectureIds.length > 0) {
    const [sessions, entitlements] = await Promise.all([
      admin
        .from("video_playback_sessions")
        .select("lecture_id, student_id, watched_seconds, max_position_seconds, started_at, ended_at, segments")
        .in("lecture_id", lectureIds)
        .limit(5000),
      admin
        .from("video_view_entitlements")
        .select("lecture_id, student_id, views_total, views_used")
        .in("lecture_id", lectureIds)
        .limit(5000),
    ]);
    const studentName = new Map(
      (students.data ?? []).map((s: { id: string; name: string }) => [s.id, s.name])
    );
    analytics = lectureRows.map((lecture: { id: string; duration_seconds: number | null }) => {
      const rows = (sessions.data ?? []).filter(
        (s: { lecture_id: string }) => s.lecture_id === lecture.id
      );
      const ents = (entitlements.data ?? []).filter(
        (e: { lecture_id: string }) => e.lecture_id === lecture.id
      );
      const byStudent = new Map<string, { watched: number; sessions: number; maxPosition: number }>();
      for (const row of rows) {
        const current = byStudent.get(row.student_id) ?? { watched: 0, sessions: 0, maxPosition: 0 };
        current.watched += Number(row.watched_seconds ?? 0);
        current.sessions += 1;
        current.maxPosition = Math.max(current.maxPosition, Number(row.max_position_seconds ?? 0));
        byStudent.set(row.student_id, current);
      }
      const duration = Number(lecture.duration_seconds ?? 0);
      return {
        lectureId: lecture.id,
        viewers: byStudent.size,
        sessions: rows.length,
        avgCompletionPct:
          duration > 0 && byStudent.size > 0
            ? Math.round(
                ([...byStudent.values()].reduce(
                  (sum, s) => sum + Math.min(100, (s.watched / duration) * 100),
                  0
                ) / byStudent.size) * 10
              ) / 10
            : 0,
        exhausted: ents.filter(
          (e: { views_total: number; views_used: number }) => e.views_used >= e.views_total
        ).length,
        students: [...byStudent.entries()].map(([studentId, value]) => {
          const ent = ents.find((e: { student_id: string }) => e.student_id === studentId);
          return {
            studentId,
            name: studentName.get(studentId) ?? "طالب",
            watchedSeconds: Math.round(value.watched),
            sessions: value.sessions,
            completionPct:
              duration > 0 ? Math.min(100, Math.round((value.watched / duration) * 100)) : 0,
            viewsUsed: ent?.views_used ?? 0,
            viewsTotal: ent?.views_total ?? settings.views_per_lecture,
          };
        }),
      };
    });
  }

  const [{ data: usedCodes }, { data: reactivationOrders }] = await Promise.all([
    admin.from("video_reactivation_codes").select("price, teacher_commission_amount, owner_amount").eq("teacher_id", auth.teacherId).eq("status", "used"),
    admin.from("video_orders").select("amount, teacher_commission_amount, owner_amount").eq("teacher_id", auth.teacherId).eq("kind", "reactivation").eq("status", "approved"),
  ]);
  const reactivationEarnings = {
    gross: [...(usedCodes ?? []), ...(reactivationOrders ?? [])].reduce((sum: number, row: { price?: number; amount?: number }) => sum + Number(row.price ?? row.amount ?? 0), 0),
    teacherCommission: [...(usedCodes ?? []), ...(reactivationOrders ?? [])].reduce((sum: number, row: { teacher_commission_amount?: number }) => sum + Number(row.teacher_commission_amount ?? 0), 0),
    ownerAmount: [...(usedCodes ?? []), ...(reactivationOrders ?? [])].reduce((sum: number, row: { owner_amount?: number }) => sum + Number(row.owner_amount ?? 0), 0),
  };

  return Response.json({
    ok: true,
    isPro,
    reactivationEarnings,
    settings,
    subscription: sub,
    subscriptionLive: subscriptionLive(sub),
    storageConfigured: videoStorageConfigured(),
    playbackConfigured: videoPlaybackConfigured(),
    videosThisMonth: await videosThisMonth(auth.teacherId, admin),
    seatsUsed: (seats.data ?? []).length,
    groups: groups.data ?? [],
    lectures: lectureRows,
    seats: seats.data ?? [],
    students: students.data ?? [],
    orders: orders.data ?? [],
    analytics,
  });
}

const actionSchema = z.object({
  action: z.enum([
    "request_activation",
    "request_seats",
    "request_videos",
    "assign_seat",
    "release_seat",
    "create_lecture",
    "complete_upload",
    "publish_lecture",
    "archive_lecture",
    "delete_lecture",
    "create_code",
    "grant_views",
    "create_quiz",
  ]),
  quantity: z.number().int().min(1).max(100000).optional(),
  studentId: uuidSchema.optional(),
  lectureId: uuidSchema.optional(),
  groupId: uuidSchema.optional(),
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  probe: z
    .object({
      mimeType: z.string().max(80),
      sizeBytes: z.number().positive(),
      durationSeconds: z.number().positive(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      originalSizeBytes: z.number().positive().optional(),
      compressedInBrowser: z.boolean().optional(),
    })
    .optional(),
  kind: z.enum(["homework", "exam"]).optional(),
  durationMinutes: z.number().int().min(1).max(600).optional(),
  deadline: z.string().datetime({ offset: true }).optional(),
  questions: z
    .array(
      z.object({
        prompt: z.string().trim().min(1).max(4000),
        type: z.enum(["mcq", "essay"]),
        options: z.array(z.string().trim().min(1).max(500)).max(8).optional(),
        correctIndex: z.number().int().min(0).max(7).nullable().optional(),
        points: z.number().positive().max(100).default(1),
        imagePath: z.string().max(512).nullable().optional(),
      })
    )
    .min(1)
    .max(200)
    .optional(),
});

export async function POST(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;
  if (!(await allowRequest("video-teacher", auth.teacherId, 3600, 300))) {
    return Response.json({ error: "وصلت لحد العمليات في الساعة." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  }
  const input = parsed.data;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const settings = await videoSettings(admin);
  const sub = await openSubscription(auth.teacherId, admin);
  const live = subscriptionLive(sub);

  if (input.action === "request_activation") {
    if (!(await teacherIsPro(auth.teacherId))) {
      return Response.json(
        { error: "قسم الفيديو متاح لباقة الاحترافية فقط. رقّي باقتك الأول." },
        { status: 403 }
      );
    }
    if (sub) return Response.json({ error: "عندك طلب أو اشتراك فيديو قائم بالفعل." }, { status: 409 });
    const { data, error } = await admin
      .from("video_addon_subscriptions")
      .insert({
        teacher_id: auth.teacherId,
        status: "pending",
        agreed_videos_per_month: input.quantity ?? 4,
        agreed_seats: settings.included_seats ?? 0,
        base_price: settings.launch_offer ? settings.base_price : settings.list_price,
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error) return Response.json({ error: "مقدرناش نسجل الطلب." }, { status: 500 });
    await admin.from("video_orders").insert({
      kind: "addon_activation",
      teacher_id: auth.teacherId,
      quantity: 1,
      amount: settings.launch_offer ? settings.base_price : settings.list_price,
      created_by: auth.userId,
    });
    await auditVideo("teacher", auth.userId, "request_activation", "video_subscription", data.id, {}, admin);
    return Response.json({ ok: true, subscription: data });
  }

  if (!sub) return Response.json({ error: "قسم الفيديو مش مفعّل على حسابك." }, { status: 403 });

  if (input.action === "request_seats" || input.action === "request_videos") {
    const quantity = input.quantity ?? 1;
    const amount = input.action === "request_seats" ? quantity * settings.extra_seat_price : 0;
    const { data, error } = await admin
      .from("video_orders")
      .insert({
        kind: input.action === "request_seats" ? "seat_increase" : "video_increase",
        teacher_id: auth.teacherId,
        quantity,
        amount,
        created_by: auth.userId,
      })
      .select("*")
      .single();
    if (error) return Response.json({ error: "مقدرناش نسجل الطلب." }, { status: 500 });
    return Response.json({ ok: true, order: data });
  }

  if (input.action === "assign_seat" || input.action === "release_seat") {
    if (!input.studentId) return Response.json({ error: "اختار الطالب." }, { status: 400 });
    const { data: student } = await admin
      .from("students")
      .select("id, portal_user_id, is_active")
      .eq("id", input.studentId)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();
    if (!student) return Response.json({ error: "الطالب مش موجود." }, { status: 404 });
    if (input.action === "assign_seat") {
      if (!live) return Response.json({ error: "اشتراك الفيديو مش نشط." }, { status: 403 });
      if (!student.portal_user_id) {
        return Response.json(
          { error: "الطالب ده مش مربوط بحساب بوابة، فمش هيقدر يشاهد. اربطه الأول قبل ما تحجز له مقعد." },
          { status: 422 }
        );
      }
      const used = await activeSeatCount(auth.teacherId, admin);
      if (used >= sub.agreed_seats) {
        return Response.json(
          { error: `مقاعدك المتفق عليها ${sub.agreed_seats} وكلها مشغولة. اطلب مقاعد مدفوعة (${settings.extra_seat_price} جنيه لكل طالب فوق الباقة).` },
          { status: 409 }
        );
      }
      const { error } = await admin.from("video_seat_assignments").insert({
        subscription_id: sub.id,
        teacher_id: auth.teacherId,
        student_id: input.studentId,
      });
      if (error) return Response.json({ error: "الطالب ده عنده مقعد بالفعل." }, { status: 409 });
    } else {
      await admin
        .from("video_seat_assignments")
        .update({ released_at: new Date().toISOString() })
        .eq("teacher_id", auth.teacherId)
        .eq("student_id", input.studentId)
        .is("released_at", null);
    }
    await auditVideo("teacher", auth.userId, input.action, "video_seat", input.studentId, {}, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "create_lecture") {
    if (!live) return Response.json({ error: "اشتراك الفيديو مش نشط. التفعيل باعتماد المالك بعد الاتفاق." }, { status: 403 });
    if (!input.groupId || !input.title || !input.probe) {
      return Response.json({ error: "اختار مجموعة واحدة وعنوان وملف فيديو." }, { status: 400 });
    }
    const { data: group } = await admin
      .from("groups")
      .select("id")
      .eq("id", input.groupId)
      .eq("teacher_id", auth.teacherId)
      .maybeSingle();
    if (!group) return Response.json({ error: "المجموعة مش موجودة." }, { status: 404 });
    const usedVideos = await videosThisMonth(auth.teacherId, admin);
    if (usedVideos >= sub.agreed_videos_per_month) {
      return Response.json(
        { error: `وصلت لعدد فيديوهات الشهر المتفق عليه (${sub.agreed_videos_per_month}). اطلب زيادة من المالك.` },
        { status: 409 }
      );
    }
    const gate = evaluateVideoGate(input.probe);
    if (!gate.ok) return Response.json({ error: gate.errors[0], gate }, { status: 422 });

    const { data: lecture, error } = await admin
      .from("video_lectures")
      .insert({
        teacher_id: auth.teacherId,
        group_id: input.groupId,
        title: input.title,
        description: input.description ?? null,
        status: videoStorageConfigured() ? "uploading" : "pending_provider",
        original_size_bytes: input.probe.originalSizeBytes ?? input.probe.sizeBytes,
        compressed_size_bytes: input.probe.sizeBytes,
        duration_seconds: input.probe.durationSeconds,
        width: input.probe.width,
        height: input.probe.height,
        mime_type: input.probe.mimeType,
        gate: { ...gate, compressedInBrowser: Boolean(input.probe.compressedInBrowser) },
      })
      .select("*")
      .single();
    if (error) return Response.json({ error: "مقدرناش نعمل المحاضرة." }, { status: 500 });

    const key = newLectureKey(auth.teacherId, lecture.id, input.probe.mimeType);
    await admin.from("video_lectures").update({ provider_key: key }).eq("id", lecture.id);
    await auditVideo("teacher", auth.userId, "create_lecture", "video_lecture", lecture.id, { gate }, admin);
    return Response.json({
      ok: true,
      lecture: { ...lecture, provider_key: key },
      gate,
      uploadUrl: presignedUploadUrl(key),
      storageConfigured: videoStorageConfigured(),
      message: videoStorageConfigured()
        ? "عدّى بوابة الضغط والفحص. ارفع الملف بالرابط الموقّع."
        : "عدّى بوابة الضغط والفحص واتسجلت المحاضرة، لكن تخزين Cloudflare لسه مش مربوط بمفاتيح، فالرفع واقف بأمان لحد ما تتحط.",
    });
  }

  // باقي الإجراءات على محاضرة مملوكة للمدرس.
  if (!input.lectureId) return Response.json({ error: "اختار المحاضرة." }, { status: 400 });
  const { data: lecture } = await admin
    .from("video_lectures")
    .select("*")
    .eq("id", input.lectureId)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();
  if (!lecture) return Response.json({ error: "المحاضرة مش موجودة." }, { status: 404 });

  if (input.action === "complete_upload") {
    if (!videoStorageConfigured() || !lecture.provider_key) {
      return Response.json(
        { error: "تخزين Cloudflare لسه مش مربوط، فالمحاضرة في حالة انتظار آمنة." },
        { status: 409 }
      );
    }
    const verified = await verifyUploadedObject(lecture.provider_key);
    if (!verified.ok) return Response.json({ error: "الملف ما وصلش التخزين. ارفعه تاني." }, { status: 422 });
    await admin
      .from("video_lectures")
      .update({
        status: "ready",
        compressed_size_bytes: verified.sizeBytes ?? lecture.compressed_size_bytes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id);
    return Response.json({ ok: true, sizeBytes: verified.sizeBytes });
  }

  if (input.action === "publish_lecture") {
    if (!live) return Response.json({ error: "اشتراك الفيديو مش نشط." }, { status: 403 });
    if (lecture.status !== "ready" && lecture.status !== "archived") {
      return Response.json(
        { error: "المحاضرة لسه مش جاهزة للنشر (الرفع/الفحص ما كملش)." },
        { status: 409 }
      );
    }
    const expires = new Date(Date.now() + settings.retention_days * 86400000);
    const linkedAssessmentIds = [lecture.homework_assessment_id, lecture.exam_assessment_id].filter(Boolean);
    if (linkedAssessmentIds.length) {
      const { data: linked } = await admin
        .from("assessments")
        .select("id, deadline, duration_minutes, published_at")
        .in("id", linkedAssessmentIds);
      const incomplete = (linked ?? []).some(
        (row: any) => !row.duration_minutes || !row.deadline || new Date(row.deadline).getTime() <= Date.now()
      );
      if (incomplete) {
        return Response.json(
          { error: "واجب/امتحان المحاضرة ناقص مدة أو موعد تسليم صالح. عدّله قبل نشر المحاضرة." },
          { status: 409 }
        );
      }
    }
    await admin
      .from("video_lectures")
      .update({
        status: "published",
        published_at: new Date().toISOString(),
        expires_at: expires.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id);
    if (linkedAssessmentIds.length) {
      await admin
        .from("assessments")
        .update({ published_at: new Date().toISOString() })
        .in("id", linkedAssessmentIds)
        .is("published_at", null)
        .gt("deadline", new Date().toISOString());
    }
    await notifyLectureGroup(
      auth.teacherId,
      lecture.group_id,
      "محاضرة فيديو جديدة",
      `نزلت محاضرة «${lecture.title}» لمجموعتك. عندك ${settings.views_per_lecture} مرات مشاهدة، والخروج من المشاهدة بيستهلك مرة.`,
      admin
    );
    await auditVideo("teacher", auth.userId, "publish_lecture", "video_lecture", lecture.id, {}, admin);
    return Response.json({ ok: true, expiresAt: expires.toISOString() });
  }

  if (input.action === "archive_lecture" || input.action === "delete_lecture") {
    await admin
      .from("video_lectures")
      .update({
        status: input.action === "delete_lecture" ? "deleted" : "archived",
        deleted_at: input.action === "delete_lecture" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id);
    await auditVideo("teacher", auth.userId, input.action, "video_lecture", lecture.id, {}, admin);
    return Response.json({ ok: true });
  }

  if (input.action === "create_code") {
    await auditVideo("teacher", auth.userId, "create_code_forbidden", "video_lecture", lecture.id, {}, admin);
    return Response.json(
      { error: "كود إعادة التفعيل بيطلعه المالك بس، وفلوسه للمالك. نسبتك الاختيارية بيحددها المالك من إعداداته." },
      { status: 403 }
    );
  }

  if (input.action === "grant_views") {
    // منح مرات إضافية = إعادة تفعيل مدفوعة، والمالك وحده صاحبها؛ المدرس لا يمنح مجانًا.
    await auditVideo("teacher", auth.userId, "grant_views_forbidden", "video_lecture", lecture.id, { studentId: input.studentId ?? null }, admin);
    return Response.json(
      { error: "المرات الإضافية بتتفتح بكود إعادة تفعيل بيطلعه المالك بس، وفلوسه للمالك." },
      { status: 403 }
    );
  }

  if (input.action === "create_quiz") {
    if (!input.kind || !input.questions?.length) {
      return Response.json({ error: "حدد واجب ولا امتحان وضيف أسئلة." }, { status: 400 });
    }
    if (!input.durationMinutes || !input.deadline) {
      return Response.json({ error: "حدد مدة الحل وموعد التسليم قبل النشر." }, { status: 400 });
    }
    const deadlineMs = new Date(input.deadline).getTime();
    if (!Number.isFinite(deadlineMs) || deadlineMs <= Date.now() + input.durationMinutes * 60_000) {
      return Response.json(
        { error: "موعد التسليم لازم يكون بعد مدة الحل من دلوقتي على الأقل." },
        { status: 422 }
      );
    }
    if (lecture.expires_at && deadlineMs > new Date(lecture.expires_at).getTime()) {
      return Response.json({ error: "موعد التسليم بعد حذف المحاضرة. قرّبه قبل انتهاء المحاضرة." }, { status: 422 });
    }
    const existingAssessmentId =
      input.kind === "homework" ? lecture.homework_assessment_id : lecture.exam_assessment_id;
    if (existingAssessmentId) {
      return Response.json({ error: "المحاضرة مربوطة بالفعل بواجب/امتحان من النوع ده." }, { status: 409 });
    }
    for (const question of input.questions) {
      if (question.type === "mcq") {
        if (!question.options || question.options.length < 2) {
          return Response.json({ error: "كل سؤال اختياري لازم له اختيارين على الأقل." }, { status: 422 });
        }
        if (question.correctIndex == null || question.correctIndex >= question.options.length) {
          return Response.json({ error: "حدد الإجابة الصح لكل سؤال اختياري." }, { status: 422 });
        }
      }
      if (question.imagePath && !question.imagePath.startsWith(`${auth.teacherId}/`)) {
        return Response.json({ error: "مسار صورة السؤال مش مظبوط." }, { status: 422 });
      }
    }
    const totalMarks = input.questions.reduce((sum, q) => sum + q.points, 0);
    const hasEssay = input.questions.some((q) => q.type === "essay");
    const { data: assessment, error } = await admin
      .from("assessments")
      .insert({
        teacher_id: auth.teacherId,
        group_id: lecture.group_id,
        title: input.title ?? `${input.kind === "homework" ? "واجب" : "امتحان"} محاضرة: ${lecture.title}`,
        type: input.kind === "homework" ? "quiz" : "mock_exam",
        total_marks: totalMarks,
        answer_mode: hasEssay ? "mcq_essay" : "mcq",
        duration_minutes: input.durationMinutes,
        deadline: new Date(deadlineMs).toISOString(),
        expected_question_count: input.questions.length,
        published_at: lecture.status === "published" ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    if (error) return Response.json({ error: "مقدرناش نعمل الكويز الإلكتروني." }, { status: 500 });
    const rows = input.questions.map((question, index) => ({
      assessment_id: assessment.id,
      position: index + 1,
      prompt: question.prompt,
      options: question.type === "mcq" ? question.options : [],
      correct_index: question.type === "mcq" ? question.correctIndex : null,
      points: question.points,
      question_type: question.type,
      image_path: question.imagePath ?? null,
    }));
    const { error: questionsError } = await admin.from("assessment_questions").insert(rows);
    if (questionsError) {
      await admin.from("assessments").delete().eq("id", assessment.id);
      return Response.json({ error: "مقدرناش نحفظ الأسئلة." }, { status: 500 });
    }
    await admin
      .from("video_lectures")
      .update(
        input.kind === "homework"
          ? { homework_assessment_id: assessment.id }
          : { exam_assessment_id: assessment.id }
      )
      .eq("id", lecture.id);
    const published = lecture.status === "published";
    if (published) {
      await notifyLectureGroup(
        auth.teacherId,
        lecture.group_id,
        input.kind === "homework" ? "واجب محاضرة جديد" : "امتحان محاضرة جديد",
        `${input.kind === "homework" ? "واجب" : "امتحان"} «${lecture.title}» اتنشر لمجموعتك: ${rows.length} سؤال في ${input.durationMinutes} دقيقة، وآخر تسليم ${new Date(deadlineMs).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })}.`,
        admin
      );
    }
    await auditVideo("teacher", auth.userId, "create_quiz", "video_lecture", lecture.id, { kind: input.kind, count: rows.length, durationMinutes: input.durationMinutes, deadline: input.deadline, published }, admin);
    return Response.json({
      ok: true,
      assessmentId: assessment.id,
      questionCount: rows.length,
      durationMinutes: input.durationMinutes,
      deadline: new Date(deadlineMs).toISOString(),
      published,
    });
  }

  return Response.json({ error: "إجراء غير معروف." }, { status: 400 });
}

/** رفع ملف شرح/تدريب أو صورة سؤال: فحص بايتات حقيقي وحجم، bucket خاص. */
export async function PUT(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const lectureId = String(form?.get("lectureId") ?? "");
  const kind = String(form?.get("kind") ?? "explanation");
  const title = String(form?.get("title") ?? "").trim();
  if (!(file instanceof File) || !lectureId) {
    return Response.json({ error: "اختار ملف ومحاضرة." }, { status: 400 });
  }
  if (file.size > MAX_ASSET_BYTES) {
    return Response.json({ error: "الملف أكبر من 25MB. اضغطه الأول." }, { status: 422 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffAssetKind(bytes);
  if (!sniffed) {
    return Response.json(
      { error: "نوع الملف الحقيقي مش مدعوم. المسموح PDF أو صورة PNG/JPG/WebP بعد الفحص." },
      { status: 422 }
    );
  }
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const { data: lecture } = await admin
    .from("video_lectures")
    .select("id, teacher_id")
    .eq("id", lectureId)
    .eq("teacher_id", auth.teacherId)
    .maybeSingle();
  if (!lecture) return Response.json({ error: "المحاضرة مش موجودة." }, { status: 404 });

  const ext = sniffed === "jpeg" ? "jpg" : sniffed;
  const path = `${auth.teacherId}/${lectureId}/${randomBytes(8).toString("hex")}.${ext}`;
  const mime = sniffed === "pdf" ? "application/pdf" : `image/${sniffed}`;
  const { error: uploadError } = await admin.storage
    .from("video-assets")
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) return Response.json({ error: "مقدرناش نرفع الملف." }, { status: 500 });

  if (kind === "question_image") {
    return Response.json({ ok: true, imagePath: path, sniffed });
  }
  const { data, error } = await admin
    .from("video_lecture_assets")
    .insert({
      lecture_id: lectureId,
      teacher_id: auth.teacherId,
      kind: ["explanation", "training", "other"].includes(kind) ? kind : "explanation",
      title: title || file.name.slice(0, 200),
      storage_path: path,
      mime_type: mime,
      size_bytes: file.size,
      gate: { sniffed, checkedBytes: true },
    })
    .select("*")
    .single();
  if (error) return Response.json({ error: "الملف اترفع بس ما اتسجلش." }, { status: 500 });
  return Response.json({ ok: true, asset: data });
}
