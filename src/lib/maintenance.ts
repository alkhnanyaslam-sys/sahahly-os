import { createAdminClient } from "@/lib/supabase/server";

/**
 * صيانة دورية: بتتنادى من طابور المراجعة ومن المهمة اليومية.
 *
 * 1) ورقة اتصححت آليًا وماخلصتش (pending_ai) بتتحوّل مراجعة يدوية برسالة
 *    المدرس يفهمها، بدل ما تفضل معلّقة في النص من غير درجة ومن غير سبب.
 * 2) ملفات اترفعت ومحدش عمل بيها تسليم (رفع اتقطع في النص) بتتمسح بعد يوم.
 */

const RAW_BUCKET = "raw-submissions";
/** مخازن مفاتيحها معرّف مدرس: لو المدرس نفسه اتمسح، ملفاته بقت يتيمة. */
const TEACHER_BUCKETS = ["mark-schemes", "graded-pdfs", "paper-transcripts", "payment-proofs"];
const STALE_AFTER_MINUTES = 15;
const ORPHAN_AFTER_HOURS = 24;


const PAGE = 1000;

/**
 * قراءة كل الصفوف بتصفح مرتب ثابت: PostgREST بيقطع عند 1000 بصمت،
 * والتصفح بـrange من غير ORDER BY ممكن يكرر صفوف ويسيب صفوف بين
 * الصفحات — والكنس التدميري اللي بيبني على القراءة دي كان ممكن يمسح
 * ملفات حية شايفها يتيمة. الترتيب بمفتاح فريد ثابت شرط قبل أي حذف.
 */
