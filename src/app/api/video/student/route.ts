import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { firstZodError, uuidSchema } from "@/lib/validation";
import { allowRequest } from "@/lib/rate-limit";
import {
  hashValue,
  playbackBindCookieName,
  playbackBindValue,
  playbackUrl,
  signPlaybackToken,
  videoPlaybackConfigured,
} from "@/lib/video-provider";
import {
  auditVideo,
  deviceHashFrom,
  ensureEntitlement,
  ipHashFrom,
  lectureGate,
  lectureGateError,
  mergeSegments,
  openSubscription,
  rostersForPortalUser,
  subscriptionLive,
  videoSettings,
  watchedFromSegments,
} from "@/lib/video-server";

export const runtime = "nodejs";

/**
 * قسم الفيديو للطالب: محاضرات مجموعته بس وبمقعد مسند، مرتا مشاهدة
 * والخروج يستهلك مرة، توكن تشغيل موقّع قصير مربوط بالجهاز والجلسة،
 * حد أجهزة ومنع جلسة متزامنة، كود إعادة تفعيل مرة واحدة أو طلب
 * إعادة تفعيل 20 جنيهًا باعتماد المالك. كل فرض خادمي.
 */

async function authorize() {
  try {
    return { student: await requireApiStudent(), response: null };
  } catch (error) {
    const response =
      studentAuthErrorResponse(error) ??
      Response.json({ error: "لازم تسجّل دخول الأول." }, { status: 401 });
    return { student: null, response };
  }
}

function playbackResponse(
  body: Record<string, unknown>,
  portalUserId: string,
  sessionId: string,
  deviceHash: string
) {
  const bind = playbackBindValue(portalUserId, sessionId, deviceHash);
  const response = Response.json(body);
  if (bind) {
    response.headers.append(
      "set-cookie",
      `${playbackBindCookieName(sessionId)}=${bind}; Path=/api/video/play; Max-Age=900; HttpOnly; Secure; SameSite=Lax`
    );
  }
  return response;
}

async function eligibleLecture(
  // eslint-disable-next-line
  admin: any,
  portalUserId: string,
  lectureId: string,
  enforceGate = false
) {
  const { data: lecture } = await admin
    .from("video_lectures")
    .select("*")
    .eq("id", lectureId)
    .maybeSingle();
  if (!lecture || lecture.status !== "published") {
    return { error: "المحاضرة مش متاحة.", status: 404 as const };
  }
  if (lecture.expires_at && new Date(lecture.expires_at).getTime() <= Date.now()) {
    return { error: "المحاضرة دي خلصت مدتها واتحذفت.", status: 410 as const };
  }
  const rosters = await rostersForPortalUser(portalUserId, admin);
  const roster = rosters.find((row) => row.group_id === lecture.group_id && row.teacher_id === lecture.teacher_id);
  if (!roster) return { error: "المحاضرة دي لمجموعة تانية.", status: 403 as const };
  const sub = await openSubscription(lecture.teacher_id, admin);
  if (!subscriptionLive(sub)) {
    return { error: "قسم الفيديو عند مدرسك مش مفعّل حاليًا.", status: 403 as const };
  }
  const { data: seat } = await admin
    .from("video_seat_assignments")
    .select("id")
    .eq("teacher_id", lecture.teacher_id)
    .eq("student_id", roster.id)
    .is("released_at", null)
    .maybeSingle();
  if (!seat) return { error: "معندكش مقعد فيديو. كلّم مدرسك.", status: 403 as const };
  const gate = await lectureGate(lecture, roster.id, portalUserId, admin);
  if (enforceGate && gate.locked) {
    return { error: lectureGateError(gate), status: 403 as const, gate };
  }
  return { roster, lecture, sub, gate };
}

