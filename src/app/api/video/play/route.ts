import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import {
  playbackBindCookieName,
  playbackBindMatches,
  presignedPlaybackObjectUrl,
  verifyPlaybackToken,
} from "@/lib/video-provider";
import {
  lectureGate,
  lectureGateError,
  openSubscription,
  rostersForPortalUser,
  subscriptionLive,
} from "@/lib/video-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function play(request: Request, method: "GET" | "HEAD") {
  let student;
  try {
    student = await requireApiStudent();
  } catch (error) {
    return studentAuthErrorResponse(error) ?? Response.json({ error: "لازم تسجّل دخول الأول." }, { status: 401 });
  }

  const claims = verifyPlaybackToken(new URL(request.url).searchParams.get("t"));
  if (!claims || claims.portalUserId !== student.userId) {
    return Response.json({ error: "رابط التشغيل منتهي أو غير صالح." }, { status: 403 });
  }
  const bind = cookieValue(request, playbackBindCookieName(claims.sessionId));
  if (!playbackBindMatches(bind, student.userId, claims.sessionId, claims.deviceHash)) {
    return Response.json({ error: "رابط التشغيل مربوط بجلسة وجهاز الطالب الأصليين." }, { status: 403 });
  }

  // eslint-disable-next-line
  const admin = createAdminClient() as any;
  const [{ data: session }, { data: lecture }] = await Promise.all([
    admin
      .from("video_playback_sessions")
      .select("id, lecture_id, student_id, portal_user_id, device_hash, ended_at, last_heartbeat_at")
      .eq("id", claims.sessionId)
      .maybeSingle(),
    admin
      .from("video_lectures")
      .select("id, course_id, sort_order, created_at, teacher_id, group_id, status, expires_at, provider_key")
      .eq("id", claims.lectureId)
      .maybeSingle(),
  ]);
  if (
    !session ||
    session.ended_at ||
    session.portal_user_id !== student.userId ||
    session.student_id !== claims.studentId ||
    session.lecture_id !== claims.lectureId ||
    session.device_hash !== claims.deviceHash
  ) {
    return Response.json({ error: "جلسة المشاهدة مش نشطة على الجهاز ده." }, { status: 403 });
  }
  if (
    !lecture ||
    lecture.status !== "published" ||
    lecture.provider_key !== claims.key ||
    (lecture.expires_at && new Date(lecture.expires_at).getTime() <= Date.now())
  ) {
    return Response.json({ error: "المحاضرة مش متاحة." }, { status: 404 });
  }

  const rosters = await rostersForPortalUser(student.userId, admin);
  const roster = rosters.find(
    (row) => row.id === claims.studentId && row.group_id === lecture.group_id && row.teacher_id === lecture.teacher_id
  );
  if (!roster) return Response.json({ error: "المحاضرة دي لمجموعة تانية." }, { status: 403 });
  const [sub, seatResult] = await Promise.all([
    openSubscription(lecture.teacher_id, admin),
    admin
      .from("video_seat_assignments")
      .select("id")
      .eq("teacher_id", lecture.teacher_id)
      .eq("student_id", roster.id)
      .is("released_at", null)
      .maybeSingle(),
  ]);
  if (!subscriptionLive(sub) || !seatResult.data) {
    return Response.json({ error: "مقعد الفيديو مش مفعّل حاليًا." }, { status: 403 });
  }
  const gate = await lectureGate(lecture, roster.id, student.userId, admin);
  if (gate.locked) return Response.json({ error: lectureGateError(gate), gate }, { status: 403 });

  const objectUrl = presignedPlaybackObjectUrl(claims.key, 300);
  if (!objectUrl) return Response.json({ error: "تشغيل الفيديو مش مربوط." }, { status: 503 });
  const range = request.headers.get("range");
  const upstream = await fetch(objectUrl, {
    method,
    headers: range ? { range } : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  if (!upstream.ok && upstream.status !== 416) {
    return Response.json({ error: "مقدرناش نشغّل المحاضرة دلوقتي." }, { status: upstream.status === 404 ? 404 : 502 });
  }
  const headers = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "private, no-store");
  headers.set("content-disposition", "inline");
  headers.set("x-content-type-options", "nosniff");
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export async function GET(request: Request) {
  return play(request, "GET");
}

export async function HEAD(request: Request) {
  return play(request, "HEAD");
}
