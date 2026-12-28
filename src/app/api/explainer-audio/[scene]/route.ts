import {
  EXPLAINER_AUDIO_STUDENT_B64,
  EXPLAINER_AUDIO_TEACHER_B64,
} from "@/lib/explainer-audio-data";

/**
 * تقديم ملفي التعليق الصوتي العربي لشرح المنصة بنفس بايتات
 * الديمو الأحدث (MP3)، مع دعم Range لقفز المشغل داخل المشهد.
 */
const AUDIO: Record<string, string> = {
  student: EXPLAINER_AUDIO_STUDENT_B64,
  teacher: EXPLAINER_AUDIO_TEACHER_B64,
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ scene: string }> }
) {
  const { scene } = await params;
  const b64 = Object.prototype.hasOwnProperty.call(AUDIO, scene) ? AUDIO[scene] : undefined;
  if (!b64) return new Response("Not found", { status: 404 });
  const buf = Buffer.from(b64, "base64");
  const headers: Record<string, string> = {
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
  };
  const range = request.headers.get("range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match) {
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), buf.length - 1) : buf.length - 1;
    if (start > end || start >= buf.length) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${buf.length}` },
      });
    }
    const slice = buf.subarray(start, end + 1);
    return new Response(new Uint8Array(slice), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${buf.length}`,
        "Content-Length": String(slice.length),
      },
    });
  }
  return new Response(new Uint8Array(buf), {
    headers: { ...headers, "Content-Length": String(buf.length) },
  });
}
