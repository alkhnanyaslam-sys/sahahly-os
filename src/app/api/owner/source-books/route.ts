import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { LICENSE_STATUSES } from "@/lib/owner-question-shared";
import { guardOwnerApi, tableOf } from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
import { getPlatformAdmin } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * تعديل سجل مصدر بنك: license_note وserving وlicense_status بحذر وتدقيق.
 * تنبيه دلالي: serving=true وحده لا يفتح مصدرًا تجاريًا للطالب العادي —
 * بوابة source-books تشترط ترخيصًا موثّقًا، وBOOKS_GATE فوق الكل.
 * تغيير license_status إلى licensed/ministry_official/internal إقرار توثيق
 * من المالك ويُسجّل في التدقيق كما هو.
 */
export async function PATCH(request: Request) {
  const denied = await guardOwnerApi(request, { write: true, scope: "books.manage" });
  if (denied) return denied;

  let body: {
    name?: unknown;
    serving?: unknown;
    licenseStatus?: unknown;
    licenseNote?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return ownerJson({ error: "اسم المصدر مطلوب." }, 400);
  if (typeof body.serving !== "boolean")
    return ownerJson({ error: "حالة الخدمة (serving) لازم تكون تشغيل أو إيقاف." }, 400);
  const licenseStatus = typeof body.licenseStatus === "string" ? body.licenseStatus : "";
  if (!(LICENSE_STATUSES as readonly string[]).includes(licenseStatus))
    return ownerJson({ error: "حالة الترخيص غير معروفة." }, 400);
  const licenseNote =
    typeof body.licenseNote === "string" ? body.licenseNote.trim().slice(0, 1000) : "";
  if (licenseStatus !== "unknown" && !licenseNote)
    return ownerJson(
      { error: "توثيق الترخيص يحتاج ملاحظة تشرح المستند أو الأساس (license_note)." },
      400
    );

  const admin = createAdminClient();
  const { data: current, error: readError } = await tableOf(admin, "source_books")
    .select("name, kind, serving, license_status, license_note")
    .eq("name", name)
    .maybeSingle()
    .abortSignal(ownerTimeout());
  if (readError) return ownerJson({ error: "تعذّرت قراءة المصدر. جرّب تاني." }, 500);
  if (!current) return ownerJson({ error: "المصدر غير مسجل في سجل المصادر." }, 404);

  // فتح باب الخدمة إقرار توثيق من المالك نفسه (تعليق الملف فوق): مدير
  // المحتوى يقدر يقفل serving أو يرجّع الترخيص unknown، لكن ما يفتحش
  // serving ولا يوثّق ترخيصًا بنفسه.
  const opening =
    (body.serving === true && current.serving !== true) ||
    (licenseStatus !== "unknown" && licenseStatus !== current.license_status);
  if (opening) {
    const actor = await getPlatformAdmin().catch(() => null);
    if (!actor || actor.role !== "owner") {
      return ownerJson(
        { error: "فتح خدمة مصدر أو توثيق ترخيصه للمالك بس." },
        403
      );
    }
  }

  const { error } = await tableOf(admin, "source_books")
    .update({
      serving: body.serving,
      license_status: licenseStatus,
      license_note: licenseNote || null,
      updated_at: new Date().toISOString(),
    })
    .eq("name", name)
    .abortSignal(ownerTimeout(10000));
  if (error) return ownerJson({ error: "تعذّر حفظ تعديل المصدر. جرّب تاني." }, 500);

  await auditOwnerAction({
    action: "source_book.update",
    entityType: "source_books",
    entityId: name,
    details: {
      from: {
        serving: current.serving,
        licenseStatus: current.license_status,
        licenseNote: current.license_note,
      },
      to: { serving: body.serving, licenseStatus, licenseNote: licenseNote || null },
    },
  });
  return ownerJson({ ok: true, name });
}
