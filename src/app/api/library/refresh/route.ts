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
    console.error("[library/refresh] auth check failed:", error);
    return NextResponse.json({ error: "مش عارفين نتأكد من حسابك." }, { status: 500, headers: HEADERS });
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
      // الرابط من قاعدة البيانات: https عام فقط، لا عناوين داخلية/محلية،
      // وردّ بحجم مسقوف — صف متلاعب فيه ما يبقاش SSRF ولا قنبلة ذاكرة.
      const target = new URL(row.index_url);
      const host = target.hostname.toLowerCase();
      const privateHost =
        host === "localhost" ||
        host.endsWith(".local") ||
        host.endsWith(".internal") ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host === "169.254.169.254" ||
        host === "::1" ||
        host.startsWith("[::1]");
      if (target.protocol !== "https:" || privateHost) {
        throw new Error("رابط الفهرس مش https عام مسموح.");
      }
      const response = await fetch(target, {
        headers: { "User-Agent": "NazemlyLibrary/1.0 (+https://sahahly-os.vercel.app/library)" },
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
        redirect: "error",
      });
      const declared = Number(response.headers.get("content-length") ?? "");
      if (Number.isFinite(declared) && declared > 2 * 1024 * 1024) {
        throw new Error("رد الفهرس أكبر من الحد المسموح.");
      }
      let text = "";
      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          if (received > 2 * 1024 * 1024) {
            await reader.cancel().catch(() => {});
            throw new Error("رد الفهرس أكبر من الحد المسموح.");
          }
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
      }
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
      // رسائلنا المقصودة بس بتظهر؛ خطأ الشبكة الخام للتسجيل الخادمي
      // والرد/الملاحظة رسالة عامة (بند أمن ٢٠).
      const raw = error instanceof Error ? error.message : "request failed";
      const safe = [
        "رابط الفهرس مش https عام مسموح.",
        "رد الفهرس أكبر من الحد المسموح.",
      ].includes(raw)
        ? raw
        : "الطلب فشل. الصفوف المحفوظة هي آخر قراءة ناجحة.";
      if (safe !== raw) {
        console.error(`[library/refresh] section ${row.section} failed:`, raw);
      }
      await table
        .update({
          status: "blocked",
          last_checked_at: checkedAt,
          note: safe,
        })
        .eq("section", row.section);
      results.push({ section: row.section, ok: false, httpStatus: null, rowCount: null, error: safe });
    }
  }

  return NextResponse.json({ checked: results.length, results }, { headers: HEADERS });
}
