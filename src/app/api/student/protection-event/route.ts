import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";
import { requireApiStudent, studentAuthErrorResponse } from "@/lib/student-auth";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
const schema = z.object({
  surface: z.enum(["assessment", "video", "bank_quiz", "exam_round"]),
  resourceId: z.string().max(120).optional(),
  eventType: z.enum(["hidden", "blur", "print_screen", "copy", "context_menu", "shortcut", "fullscreen_exit"]),
});

export async function POST(request: Request) {
  let student;
  try { student = await requireApiStudent(); }
  catch (error) { return studentAuthErrorResponse(error) ?? Response.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500 }); }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "طلب غير صالح." }, { status: 400 });
  if (!(await allowRequest("protection-event", student.userId, 60, 60))) {
    return Response.json({ ok: true, throttled: true });
  }
  const admin = createAdminClient();
  await (admin as any).from("content_protection_events").insert({
    portal_user_id: student.userId,
    surface: parsed.data.surface,
    resource_id: parsed.data.resourceId ?? null,
    event_type: parsed.data.eventType,
  });
  return Response.json({ ok: true });
}