async function fetchAllRows<T>(
  table: string,
  columns: string,
  orderColumn: string
): Promise<T[]> {
  if (!/^[a-z_][a-z0-9_]*$/.test(orderColumn)) {
    throw new Error(`عمود ترتيب غير آمن: ${orderColumn}`);
  }
  const admin = createAdminClient();
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .order(orderColumn, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`تعذر قراءة ${table}: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

async function referencedRawPaths(): Promise<Set<string>> {
  const submissions = await fetchAllRows<{ raw_files_urls?: string[] | null }>(
    "submissions",
    "id, raw_files_urls",
    "id"
  );
  const referenced = new Set<string>();
  for (const row of submissions ?? []) {
    for (const url of row.raw_files_urls ?? []) referenced.add(url);
  }
  return referenced;
}

async function ownerIds(): Promise<{ studentIds: Set<string>; teacherIds: Set<string> }> {
  const studentRows = await fetchAllRows<{ id: string }>("students", "id", "id");
  const studentIds = new Set((studentRows ?? []).map((r) => r.id));
  // الطالب اللي سجّل بنفسه: معرّفه user_id في student_profiles، ومفيش صف ليه
  // في جدول المدرّس. من غيره ملفاته هتتمسح وهي شغالة.
  const profileRows = await fetchAllRows<{ user_id: string | null }>(
    "student_profiles",
    "user_id",
    "user_id"
  );
  for (const row of profileRows ?? []) {
    if (row.user_id) studentIds.add(row.user_id);
  }
  const teacherRows = await fetchAllRows<{ id: string }>("teachers", "id", "id");
  const teacherIds = new Set((teacherRows ?? []).map((r) => r.id));
  return { studentIds, teacherIds };
}

/** سرد مجلد Storage كاملًا بتصفح offset بدل أول 1000 بس. */
async function listAll(bucket: string, prefix: string) {
  const admin = createAdminClient();
  const items: { name: string; id: string | null; created_at?: string }[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: PAGE, offset });
    if (error) throw new Error(`تعذر قراءة مجلد ${bucket}/${prefix}: ${error.message}`);
    items.push(...((data ?? []) as typeof items));
    if (!data || data.length < PAGE) return items;
  }
}

export async function sweepStaleSubmissions(teacherId?: string): Promise<number> {
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_AFTER_MINUTES * 60 * 1000).toISOString();

  // من صفحة مدرس: تقييماته بس. الكرون وحده بيمرّر من غير مدرس (شامل).
  let assessmentIds: string[] | null = null;
  if (teacherId) {
    const { data: assessments, error: assessmentsError } = await admin
      .from("assessments")
      .select("id")
      .eq("teacher_id", teacherId);
    if (assessmentsError) throw new Error(`تعذر تحويل الأوراق المعلّقة: ${assessmentsError.message}`);
    assessmentIds = (assessments ?? []).map((row) => row.id as string);
    if (assessmentIds.length === 0) return 0;
  }

  let query = admin
    .from("submissions")
    .update({
      status: "needs_review",
      ai_feedback_summary:
        "التصحيح الآلي ماخلصش في الوقت المتوقع. الورقة محتاجة مراجعة يدوية عشان الدرجة تطلع صح.",
    })
    .eq("status", "pending_ai")
    .lt("submitted_at", cutoff);
  if (assessmentIds) query = query.in("assessment_id", assessmentIds);
  const { data, error } = await query.select("id");

  if (error) throw new Error(`تعذر تحويل الأوراق المعلّقة: ${error.message}`);
  return data?.length ?? 0;
}

export interface OrphanSweep {
  scanned: number;
  removed: string[];
  keptReferenced: number;
}

/** ملفات في مجلد التسليمات مفيش أي تسليم بيشاور عليها، وأقدم من يوم. */
export async function removeOrphanUploads(): Promise<OrphanSweep> {
  const admin = createAdminClient();

  const referenced = await referencedRawPaths();

  // بنقرا المجلدات بمستوى واحد: {student_id}/{assessment_id}/{file}
  const folders = await listAll(RAW_BUCKET, "");

  const cutoff = Date.now() - ORPHAN_AFTER_HOURS * 60 * 60 * 1000;
  const removed: string[] = [];
  const candidates: string[] = [];
  let scanned = 0;
  let keptReferenced = 0;

  for (const studentFolder of folders ?? []) {
    if (!studentFolder.name) continue;
    const assessments = await listAll(RAW_BUCKET, studentFolder.name);
    for (const assessmentFolder of assessments ?? []) {
      const prefix = `${studentFolder.name}/${assessmentFolder.name}`;
      const files = await listAll(RAW_BUCKET, prefix);
      for (const file of files ?? []) {
        const path = `${prefix}/${file.name}`;
        scanned += 1;
        if (referenced.has(path)) {
          keptReferenced += 1;
          continue;
        }
        const createdAt = file.created_at ? Date.parse(file.created_at) : NaN;
        if (!Number.isFinite(createdAt) || createdAt > cutoff) continue;
        candidates.push(path);
      }
    }
  }

  // إعادة تحقق قبل الحذف مباشرة: تسليم اتعمل أثناء المسح ممكن يشاور
  // على ملف كان مرشحًا للحذف. اللي بقى مرجعيًا في القراءة التانية يفضل.
  if (candidates.length > 0) {
    const stillReferenced = await referencedRawPaths();
    for (const path of candidates) {
      if (stillReferenced.has(path)) {
        keptReferenced += 1;
        continue;
      }
      const { error: removeError } = await admin.storage.from(RAW_BUCKET).remove([path]);
      if (!removeError) removed.push(path);
    }
  }

  return { scanned, removed, keptReferenced };
}


export interface OwnerlessSweep {
  removed: string[];
  scanned: number;
}

/**
 * ملفات مالكها مش موجود خلاص: مجلد طالب مش في جدول الطلاب، أو مجلد مدرس مش في
 * جدول المدرسين. دي بتتمسح فورًا، مش بعد يوم، لأن مفيش حساب هيرجع يفتحها.
 *
 * مالك ورقة مرفوعة ممكن يكون:
 * - صف طالب عند مدرس (جدول students)، أو
 * - طالب سجّل بنفسه على المنصة (صف في student_profiles ومش بالضرورة في students).
 * الاتنين مالكين، ولو اتأخد بالجدول الأول بس، ملفات الطالب اللي سجّل بنفسه
 * تتحسب يتيمة وتتمسح وهو لسه بيستخدمها.
 */
export async function removeOwnerlessFiles(): Promise<OwnerlessSweep> {
  const admin = createAdminClient();
  const removed: string[] = [];
  let scanned = 0;

  const { studentIds, teacherIds } = await ownerIds();

  const buckets = [RAW_BUCKET, ...TEACHER_BUCKETS];
  for (const bucket of buckets) {
    const known = bucket === RAW_BUCKET ? studentIds : teacherIds;
    const folders = await listAll(bucket, "");
    for (const folder of folders ?? []) {
      const ownerId = folder.name;
      if (!ownerId) continue;
      if (known.has(ownerId)) continue;
      scanned += 1;
      const inner = await listAll(bucket, ownerId);
      const paths: string[] = [];
      for (const item of inner ?? []) {
        if (item.id === null || item.name === ".emptyFolderPlaceholder") {
          // مجلد جوه مجلد: {student}/{assessment}/{file}
          const files = await listAll(bucket, `${ownerId}/${item.name}`);
          for (const file of files ?? []) {
            if (file.id) paths.push(`${ownerId}/${item.name}/${file.name}`);
          }
          continue;
        }
        paths.push(`${ownerId}/${item.name}`);
      }
      if (paths.length === 0) continue;
      // إعادة تحقق قبل الحذف مباشرة: مالك اتسجل أثناء المسح ملفاته تفضل.
      const fresh = await ownerIds();
      const freshKnown = bucket === RAW_BUCKET ? fresh.studentIds : fresh.teacherIds;
      if (freshKnown.has(ownerId)) continue;
      const { error } = await admin.storage.from(bucket).remove(paths);
      if (!error) removed.push(...paths.map((path) => `${bucket}/${path}`));
    }
  }

  return { removed, scanned };
}
