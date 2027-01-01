import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { authErrorResponse, requireApiAuth } from "@/lib/auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  evaluateVideoGate,
  initiateMultipartUpload,
  listMultipartParts,
  newLectureKey,
  planMultipartUpload,
  presignedMultipartPartUrl,
  presignedUploadUrl,
  sniffAssetKind,
  verifyUploadedObject,
  videoPlaybackConfigured,
  videoStorageConfigured,
  MAX_ASSET_BYTES,
  VIDEO_UPLOAD_PART_SIZE_BYTES,
  type CompletedMultipartPart,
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

export async function GET(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  if (new URL(request.url).searchParams.get("uploads") === "1") {
    const { data: uploads } = await admin
      .from("video_lectures")
      .select("id, course_id, group_id, title, status, compressed_size_bytes, mime_type, client_upload_id, upload_part_size_bytes, upload_total_parts, upload_completed_parts, upload_uploaded_bytes, upload_error, upload_updated_at, created_at")
      .eq("teacher_id", auth.teacherId)
      .in("status", ["uploading", "upload_failed", "pending_provider"])
      .order("upload_updated_at", { ascending: false, nullsFirst: false })
      .limit(20);
    return Response.json({ ok: true, uploads: uploads ?? [] });
  }
  const [settings, sub, isPro] = await Promise.all([
    videoSettings(admin),
    openSubscription(auth.teacherId, admin),
    teacherIsPro(auth.teacherId),
  ]);

  const [groups, courses, lectures, seats, students, orders] = await Promise.all([
    admin.from("groups").select("id, name, grade_level").eq("teacher_id", auth.teacherId).order("name"),
    admin.from("video_courses").select("id, group_id, title, description, cover_path, sort_order, status, created_at").eq("teacher_id", auth.teacherId).neq("status", "archived").order("sort_order").order("created_at"),
    admin
      .from("video_lectures")
      .select("id, course_id, sort_order, group_id, title, description, status, duration_seconds, width, height, original_size_bytes, compressed_size_bytes, gate, homework_assessment_id, exam_assessment_id, published_at, expires_at, created_at, client_upload_id, upload_part_size_bytes, upload_total_parts, upload_completed_parts, upload_uploaded_bytes, upload_error, upload_updated_at")
      .eq("teacher_id", auth.teacherId)
      .neq("status", "deleted")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(500),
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

  const courseRows = [];
  for (const course of courses.data ?? []) {
    const { data: signed } = course.cover_path
      ? await admin.storage.from("video-assets").createSignedUrl(course.cover_path, 3600)
      : { data: null };
    courseRows.push({ ...course, cover_path: undefined, coverUrl: signed?.signedUrl ?? null });
  }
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
    courses: courseRows,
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
    "create_course",
    "update_course",
    "move_course",
    "move_lecture",
    "assign_lecture_course",
    "create_lecture",
    "upload_session",
    "upload_part_complete",
    "upload_failed",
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
  clientUploadId: uuidSchema.optional(),
  partNumber: z.number().int().min(1).max(10000).optional(),
  etag: z.string().trim().min(1).max(256).optional(),
  sizeBytes: z.number().int().positive().max(2 * 1024 * 1024 * 1024).optional(),
  error: z.string().trim().min(1).max(500).optional(),
  groupId: uuidSchema.optional(),
  courseId: uuidSchema.optional(),
  direction: z.enum(["up", "down"]).optional(),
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

function publicLecture(lecture: any) {
  if (!lecture) return lecture;
  const { provider_key: _providerKey, upload_id: _uploadId, ...safe } = lecture;
  return safe;
}

function uploadSummary(lecture: any, completedParts?: CompletedMultipartPart[]) {
  const sizeBytes = Number(lecture.compressed_size_bytes ?? 0);
  const partSizeBytes = Number(lecture.upload_part_size_bytes ?? VIDEO_UPLOAD_PART_SIZE_BYTES);
  const plan = planMultipartUpload(sizeBytes, partSizeBytes);
  const completed = completedParts ?? (Array.isArray(lecture.upload_completed_parts) ? lecture.upload_completed_parts : []);
  const completedNumbers = new Set(completed.map((part: any) => Number(part.partNumber)));
  const uploadedBytes = plan
    .filter((part) => completedNumbers.has(part.partNumber))
    .reduce((sum, part) => sum + part.sizeBytes, 0);
  return {
    mode: "multipart" as const,
    lectureId: lecture.id,
    clientUploadId: lecture.client_upload_id ?? null,
    status: lecture.status,
    sizeBytes,
    partSizeBytes,
    totalParts: plan.length,
    completedParts: completed,
    uploadedBytes: lecture.status === "ready" || lecture.status === "published" ? sizeBytes : uploadedBytes,
    error: lecture.upload_error ?? null,
    updatedAt: lecture.upload_updated_at ?? null,
  };
}

async function ensureUploadSession(admin: any, auth: any, lectureInput: any, expectedSizeBytes?: number) {
  let lecture = lectureInput;
  if (["ready", "published", "archived"].includes(lecture.status)) {
    return { ok: true as const, lecture, upload: { ...uploadSummary(lecture), complete: true, parts: [] } };
  }
  if (!["uploading", "upload_failed", "pending_provider"].includes(lecture.status)) {
    return { ok: false as const, status: 409, error: "المحاضرة دي مش في حالة رفع قابلة للاستئناف." };
  }
  if (!videoStorageConfigured()) {
    return { ok: false as const, status: 409, error: "تخزين الفيديو مش مربوط دلوقتي. المحاضرة محفوظة، جرّب الاستئناف بعد ربط التخزين." };
  }
  const sizeBytes = Number(lecture.compressed_size_bytes ?? expectedSizeBytes ?? 0);
  if (!sizeBytes) return { ok: false as const, status: 422, error: "حجم ملف المحاضرة مش محفوظ. اختار نفس الملف وحاول تاني." };
  if (expectedSizeBytes && expectedSizeBytes !== sizeBytes) {
    return {
      ok: false as const,
      status: 422,
      error: "الملف اللي اخترته حجمه مختلف عن ملف المحاضرة الأصلي. اختار نفس الفيديو عشان نكمل من غير تكرار.",
    };
  }
  const partSizeBytes = Number(lecture.upload_part_size_bytes ?? VIDEO_UPLOAD_PART_SIZE_BYTES);
  const plan = planMultipartUpload(sizeBytes, partSizeBytes);

  if (!lecture.provider_key) {
    const key = newLectureKey(auth.teacherId, lecture.id, lecture.mime_type || "video/mp4");
    const { data } = await admin
      .from("video_lectures")
      .update({ provider_key: key, updated_at: new Date().toISOString() })
      .eq("id", lecture.id)
      .is("provider_key", null)
      .select("*")
      .maybeSingle();
    if (data) lecture = data;
    else {
      const { data: fresh } = await admin.from("video_lectures").select("*").eq("id", lecture.id).single();
      lecture = fresh;
    }
  }

  let completed: CompletedMultipartPart[] = [];
  if (lecture.upload_id) {
    const listed = await listMultipartParts(lecture.provider_key, lecture.upload_id);
    if (listed.ok) {
      completed = listed.parts.filter((part) => {
        const planned = plan.find((row) => row.partNumber === part.partNumber);
        return planned && planned.sizeBytes === part.sizeBytes;
      });
    } else if (!listed.missingUpload) {
      return { ok: false as const, status: 503, error: listed.error };
    } else {
      // لو التجميع نجح في R2 والرد/تحديث DB ضاع، الكائن الكامل موجود؛
      // نعلّم المحاضرة جاهزة بدل إعادة رفع كل الأجزاء.
      const verified = await verifyUploadedObject(lecture.provider_key);
      if (verified.ok && verified.sizeBytes === sizeBytes) {
        const { data: ready } = await admin
          .from("video_lectures")
          .update({
            status: "ready",
            upload_id: null,
            upload_completed_parts: plan.map((part) => ({ partNumber: part.partNumber, etag: "complete", sizeBytes: part.sizeBytes })),
            upload_uploaded_bytes: sizeBytes,
            upload_total_parts: plan.length,
            upload_error: null,
            upload_updated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", lecture.id)
          .select("*")
          .single();
        const readyLecture = ready ?? { ...lecture, status: "ready", upload_id: null };
        return { ok: true as const, lecture: readyLecture, upload: { ...uploadSummary(readyLecture), complete: true, parts: [] } };
      }
      // جلسة R2 انتهت/اتلغت: نبدأ جلسة جديدة على نفس المحاضرة والمفتاح.
      await admin
        .from("video_lectures")
        .update({ upload_id: null, upload_completed_parts: [], upload_uploaded_bytes: 0 })
        .eq("id", lecture.id)
        .eq("upload_id", lecture.upload_id);
      lecture = { ...lecture, upload_id: null, upload_completed_parts: [], upload_uploaded_bytes: 0 };
    }
  }

  if (!lecture.upload_id) {
    const initiated = await initiateMultipartUpload(lecture.provider_key, lecture.mime_type || "video/mp4");
    if (!initiated.ok) return { ok: false as const, status: 503, error: initiated.error };
    const { data: claimed } = await admin
      .from("video_lectures")
      .update({
        upload_id: initiated.uploadId,
        status: "uploading",
        upload_part_size_bytes: partSizeBytes,
        upload_total_parts: plan.length,
        upload_completed_parts: [],
        upload_uploaded_bytes: 0,
        upload_error: null,
        upload_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id)
      .is("upload_id", null)
      .select("*")
      .maybeSingle();
    if (claimed) {
      lecture = claimed;
      completed = [];
    } else {
      // تبويب آخر بدأ الجلسة في نفس اللحظة؛ نستخدم جلسته ولا نكرر،
      // ونلغي الجلسة اليتيمة اللي بدأناها للتو.
      void abortMultipartUpload(lecture.provider_key, initiated.uploadId);
      // نستخدم جلسة التبويب الآخر.
      const { data: fresh } = await admin.from("video_lectures").select("*").eq("id", lecture.id).single();
      return ensureUploadSession(admin, auth, fresh, expectedSizeBytes);
    }
  }

  const completedNumbers = new Set(completed.map((part) => part.partNumber));
  const uploadedBytes = plan
    .filter((part) => completedNumbers.has(part.partNumber))
    .reduce((sum, part) => sum + part.sizeBytes, 0);
  const { data: updated } = await admin
    .from("video_lectures")
    .update({
      status: "uploading",
      upload_part_size_bytes: partSizeBytes,
      upload_total_parts: plan.length,
      upload_completed_parts: completed,
      upload_uploaded_bytes: uploadedBytes,
      upload_error: null,
      upload_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", lecture.id)
    .select("*")
    .single();
  if (updated) lecture = updated;

  const parts = plan
    .filter((part) => !completedNumbers.has(part.partNumber))
    .map((part) => ({
      ...part,
      uploadUrl: presignedMultipartPartUrl(lecture.provider_key, lecture.upload_id, part.partNumber),
    }));
  if (parts.some((part) => !part.uploadUrl)) {
    return { ok: false as const, status: 503, error: "مقدرناش نجهز روابط استئناف الرفع." };
  }
  return {
    ok: true as const,
    lecture,
    upload: { ...uploadSummary(lecture, completed), complete: parts.length === 0, parts },
  };
}

export async function POST(request: Request) {
  const { auth, response } = await authorize();
  if (!auth) return response;
  if (!(await allowRequest("video-teacher", auth.teacherId, 3600, 1500))) {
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

  if (input.action === "create_course" || input.action === "update_course" || input.action === "move_course") {
    if (!live) return Response.json({ error: "اشتراك الفيديو مش نشط." }, { status: 403 });
    if (input.action === "create_course") {
      if (!input.groupId || !input.title) return Response.json({ error: "اكتب اسم الكورس واختار مجموعته." }, { status: 400 });
      const { data: group } = await admin.from("groups").select("id").eq("id", input.groupId).eq("teacher_id", auth.teacherId).maybeSingle();
      if (!group) return Response.json({ error: "المجموعة مش موجودة." }, { status: 404 });
      const { data: last } = await admin.from("video_courses").select("sort_order").eq("teacher_id", auth.teacherId).eq("group_id", input.groupId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
      const { data: course, error } = await admin.from("video_courses").insert({
        teacher_id: auth.teacherId, group_id: input.groupId, title: input.title,
        description: input.description ?? null, sort_order: Number(last?.sort_order ?? -1) + 1,
      }).select("*").single();
      if (error) return Response.json({ error: "مقدرناش نعمل الكورس." }, { status: 500 });
      await auditVideo("teacher", auth.userId, "create_course", "video_course", course.id, {}, admin);
      return Response.json({ ok: true, course });
    }
    if (!input.courseId) return Response.json({ error: "اختار الكورس." }, { status: 400 });
    const { data: course } = await admin.from("video_courses").select("*").eq("id", input.courseId).eq("teacher_id", auth.teacherId).maybeSingle();
    if (!course) return Response.json({ error: "الكورس مش موجود." }, { status: 404 });
    if (input.action === "update_course") {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (input.title) patch.title = input.title;
      if (input.description !== undefined) patch.description = input.description || null;
      const { data, error } = await admin.from("video_courses").update(patch).eq("id", course.id).select("*").single();
      if (error) return Response.json({ error: "مقدرناش نعدّل الكورس." }, { status: 500 });
      return Response.json({ ok: true, course: data });
    }
    if (!input.direction) return Response.json({ error: "اختار اتجاه الترتيب." }, { status: 400 });
    const { data: siblings } = await admin.from("video_courses").select("id, sort_order").eq("teacher_id", auth.teacherId).eq("group_id", course.group_id).neq("status", "archived").order("sort_order").order("created_at");
    const rows = siblings ?? []; const index = rows.findIndex((row: any) => row.id === course.id);
    const swap = rows[index + (input.direction === "up" ? -1 : 1)];
    if (swap) {
      await admin.from("video_courses").update({ sort_order: swap.sort_order }).eq("id", course.id);
      await admin.from("video_courses").update({ sort_order: course.sort_order }).eq("id", swap.id);
    }
    return Response.json({ ok: true });
  }

  if (input.action === "create_lecture") {
    if (!input.courseId || !input.title || !input.probe) {
      return Response.json({ error: "اختار الكورس/القسم وعنوان وملف فيديو." }, { status: 400 });
    }
    // إعادة المحاولة بنفس clientUploadId ترجع لنفس المحاضرة دائمًا،
    // حتى لو الرد الأول ضاع أو الصفحة اتحدثت أثناء الإنشاء.
    if (input.clientUploadId) {
      const { data: existing } = await admin
        .from("video_lectures")
        .select("*")
        .eq("teacher_id", auth.teacherId)
        .eq("client_upload_id", input.clientUploadId)
        .maybeSingle();
      if (existing) {
        if (Number(existing.compressed_size_bytes ?? 0) !== input.probe.sizeBytes) {
          return Response.json(
            { error: "محاولة الرفع دي مربوطة بملف مختلف. اختار نفس الفيديو عشان تكمل من غير تكرار." },
            { status: 409 }
          );
        }
        const session = await ensureUploadSession(admin, auth, existing, input.probe.sizeBytes);
        if (!session.ok) return Response.json({ error: session.error, lecture: publicLecture(existing), resumed: true }, { status: session.status });
        return Response.json({
          ok: true,
          lecture: publicLecture(session.lecture),
          upload: session.upload,
          resumed: true,
          storageConfigured: videoStorageConfigured(),
          message: "لقينا محاولة الرفع السابقة وهنكمل على نفس المحاضرة من غير تكرار.",
        });
      }
    }
    if (!live) return Response.json({ error: "اشتراك الفيديو مش نشط. التفعيل باعتماد المالك بعد الاتفاق." }, { status: 403 });
    const { data: course } = await admin.from("video_courses").select("id, group_id").eq("id", input.courseId).eq("teacher_id", auth.teacherId).neq("status", "archived").maybeSingle();
    if (!course) return Response.json({ error: "الكورس مش موجود." }, { status: 404 });
    input.groupId = course.group_id;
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
    const plan = planMultipartUpload(input.probe.sizeBytes);

    const { data: lecture, error } = await admin
      .from("video_lectures")
      .insert({
        teacher_id: auth.teacherId,
        course_id: course.id,
        client_upload_id: input.clientUploadId ?? null,
        sort_order: await (async () => {
          const { data: last } = await admin.from("video_lectures").select("sort_order").eq("course_id", course.id).neq("status", "deleted").order("sort_order", { ascending: false }).limit(1).maybeSingle();
          return Number(last?.sort_order ?? -1) + 1;
        })(),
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
        upload_part_size_bytes: VIDEO_UPLOAD_PART_SIZE_BYTES,
        upload_total_parts: plan.length,
        upload_completed_parts: [],
        upload_uploaded_bytes: 0,
        upload_error: null,
        upload_updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();
    if (error) {
      // سباق تبويبين بنفس المعرّف: الفهرس الفريد يمنع التكرار،
      // فنقرأ المحاضرة الفائزة ونكمل عليها.
      if (input.clientUploadId) {
        const { data: existing } = await admin
          .from("video_lectures")
          .select("*")
          .eq("teacher_id", auth.teacherId)
          .eq("client_upload_id", input.clientUploadId)
          .maybeSingle();
        if (existing) {
          const session = await ensureUploadSession(admin, auth, existing, input.probe.sizeBytes);
          if (!session.ok) return Response.json({ error: session.error, lecture: publicLecture(existing), resumed: true }, { status: session.status });
          return Response.json({ ok: true, lecture: publicLecture(session.lecture), upload: session.upload, resumed: true });
        }
      }
      return Response.json({ error: "مقدرناش نعمل المحاضرة." }, { status: 500 });
    }

    const key = newLectureKey(auth.teacherId, lecture.id, input.probe.mimeType);
    const { data: keyedLecture } = await admin
      .from("video_lectures")
      .update({ provider_key: key, updated_at: new Date().toISOString() })
      .eq("id", lecture.id)
      .select("*")
      .single();
    await auditVideo("teacher", auth.userId, "create_lecture", "video_lecture", lecture.id, { gate }, admin);
    const session = await ensureUploadSession(admin, auth, keyedLecture ?? { ...lecture, provider_key: key }, input.probe.sizeBytes);
    if (!session.ok) {
      return Response.json(
        { error: session.error, lecture: publicLecture(keyedLecture ?? lecture), upload: uploadSummary(keyedLecture ?? lecture) },
        { status: session.status }
      );
    }
    return Response.json({
      ok: true,
      lecture: publicLecture(session.lecture),
      gate,
      upload: session.upload,
      // توافق مؤقت مع تبويب قديم مفتوح قبل النشر؛ الواجهة الجديدة
      // تستخدم الرفع المتعدد القابل للاستئناف فقط.
      uploadUrl: presignedUploadUrl(key),
      storageConfigured: videoStorageConfigured(),
      message: "المحاضرة اتسجلت والرفع بدأ. تقدر تتنقل لأي قسم والرفع هيكمل، وهتلاقي تقدمه ظاهر قدامك.",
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

  if (input.action === "move_lecture" || input.action === "assign_lecture_course") {
    if (input.action === "assign_lecture_course") {
      if (!input.courseId) return Response.json({ error: "اختار الكورس." }, { status: 400 });
      const { data: course } = await admin.from("video_courses").select("id, group_id").eq("id", input.courseId).eq("teacher_id", auth.teacherId).neq("status", "archived").maybeSingle();
      if (!course) return Response.json({ error: "الكورس مش موجود." }, { status: 404 });
      if (course.group_id !== lecture.group_id) return Response.json({ error: "الكورس لمجموعة مختلفة عن المحاضرة." }, { status: 422 });
      const { data: last } = await admin.from("video_lectures").select("sort_order").eq("course_id", course.id).neq("status", "deleted").order("sort_order", { ascending: false }).limit(1).maybeSingle();
      await admin.from("video_lectures").update({ course_id: course.id, sort_order: Number(last?.sort_order ?? -1) + 1, updated_at: new Date().toISOString() }).eq("id", lecture.id);
      return Response.json({ ok: true });
    }
    if (!input.direction) return Response.json({ error: "اختار اتجاه الترتيب." }, { status: 400 });
    let siblingsQuery = admin.from("video_lectures").select("id, sort_order").eq("teacher_id", auth.teacherId).eq("group_id", lecture.group_id).neq("status", "deleted").order("sort_order").order("created_at");
    siblingsQuery = lecture.course_id ? siblingsQuery.eq("course_id", lecture.course_id) : siblingsQuery.is("course_id", null);
    const { data: siblings } = await siblingsQuery;
    const rows = siblings ?? []; const index = rows.findIndex((row: any) => row.id === lecture.id);
    const swap = rows[index + (input.direction === "up" ? -1 : 1)];
    if (swap) {
      await admin.from("video_lectures").update({ sort_order: swap.sort_order }).eq("id", lecture.id);
      await admin.from("video_lectures").update({ sort_order: lecture.sort_order }).eq("id", swap.id);
    }
    return Response.json({ ok: true });
  }

  if (input.action === "upload_session") {
    const session = await ensureUploadSession(admin, auth, lecture, input.sizeBytes);
    if (!session.ok) return Response.json({ error: session.error, lecture: publicLecture(lecture) }, { status: session.status });
    return Response.json({ ok: true, lecture: publicLecture(session.lecture), upload: session.upload });
  }

  if (input.action === "upload_part_complete") {
    if (!input.partNumber || !input.etag) {
      return Response.json({ error: "بيانات جزء الرفع ناقصة." }, { status: 400 });
    }
    const sizeBytes = Number(lecture.compressed_size_bytes ?? 0);
    const plan = planMultipartUpload(sizeBytes, Number(lecture.upload_part_size_bytes ?? VIDEO_UPLOAD_PART_SIZE_BYTES));
    const planned = plan.find((part) => part.partNumber === input.partNumber);
    if (!planned) return Response.json({ error: "رقم جزء الرفع مش صحيح." }, { status: 422 });
    const completedMap = new Map<number, CompletedMultipartPart>();
    for (const part of Array.isArray(lecture.upload_completed_parts) ? lecture.upload_completed_parts : []) {
      if (part?.partNumber && part?.etag) {
        completedMap.set(Number(part.partNumber), {
          partNumber: Number(part.partNumber),
          etag: String(part.etag),
          sizeBytes: Number(part.sizeBytes ?? plan.find((row) => row.partNumber === Number(part.partNumber))?.sizeBytes ?? 0),
        });
      }
    }
    completedMap.set(planned.partNumber, {
      partNumber: planned.partNumber,
      etag: input.etag,
      sizeBytes: planned.sizeBytes,
    });
    const completed = [...completedMap.values()].sort((a, b) => a.partNumber - b.partNumber);
    const uploadedBytes = completed.reduce((sum, part) => sum + part.sizeBytes, 0);
    const { data: updated } = await admin
      .from("video_lectures")
      .update({
        status: lecture.status === "ready" || lecture.status === "published" ? lecture.status : "uploading",
        upload_completed_parts: completed,
        upload_uploaded_bytes: uploadedBytes,
        upload_total_parts: plan.length,
        upload_error: null,
        upload_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id)
      .select("*")
      .single();
    return Response.json({ ok: true, upload: uploadSummary(updated ?? lecture, completed) });
  }

  if (input.action === "upload_failed") {
    if (lecture.status === "ready" || lecture.status === "published") {
      return Response.json({ ok: true, upload: uploadSummary(lecture) });
    }
    const message = input.error || "الرفع اتوقف قبل ما يكمل. المحاضرة والأجزاء اللي وصلت محفوظة، دوس استئناف لما الاتصال يرجع.";
    const { data: updated } = await admin
      .from("video_lectures")
      .update({
        status: "upload_failed",
        upload_error: message,
        upload_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id)
      .select("*")
      .single();
    await auditVideo("teacher", auth.userId, "upload_failed", "video_lecture", lecture.id, { error: message }, admin);
    return Response.json({ ok: true, upload: uploadSummary(updated ?? { ...lecture, status: "upload_failed", upload_error: message }) });
  }

  if (input.action === "complete_upload") {
    if (lecture.status === "ready" || lecture.status === "published" || lecture.status === "archived") {
      return Response.json({ ok: true, sizeBytes: lecture.compressed_size_bytes, upload: uploadSummary(lecture), alreadyComplete: true });
    }
    if (!videoStorageConfigured() || !lecture.provider_key) {
      return Response.json(
        { error: "تخزين الفيديو مش مربوط دلوقتي. المحاضرة محفوظة وتقدر تستأنف الرفع بعد ربطه." },
        { status: 409 }
      );
    }
    const expectedSize = Number(lecture.compressed_size_bytes ?? 0);
    if (lecture.upload_id) {
      const listed = await listMultipartParts(lecture.provider_key, lecture.upload_id);
      if (!listed.ok && !listed.missingUpload) {
        return Response.json({ error: listed.error }, { status: 503 });
      }
      if (!listed.ok && listed.missingUpload) {
        const verifiedExisting = await verifyUploadedObject(lecture.provider_key);
        if (!verifiedExisting.ok || verifiedExisting.sizeBytes !== expectedSize) {
          return Response.json(
            { error: "جلسة الرفع القديمة انتهت. دوس استئناف وهنبدأ جلسة جديدة على نفس المحاضرة." },
            { status: 409 }
          );
        }
        // التجميع كان نجح أصلًا؛ التحقق النهائي تحت هيعلّمها جاهزة.
      } else if (listed.ok) {
      const plan = planMultipartUpload(expectedSize, Number(lecture.upload_part_size_bytes ?? VIDEO_UPLOAD_PART_SIZE_BYTES));
      const byNumber = new Map(listed.parts.map((part) => [part.partNumber, part]));
      const missing = plan.filter((part) => byNumber.get(part.partNumber)?.sizeBytes !== part.sizeBytes);
      if (missing.length > 0) {
        await admin
          .from("video_lectures")
          .update({
            status: "upload_failed",
            upload_completed_parts: listed.parts,
            upload_uploaded_bytes: listed.parts.reduce((sum, part) => sum + part.sizeBytes, 0),
            upload_error: `لسه ناقص ${missing.length} جزء من الفيديو. دوس استئناف الرفع وهنكمل الناقص بس.`,
            upload_updated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", lecture.id);
        return Response.json(
          { error: `لسه ناقص ${missing.length} جزء من الفيديو. دوس استئناف الرفع وهنكمل الناقص بس.` },
          { status: 409 }
        );
      }
      const completed = await completeMultipartUpload(lecture.provider_key, lecture.upload_id, listed.parts);
      if (!completed.ok) {
        const verifiedExisting = completed.missingUpload
          ? await verifyUploadedObject(lecture.provider_key)
          : null;
        if (!verifiedExisting?.ok || verifiedExisting.sizeBytes !== expectedSize) {
          return Response.json(
            { error: completed.missingUpload ? "جلسة الرفع القديمة انتهت. دوس استئناف وهنبدأ جلسة جديدة على نفس المحاضرة." : completed.error },
            { status: completed.missingUpload ? 409 : 503 }
          );
        }
      }
      }
    }
    const verified = await verifyUploadedObject(lecture.provider_key);
    if (!verified.ok || (expectedSize > 0 && verified.sizeBytes !== expectedSize)) {
      return Response.json(
        { error: "الفيديو لسه ما اكتملش في التخزين. دوس استئناف الرفع وهنكمل على نفس المحاضرة." },
        { status: 422 }
      );
    }
    const plan = planMultipartUpload(expectedSize, Number(lecture.upload_part_size_bytes ?? VIDEO_UPLOAD_PART_SIZE_BYTES));
    const { data: updated } = await admin
      .from("video_lectures")
      .update({
        status: "ready",
        compressed_size_bytes: verified.sizeBytes ?? lecture.compressed_size_bytes,
        upload_id: null,
        upload_completed_parts: plan.map((part) => ({ partNumber: part.partNumber, etag: "complete", sizeBytes: part.sizeBytes })),
        upload_uploaded_bytes: expectedSize,
        upload_total_parts: plan.length,
        upload_error: null,
        upload_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", lecture.id)
      .select("*")
      .single();
    await auditVideo("teacher", auth.userId, "complete_upload", "video_lecture", lecture.id, { sizeBytes: verified.sizeBytes }, admin);
    return Response.json({ ok: true, sizeBytes: verified.sizeBytes, upload: uploadSummary(updated ?? { ...lecture, status: "ready" }) });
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
  const courseId = String(form?.get("courseId") ?? "");
  const kind = String(form?.get("kind") ?? "explanation");
  const title = String(form?.get("title") ?? "").trim();
  if (!(file instanceof File) || (!lectureId && !(kind === "course_cover" && courseId))) {
    return Response.json({ error: "اختار ملف ومحاضرة أو كورس." }, { status: 400 });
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
  let lecture: any = null;
  let course: any = null;
  if (kind === "course_cover") {
    if (sniffed === "pdf") return Response.json({ error: "غلاف الكورس لازم صورة PNG أو JPG أو WebP." }, { status: 422 });
    const result = await admin.from("video_courses").select("id, teacher_id").eq("id", courseId).eq("teacher_id", auth.teacherId).maybeSingle();
    course = result.data;
    if (!course) return Response.json({ error: "الكورس مش موجود." }, { status: 404 });
  } else {
    const result = await admin.from("video_lectures").select("id, teacher_id").eq("id", lectureId).eq("teacher_id", auth.teacherId).maybeSingle();
    lecture = result.data;
    if (!lecture) return Response.json({ error: "المحاضرة مش موجودة." }, { status: 404 });
  }

  const ext = sniffed === "jpeg" ? "jpg" : sniffed;
  const path = kind === "course_cover"
    ? `${auth.teacherId}/courses/${courseId}/cover-${randomBytes(8).toString("hex")}.${ext}`
    : `${auth.teacherId}/${lectureId}/${randomBytes(8).toString("hex")}.${ext}`;
  const mime = sniffed === "pdf" ? "application/pdf" : `image/${sniffed}`;
  const { error: uploadError } = await admin.storage
    .from("video-assets")
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) return Response.json({ error: "مقدرناش نرفع الملف." }, { status: 500 });

  if (kind === "course_cover") {
    const { error } = await admin.from("video_courses").update({ cover_path: path, updated_at: new Date().toISOString() }).eq("id", courseId);
    if (error) return Response.json({ error: "الصورة اترفعت بس ما اتربطتش بالكورس." }, { status: 500 });
    const { data: signed } = await admin.storage.from("video-assets").createSignedUrl(path, 3600);
    return Response.json({ ok: true, coverPath: path, coverUrl: signed?.signedUrl ?? null, sniffed });
  }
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