export async function GET() {
  const { student, response } = await authorize();
  if (!student) return response;
  const admin = createAdminClient() as any;
  const settings = await videoSettings(admin);
  const rosters = await rostersForPortalUser(student.userId, admin);
  const memberships = rosters.filter((row) => row.group_id);
  if (!memberships.length) {
    return Response.json({ ok: true, lectures: [], linked: Boolean(rosters.length), memberships: [], settings });
  }
  const rosterIds = memberships.map((row) => row.id);
  const groupIds = [...new Set(memberships.map((row) => row.group_id as string))];
  const teacherIds = [...new Set(memberships.map((row) => row.teacher_id))];
  const [{ data: seats }, { data: lectures }, { data: courses }, { data: teachers }, { data: groups }] = await Promise.all([
    admin.from("video_seat_assignments").select("teacher_id, student_id").in("student_id", rosterIds).is("released_at", null),
    admin.from("video_lectures")
      .select("id, course_id, sort_order, title, description, duration_seconds, height, homework_assessment_id, exam_assessment_id, published_at, expires_at, teacher_id, group_id, created_at")
      .in("group_id", groupIds).eq("status", "published").gt("expires_at", new Date().toISOString())
      .order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(500),
    admin.from("video_courses").select("id, teacher_id, group_id, title, description, cover_path, sort_order, created_at")
      .in("group_id", groupIds).eq("status", "active").order("sort_order").order("created_at"),
    admin.from("teachers").select("id, name, subject").in("id", teacherIds),
    admin.from("groups").select("id, name").in("id", groupIds),
  ]);
  const seatKeys = new Set((seats ?? []).map((row: any) => `${row.teacher_id}:${row.student_id}`));
  const teacherMap = new Map<string, any>((teachers ?? []).map((row: any) => [row.id as string, row]));
  const groupMap = new Map((groups ?? []).map((row: any) => [row.id, row.name]));
  const membershipViews = memberships.map((row) => ({
    rosterId: row.id, teacherId: row.teacher_id, groupId: row.group_id,
    teacherName: teacherMap.get(row.teacher_id)?.name ?? "مدرسك",
    subject: teacherMap.get(row.teacher_id)?.subject ?? "المادة",
    groupName: groupMap.get(row.group_id as string) ?? "مجموعتك",
    studentCode: row.student_code,
    hasSeat: seatKeys.has(`${row.teacher_id}:${row.id}`),
  }));
  const rows = (lectures ?? []).filter((lecture: any) =>
    memberships.some((row) => row.group_id === lecture.group_id && row.teacher_id === lecture.teacher_id));
  const { data: entitlements } = rows.length
    ? await admin.from("video_view_entitlements").select("lecture_id, student_id, views_total, views_used")
        .in("student_id", rosterIds).in("lecture_id", rows.map((l: any) => l.id))
    : { data: [] };
  const entMap = new Map((entitlements ?? []).map((e: any) => [`${e.lecture_id}:${e.student_id}`, e]));
  const { data: assets } = rows.length
    ? await admin.from("video_lecture_assets").select("id, lecture_id, kind, title, storage_path, mime_type, size_bytes")
        .in("lecture_id", rows.map((l: any) => l.id))
    : { data: [] };
  const assetRows: Record<string, unknown>[] = [];
  for (const asset of assets ?? []) {
    const { data: signed } = await admin.storage.from("video-assets").createSignedUrl(asset.storage_path, 600);
    assetRows.push({ ...asset, storage_path: undefined, url: signed?.signedUrl ?? null });
  }
  const courseRows = (courses ?? []).filter((course: any) =>
    memberships.some((row) => row.group_id === course.group_id && row.teacher_id === course.teacher_id));
  const courseViews = [];
  for (const course of courseRows) {
    const membership = membershipViews.find((row) => row.groupId === course.group_id && row.teacherId === course.teacher_id);
    const { data: signed } = course.cover_path
      ? await admin.storage.from("video-assets").createSignedUrl(course.cover_path, 3600)
      : { data: null };
    courseViews.push({
      id: course.id, teacherId: course.teacher_id, groupId: course.group_id,
      title: course.title, description: course.description, sortOrder: course.sort_order,
      coverUrl: signed?.signedUrl ?? null, teacherName: membership?.teacherName,
      subject: membership?.subject, groupName: membership?.groupName,
      studentCode: membership?.studentCode, hasSeat: Boolean(membership?.hasSeat),
      lectureCount: rows.filter((lecture: any) => lecture.course_id === course.id).length,
    });
  }
  const gateByLecture = new Map<string, Awaited<ReturnType<typeof lectureGate>>>();
  for (const lecture of rows) {
    const membership = membershipViews.find((row) => row.groupId === lecture.group_id && row.teacherId === lecture.teacher_id);
    if (membership) gateByLecture.set(lecture.id, await lectureGate(lecture, membership.rosterId, student.userId, admin));
  }
  const courseOrder = new Map(courseViews.map((course) => [course.id, course.sortOrder]));
  rows.sort((a: any, b: any) =>
    Number(courseOrder.get(a.course_id) ?? 9999) - Number(courseOrder.get(b.course_id) ?? 9999) ||
    Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) ||
    Date.parse(a.created_at) - Date.parse(b.created_at));
  return Response.json({
    ok: true, linked: true, hasSeat: membershipViews.some((row) => row.hasSeat),
    courses: courseViews,
    memberships: membershipViews,
    studentCode: membershipViews[0]?.studentCode, studentName: memberships[0]?.name,
    settings, playbackConfigured: videoPlaybackConfigured(),
    lectures: rows.map((lecture: any) => {
      const membership = membershipViews.find((row) => row.groupId === lecture.group_id && row.teacherId === lecture.teacher_id);
      const ent = membership ? entMap.get(`${lecture.id}:${membership.rosterId}`) as any : undefined;
      return {
        ...lecture,
        teacherName: membership?.teacherName, subject: membership?.subject,
        groupName: membership?.groupName, studentCode: membership?.studentCode,
        hasSeat: Boolean(membership?.hasSeat),
        gate: gateByLecture.get(lecture.id) ?? { locked: false, previousLectureId: null, previousLectureTitle: null, required: [], missing: [] },
        locked: Boolean(gateByLecture.get(lecture.id)?.locked),
        viewsTotal: ent?.views_total ?? settings.views_per_lecture,
        viewsUsed: ent?.views_used ?? 0,
        viewsLeft: Math.max(0, (ent?.views_total ?? settings.views_per_lecture) - (ent?.views_used ?? 0)),
        assets: gateByLecture.get(lecture.id)?.locked ? [] : assetRows.filter((a) => a.lecture_id === lecture.id),
      };
    }),
  });
}

