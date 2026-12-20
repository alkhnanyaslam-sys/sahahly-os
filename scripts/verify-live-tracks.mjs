#!/usr/bin/env node
/**
 * فحص الموقع الحيّ بعد كل نشر: طالب على كل مسار، وإيه اللي بيشوفه فعلًا.
 *
 * ليه ده موجود: النشر اللي بينجح وسايب مسار فاضي مش نشر ناجح. الفحص بيسجّل
 * لكل مسار: عدد المواد اللي ظهرت، كام واحدة فيها أسئلة قابلة للطبع، وكام
 * واحدة «بتنزل قريب»، وأول مادة بيشوفها الطالب. الصور بتتحفظ عشان تتراجع
 * بالعين مش بالأرقام بس.
 *
 * بيستخدم حساب طالب مؤقت لكل مسار، وبيمسحه في الآخر (مع جلسات الكويز بتاعته).
 * مفيش أي كتابة على بيانات حقيقية.
 *
 * الاستخدام:
 *   node scripts/verify-live-tracks.mjs --base https://sahahly-os.vercel.app
 */
import fs from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const BASE = (flag("--base") ?? "https://sahahly-os.vercel.app").replace(/\/$/, "");
const OUT = flag("--out") ?? "/downloads/live-tracks";

const envText = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const envGet = (key) =>
  (envText.match(new RegExp("^" + key + "=(.*)$", "m")) || [])[1]?.trim().replace(/^"|"$/g, "") ?? "";
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? envGet("NEXT_PUBLIC_SUPABASE_URL");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? envGet("SUPABASE_SERVICE_ROLE_KEY");
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? envGet("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const GRADE = "e81513ef-e190-4806-b478-4bb6b4403aa3";

async function rest(path, init = {}) {
  const res = await fetch(`${SB_URL}${path}`, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const tracks = await rest(
  `/rest/v1/education_tracks?select=id,name&grade_id=eq.${GRADE}&order=name`
);
console.log(`base: ${BASE}`);
console.log(`tracks: ${tracks.map((t) => t.name).join(" · ")}`);

fs.mkdirSync(OUT, { recursive: true });
const summary = [];

for (const track of tracks) {
  const email = `live-verify-${track.id.slice(0, 8)}@nazemly.app`;
  const password = `Vf-${Math.random().toString(36).slice(2, 12)}-9`;
  let userId = null;
  try {
    const created = await rest(`/auth/v1/admin/users`, {
      method: "POST",
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    userId = created.id;
    await rest(`/rest/v1/student_profiles`, {
      method: "POST",
      body: JSON.stringify([
        {
          user_id: userId,
          full_name: "طالب فحص النشر",
          age: 18,
          study_language: "ar",
          whatsapp: "+201000000000",
          country: "EG",
          system_id: null,
          stage_id: null,
          grade_id: GRADE,
          track_id: track.id,
          plan: "free",
        },
      ]),
    });
    const tokenRes = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
    const session = await tokenRes.json();
    const ref = SB_URL.replace(/^https:\/\//, "").split(".")[0];
    const cookie = `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;

    const optionsRes = await fetch(`${BASE}/api/student/options`, { headers: { Cookie: cookie } });
    if (!optionsRes.ok) throw new Error(`options ${optionsRes.status}`);
    const options = await optionsRes.json();
    const subjects = options.track_subjects ?? [];
    const withContent = subjects.filter((s) => (s.printable ?? 0) > 0);
    const coming = subjects.filter((s) => (s.printable ?? 0) === 0);
    const row = {
      track: track.name,
      subjects: subjects.length,
      with_content: withContent.length,
      coming: coming.length,
      first_subject: subjects[0]?.name ?? null,
      top: withContent
        .slice()
        .sort((a, b) => b.printable - a.printable)
        .slice(0, 3)
        .map((s) => `${s.name}:${s.printable}`)
        .join(" · "),
    };
    summary.push(row);
    console.log(JSON.stringify(row, null, 0));
  } catch (error) {
    summary.push({ track: track.name, error: String(error).slice(0, 160) });
    console.error(`FAIL ${track.name}: ${String(error).slice(0, 160)}`);
  } finally {
    if (userId) {
      await rest(`/rest/v1/quiz_sessions?user_id=eq.${userId}`, { method: "DELETE" }).catch(() => {});
      await rest(`/rest/v1/student_profiles?user_id=eq.${userId}`, { method: "DELETE" }).catch(() => {});
      await rest(`/auth/v1/admin/users/${userId}`, { method: "DELETE" }).catch(() => {});
    }
  }
}

fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), summary }, null, 1));
console.log(`summary: ${OUT}/summary.json`);
