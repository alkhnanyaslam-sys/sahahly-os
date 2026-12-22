import { NextResponse } from "next/server";
import { ApiAuthError, requireApiAdminScope } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * تحديث فهارس المكتبة من عند الوزارة.
 *
 * موقع الوزارة بيرفض طلبات السيرفرات (403 من بوابة Azure)، فالطلب ده بيسجّل
 * اللي حصل بالظبط: نجح ولا اترفض. الصفوف المحفوظة مش بتتمسح لما الطلب يفشل —
 * آخر قراءة ناجحة بتفضل ظاهرة، والحالة بتقول إنها آخر قراءة مش قراءة حالية.
 */

const HEADERS = { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

interface IndexRow {
  section: string;
  index_url: string;
}

function countRows(payload: unknown): number | null {
  if (Array.isArray(payload)) return payload.length;
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["books", "data", "items", "rows", "entries"]) {
      const value = record[key];
      if (Array.isArray(value)) return value.length;
    }
  }
  return null;
}

export async function POST() {
  try {
    await requireApiAdminScope("books.manage");
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: HEADERS });
    }
    throw error;
  }

  const admin = createAdminClient();
  // الجدول جديد فمش في الأنواع المولّدة من Supabase بعد.
  const table = admin.from("library_indexes") as any;
  const { data } = await table.select("section, index_url");
  const rows = (data ?? []) as unknown as IndexRow[];

  const results: Array<{
    section: string;
    ok: boolean;
    httpStatus: number | null;
    rowCount: number | null;
    error?: string;
  }> = [];

  for (const row of rows) {
    const checkedAt = new Date().toISOString();
    try {
      const response = await fetch(row.index_url, {
        headers: { "User-Agent": "NazemlyLibrary/1.0 (+https://sahahly-os.vercel.app/library)" },
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      const text = await response.text();
      let rowCount: number | null = null;
      if (response.ok) {
        try {
          rowCount = countRows(JSON.parse(text));
        } catch {
          rowCount = null;
        }
      }
      await table
        .update({
          status: response.ok ? "refreshed" : "blocked",
          http_status: response.status,
          last_checked_at: checkedAt,
          ...(rowCount === null ? {} : { row_count: rowCount }),
          note: response.ok
            ? "اتقرأ من فهرس الوزارة."
            : `الوزارة ردّت ${response.status} على طلب السيرفر، فالصفوف المحفوظة هي آخر قراءة ناجحة.`,
        })
        .eq("section", row.section);
      results.push({ section: row.section, ok: response.ok, httpStatus: response.status, rowCount });
    } catch (error) {
      const message = error instanceof Error ? error.message : "request failed";
      await table
        .update({
          status: "blocked",
          last_checked_at: checkedAt,
          note: `الطلب فشل: ${message}. الصفوف المحفوظة هي آخر قراءة ناجحة.`,
        })
        .eq("section", row.section);
      results.push({ section: row.section, ok: false, httpStatus: null, rowCount: null, error: message });
    }
  }

  return NextResponse.json({ checked: results.length, results }, { headers: HEADERS });
}
