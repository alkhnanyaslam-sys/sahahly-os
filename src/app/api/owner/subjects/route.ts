import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { LANGUAGES } from "@/lib/owner-question-shared";
import { guardOwnerApi, tableOf } from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * تعديل مادة: الاسم والتفعيل والترتيب واللغة. لا حذف.
 * ملحوظة: اسم المادة في subjects مرتبط نصيًا بأسئلة البنك (question_bank.subject)،
 * فإعادة التسمية هنا لا تنقل الأسئلة — الواجهة تنبّه لذلك قبل الحفظ.
 */
export async function PATCH(request: Request) {
  const denied = await guardOwnerApi(request, { write: true, scope: "subjects.manage" });
  if (denied) return denied;

  let body: {
    id?: unknown;
    name?: unknown;
    language?: unknown;
    isActive?: unknown;
    sortOrder?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return ownerJson({ error: "الطلب مش مظبوط. جرّب تاني." }, 400);
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const language = typeof body.language === "string" ? body.language : "";
  const sortOrder =
    typeof body.sortOrder === "number" && Number.isInteger(body.sortOrder)
      ? body.sortOrder
      : null;
  if (!id || !name) return ownerJson({ error: "المادة واسمها مطلوبان." }, 400);
  if (!(LANGUAGES as readonly string[]).includes(language))
    return ownerJson({ error: "اللغة غير معروفة." }, 400);
  if (typeof body.isActive !== "boolean")
    return ownerJson({ error: "حالة التفعيل لازم تكون تشغيل أو إيقاف." }, 400);
  if (sortOrder === null || sortOrder < 0 || sortOrder > 10000)
    return ownerJson({ error: "الترتيب لازم يكون رقمًا صحيحًا غير سالب." }, 400);

  const admin = createAdminClient();
  const { data: current, error: readError } = await tableOf(admin, "subjects")
    .select("id, name, language, is_active, sort_order")
    .eq("id", id)
    .maybeSingle()
    .abortSignal(ownerTimeout());
  if (readError) return ownerJson({ error: "تعذّرت قراءة المادة. جرّب تاني." }, 500);
  if (!current) return ownerJson({ error: "المادة غير موجودة." }, 404);

  const { error } = await tableOf(admin, "subjects")
    .update({ name, language, is_active: body.isActive, sort_order: sortOrder })
    .eq("id", id)
    .abortSignal(ownerTimeout(10000));
  if (error) {
    const duplicate = /duplicate|unique/i.test(String(error.message ?? ""));
    return ownerJson(
      {
        error: duplicate
          ? "فيه مادة بنفس الاسم واللغة أصلًا."
          : "تعذّر حفظ تعديل المادة. جرّب تاني.",
      },
      duplicate ? 409 : 500
    );
  }

  await auditOwnerAction({
    action: "subject.update",
    entityType: "subjects",
    entityId: id,
    details: {
      from: {
        name: current.name,
        language: current.language,
        isActive: current.is_active,
        sortOrder: current.sort_order,
      },
      to: { name, language, isActive: body.isActive, sortOrder },
    },
  });
  return ownerJson({ ok: true, id });
}
