import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * القطع المقروءة (passages) على مسار القراءة.
 *
 * ليه الملف ده موجود: القطعة بتتحمّل في جدول `passages` والصف في `question_bank`
 * بيشاور عليها بـ `passage_id`، ومفيش مفتاح أجنبي يمنع صف يشاور على قطعة مش
 * موجودة. مسار ورقة المدرس كان بيسقط الصف ده، ومسار كويز الطالب ما كانش
 * بيسأل أصلًا: الطالب كان بياخد سؤال «حسب النص السابق» ومفيش نص قدامه.
 *
 * القاعدة هنا واحدة وبتحكم كل مسار بيقرا: **صف بيشاور على قطعة، والقطعة مش
 * موجودة أو نصها فاضي، مايتعرضش لحد.** الفشل بيقفل (fail closed) مش بيفتح:
 * السكوت عن سؤال أنضف من سؤال مستحيل الإجابة.
 */

export type PassageRow = { id: string; text: string | null };

/** نصوص القطع لمعرّفات معينة. المعرّفات اللي مش موجودة ما بترجعش في الـ Map. */
export async function passageTextsFor(
  admin: SupabaseClient,
  passageIds: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const ids = [...new Set(passageIds.filter((id): id is string => Boolean(id)))];
  const texts = new Map<string, string>();
  if (ids.length === 0) return texts;
  const { data, error } = await admin.from("passages").select("id, text").in("id", ids);
  if (error) throw new Error(`passages read failed: ${error.message}`);
  for (const row of (data ?? []) as PassageRow[]) {
    const text = (row.text ?? "").trim();
    if (text) texts.set(row.id, row.text as string);
  }
  return texts;
}

/**
 * نص القطعة اللي الصف بيشاور عليها، أو null لو الصف مش بيشاور على قطعة.
 * الصف اللي بيشاور على قطعة مش موجودة بيرجع `{ ok: false }` - والشكل ده مقصود:
 * `null` معناها «مفيش قطعة أصلًا»، وهي حاجة تانية خالص عن «القطعة ضايعة».
 */
export function passageFor(
  row: { passage_id?: string | null },
  texts: Map<string, string>
): { ok: true; text: string | null } | { ok: false; reason: string } {
  const id = row.passage_id ?? null;
  if (!id) return { ok: true, text: null };
  const text = texts.get(id);
  if (!text) {
    return { ok: false, reason: `السؤال بيشاور على قطعة مش موجودة أو نصها فاضي (${id})` };
  }
  return { ok: true, text };
}