const actionSchema = z.object({
  action: z.enum(["start", "heartbeat", "end", "redeem_code", "request_reactivation"]),
  lectureId: uuidSchema,
  sessionId: uuidSchema.optional(),
  deviceId: z.string().min(8).max(128).optional(),
  code: z.string().trim().min(4).max(64).optional(),
  positionSeconds: z.number().min(0).max(86400).optional(),
  segmentStart: z.number().min(0).max(86400).optional(),
  segmentEnd: z.number().min(0).max(86400).optional(),
  completed: z.boolean().optional(),
});

export async function POST(request: Request) {
  const { student, response } = await authorize();
  if (!student) return response;
  if (!(await allowRequest("video-student", student.userId, 3600, 2000))) {
    return Response.json({ error: "طلبات كتير. استنى شوية." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط." }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: firstZodError(parsed.error) }, { status: 400 });
  const input = parsed.data;
  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const settings = await videoSettings(admin);
  const eligible = await eligibleLecture(
    admin, student.userId, input.lectureId,
    input.action === "start" || input.action === "redeem_code" || input.action === "request_reactivation"
  );
  if ("error" in eligible) {
    return Response.json({ error: eligible.error, gate: (eligible as any).gate ?? null }, { status: eligible.status });
  }
  const { roster, lecture } = eligible;
  const entitlement = await ensureEntitlement(lecture, roster, settings.views_per_lecture, admin);
  if (!entitlement) return Response.json({ error: "مقدرناش نجهز مشاهدتك." }, { status: 500 });

  if (input.action === "redeem_code") {
    if (!input.code) return Response.json({ error: "اكتب الكود." }, { status: 400 });
    const { data: codeRow } = await admin
      .from("video_reactivation_codes")
      .select("*")
      .eq("code_hash", hashValue(input.code.trim().toUpperCase()))
      .eq("lecture_id", lecture.id)
      .maybeSingle();
    if (!codeRow || codeRow.status !== "unused") {
      return Response.json({ error: "الكود مش صالح أو اتستخدم قبل كده. الكود مرة واحدة بس." }, { status: 422 });
    }
    if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() <= Date.now()) {
      return Response.json({ error: "الكود انتهت صلاحيته." }, { status: 422 });
    }
    const { data: claimed } = await admin
      .from("video_reactivation_codes")
      .update({ status: "used", used_by_student_id: roster.id, used_at: new Date().toISOString() })
      .eq("id", codeRow.id)
      .eq("status", "unused")
      .select("id")
      .maybeSingle();
    if (!claimed) return Response.json({ error: "الكود اتستخدم خلاص." }, { status: 409 });
    await admin
      .from("video_view_entitlements")
      .update({
        views_total: entitlement.views_total + codeRow.grant_views,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entitlement.id);
    await auditVideo("student", student.userId, "redeem_code", "video_lecture", lecture.id, {}, admin);
    return Response.json({ ok: true, grantedViews: codeRow.grant_views });
  }

  if (input.action === "request_reactivation") {
    const { data: pending } = await admin
      .from("video_orders")
      .select("id")
      .eq("kind", "reactivation")
      .eq("student_id", roster.id)
      .eq("lecture_id", lecture.id)
      .eq("status", "pending")
      .maybeSingle();
    if (pending) return Response.json({ error: "عندك طلب إعادة تفعيل قيد المراجعة بالفعل." }, { status: 409 });
    const { error } = await admin.from("video_orders").insert({
      kind: "reactivation",
      teacher_id: lecture.teacher_id,
      student_id: roster.id,
      lecture_id: lecture.id,
      quantity: 1,
      amount: settings.reactivation_price,
      created_by: student.userId,
    });
    if (error) return Response.json({ error: "مقدرناش نسجل الطلب." }, { status: 500 });
    return Response.json({
      ok: true,
      amount: settings.reactivation_price,
      message: `طلب إعادة التفعيل اتسجل (${settings.reactivation_price} جنيه). كمّل الدفع على واتساب المنصة وهيتفعّل بعد الاعتماد.`,
    });
  }

  if (!input.deviceId) return Response.json({ error: "جهازك مش معروف. حدّث الصفحة." }, { status: 400 });
  const deviceHash = deviceHashFrom(request, input.deviceId);

  if (input.action === "start") {
    if (!videoPlaybackConfigured()) {
      return Response.json(
        { error: "تشغيل الفيديو لسه مش مربوط بتخزين Cloudflare. المحاضرة مسجلة ومحفوظة، والتشغيل هيفتح أول ما المفاتيح تتحط." },
        { status: 503 }
      );
    }
    // حد الأجهزة: جهاز جديد فوق الحد يترفض لحد ما المدرس/المالك يصفّر.
    const { data: devices } = await admin
      .from("video_devices")
      .select("id, device_hash")
      .eq("portal_user_id", student.userId)
      .is("reset_at", null);
    const known = (devices ?? []).some(
      (d: { device_hash: string }) => d.device_hash === deviceHash
    );
    if (!known && (devices ?? []).length >= settings.max_devices) {
      await auditVideo("student", student.userId, "device_limit_block", "video_lecture", lecture.id, {}, admin);
      return Response.json(
        { error: `وصلت لحد الأجهزة (${settings.max_devices}). كلّم مدرسك يصفّر أجهزتك لو غيّرت موبايلك.` },
        { status: 403 }
      );
    }
    if (!known) {
      await admin.from("video_devices").insert({
        portal_user_id: student.userId,
        device_hash: deviceHash,
        label: (request.headers.get("user-agent") ?? "").slice(0, 120),
      });
    } else {
      await admin
        .from("video_devices")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("portal_user_id", student.userId)
        .eq("device_hash", deviceHash);
    }

    // جلسة مفتوحة بنبضة حديثة من جهاز تاني = مشاركة/تزامن، تترفض.
    const { data: openSessions } = await admin
      .from("video_playback_sessions")
      .select("*")
      .eq("entitlement_id", entitlement.id)
      .is("ended_at", null)
      .order("started_at", { ascending: false });
    const now = Date.now();
    for (const session of openSessions ?? []) {
      const heartbeatAge = now - new Date(session.last_heartbeat_at).getTime();
      if (heartbeatAge < 60_000 && session.device_hash !== deviceHash) {
        await auditVideo("student", student.userId, "concurrent_block", "video_lecture", lecture.id, {}, admin);
        return Response.json(
          { error: "المحاضرة شغالة دلوقتي على جهاز تاني. المشاهدة المتزامنة ممنوعة." },
          { status: 409 }
        );
      }
      if (heartbeatAge < 10 * 60_000 && session.device_hash === deviceHash) {
        // إعادة تحميل/انقطاع قصير من نفس الجهاز والجلسة: نفس المرة،
        // لا استهلاك جديد.
        const token = signPlaybackToken({
          lectureId: lecture.id,
          studentId: roster.id,
          portalUserId: student.userId,
          sessionId: session.id,
          deviceHash,
          key: lecture.provider_key ?? "",
        });
        return playbackResponse({
          ok: true,
          resumed: true,
          sessionId: session.id,
          playbackUrl: token ? playbackUrl(token) : null,
          viewsLeft: Math.max(0, entitlement.views_total - entitlement.views_used),
          watermark: `${roster.name} • ${roster.student_code}`,
        }, student.userId, session.id, deviceHash);
      }
      // جلسة خاملة قديمة: تتقفل وتتحسب مرة (الخروج/الانقطاع الطويل).
      await admin
        .from("video_playback_sessions")
        .update({ ended_at: new Date().toISOString(), end_reason: "stale" })
        .eq("id", session.id);
    }

    if (entitlement.views_used >= entitlement.views_total) {
      return Response.json(
        {
          error: `خلصت مرات مشاهدتك (${entitlement.views_total}). إعادة التفعيل ${settings.reactivation_price} جنيه أو بكود محاضرة.`,
          exhausted: true,
        },
        { status: 403 }
      );
    }

    const { data: session, error } = await admin
      .from("video_playback_sessions")
      .insert({
        entitlement_id: entitlement.id,
        lecture_id: lecture.id,
        student_id: roster.id,
        portal_user_id: student.userId,
        device_hash: deviceHash,
        ip_hash: ipHashFrom(request),
        user_agent: (request.headers.get("user-agent") ?? "").slice(0, 300),
      })
      .select("*")
      .single();
    if (error) return Response.json({ error: "مقدرناش نبدأ المشاهدة." }, { status: 500 });

    // الخروج يستهلك مرة: الاستهلاك بيتسجل مع بدء الجلسة عشان أي
    // خروج/إغلاق/انقطاع طويل ما يبقاش مجاني، والعودة السريعة من
    // نفس الجلسة والجهاز فوق ما بتستهلكش تاني.
    await admin
      .from("video_view_entitlements")
      .update({ views_used: entitlement.views_used + 1, updated_at: new Date().toISOString() })
      .eq("id", entitlement.id);
    await auditVideo("student", student.userId, "playback_start", "video_lecture", lecture.id, { sessionId: session.id }, admin);

    const token = signPlaybackToken({
      lectureId: lecture.id,
      studentId: roster.id,
      portalUserId: student.userId,
      sessionId: session.id,
      deviceHash,
      key: lecture.provider_key ?? "",
    });
    return playbackResponse({
      ok: true,
      sessionId: session.id,
      playbackUrl: token ? playbackUrl(token) : null,
      viewsLeft: Math.max(0, entitlement.views_total - entitlement.views_used - 1),
      watermark: `${roster.name} • ${roster.student_code}`,
    }, student.userId, session.id, deviceHash);
  }

  // heartbeat / end على جلسة مملوكة للطالب.
  if (!input.sessionId) return Response.json({ error: "جلسة المشاهدة مش معروفة." }, { status: 400 });
  const { data: session } = await admin
    .from("video_playback_sessions")
    .select("*")
    .eq("id", input.sessionId)
    .eq("portal_user_id", student.userId)
    .maybeSingle();
  if (!session) return Response.json({ error: "الجلسة مش موجودة." }, { status: 404 });
  if (session.device_hash !== deviceHash) {
    return Response.json({ error: "الجلسة دي من جهاز تاني." }, { status: 403 });
  }

  const segments = mergeSegments(
    session.segments,
    input.segmentStart ?? input.positionSeconds ?? 0,
    input.segmentEnd ?? input.positionSeconds ?? 0
  );
  const patch: Record<string, unknown> = {
    last_heartbeat_at: new Date().toISOString(),
    segments,
    watched_seconds: watchedFromSegments(segments),
    max_position_seconds: Math.max(
      Number(session.max_position_seconds ?? 0),
      input.positionSeconds ?? 0
    ),
  };
  if (input.action === "end") {
    patch.ended_at = new Date().toISOString();
    patch.end_reason = input.completed ? "completed" : "exit";
  }
  await admin.from("video_playback_sessions").update(patch).eq("id", session.id);

  const token =
    input.action === "heartbeat"
      ? signPlaybackToken({
          lectureId: lecture.id,
          studentId: roster.id,
          portalUserId: student.userId,
          sessionId: session.id,
          deviceHash,
          key: lecture.provider_key ?? "",
        })
      : null;
  const responseBody = {
    ok: true,
    watchedSeconds: patch.watched_seconds,
    playbackUrl: token ? playbackUrl(token) : undefined,
  };
  return input.action === "heartbeat"
    ? playbackResponse(responseBody, student.userId, session.id, deviceHash)
    : Response.json(responseBody);
}
