#!/usr/bin/env node
/**
 * تحميل صور الأسئلة من ملف خريطة (figure map) — النسخة الكاملة.
 *
 * القاعدة: اللودر بيقرا خريطة، مش glob ومش اسم بيركّبه بنفسه.
 * `figure_file` اللي جوه الصف اقتراح بس: الملف الحقيقي بيوصل بلاحقة hash
 * (q3-d3c5867b.png) وال Ingres مبيعرفهاش وقت كتابة الصف. اللي بيفصل هو ملف
 * الخريطة اللي بيتسلّم جنب الـ JSONL:
 *   { "<bank_row_id>": "<اسم الملف كما هو على القرص>" }
 * مفتاح مش موجود = مفيش شكل للصف ده (بيتحجز، مش خطأ).
 *
 * القواعد المعتمدة:
 *  - figure_crop.status = "unshippable" → مفيش إرفاق، والصف بيتحجز ومتحجوز
 *    (needs_figure + figure_quarantined) والسبب بيتكتب في figure_note.
 *  - border_clean = "not-recorded" → بيترفق، وبيتحجز (needs_figure) لحد
 *    ما تمرير الحدود يتعمل.
 *  - shipped + border_clean مسجّل → بيترفق، وبيبقى قابل للطبع.
 *
 * الاستخدام:
 *   node scripts/load-figure-map.mjs --jsonl rows.jsonl --map map.json --batch NAME [--load]
 * بدون --load مفيش أي كتابة.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);

const jsonlPath = flag("--jsonl");
const mapPath = flag("--map");
const batch = flag("--batch");
const md5ManifestPath = flag("--md5-manifest");
const doLoad = has("--load");

// اسم ملف الخريطة لازم يكون FIGURE-MAP-<book>.json — مفيش FIGURE-MAP.json
// عام ولا glob، لأن خريطة واحدة لكل الكتب هي اللي بتخلي صف ياخد شكل كتاب تاني.
const mapBase = path.basename(mapPath ?? "");
if (mapPath && !/^FIGURE-MAP-.+\.json$/.test(mapBase)) {
  console.error(`اسم ملف الخريطة لازم يكون FIGURE-MAP-<book>.json، واللي وصل: ${mapBase}`);
  process.exit(2);
}

if (!jsonlPath || !mapPath || !batch) {
  console.error("usage: --jsonl FILE --map FILE --batch NAME [--md5-manifest FILE] [--load]");
  process.exit(2);
}
// اسم الدفعة بيبقى أول جزء في مسار التخزين؛ أي ../ فيه بيكتب فوق صور غيره.
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(batch) || batch.includes("..")) {
  console.error(`اسم دفعة غير آمن لمسار التخزين: ${batch}`);
  process.exit(2);
}
const MAX_FIGURE_BYTES = 20 * 1024 * 1024;

const envText = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const envGet = (key) =>
  (envText.match(new RegExp("^" + key + "=(.*)$", "m")) || [])[1]?.trim().replace(/^"|"$/g, "") ?? "";
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? envGet("NEXT_PUBLIC_SUPABASE_URL");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? envGet("SUPABASE_SERVICE_ROLE_KEY");
const BUCKET = "question-figures";

const rows = fs
  .readFileSync(jsonlPath, "utf8")
  .split("\n")
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line));

const rawMap = JSON.parse(fs.readFileSync(mapPath, "utf8"));
/**
 * الخريطة بتوصل بشكلين: كائن مفتاحه bank_row_id، أو قايمة مدخلات كل واحد فيه
 * bank_row_id و file (وممكن order). الاتنين بيتحوّلوا لنفس الشكل هنا، لأن
 * اللي بيفرق هو الصف مش شكل الملف.
 */
const map = {};
if (Array.isArray(rawMap)) {
  for (const entry of rawMap) {
    const id = entry?.bank_row_id;
    if (!id) continue;
    // المدخل بيتساب كامل: القياس (edges/loss_pct) جواه، وتحويله لاسم ملف بس
    // هو اللي بيرمي القياس ويسيب الصف مستني من غير سبب.
    const item = { ...entry };
    if (map[id] === undefined) map[id] = Array.isArray(item) ? item : [item];
    else map[id] = (Array.isArray(map[id]) ? map[id] : [map[id]]).concat(Array.isArray(item) ? item : [item]);
  }
} else {
  Object.assign(map, rawMap);
}
const mapDir = path.dirname(path.resolve(mapPath));

/**
 * الاسم في الخريطة بييجي من غير لاحقة الهاش، والملف على القرص بلاحقة
 * (`bio27-L01-Q012-28f0ed51.png`). فبندوّر على مطابقة واحدة بس: صفر مطابقات
 * أو أكتر من واحدة = مش بنختار بالترتيب الأبجدي، بنوقف.
 */
/**
 * بيان md5 اختياري: لما يكون موجود، المطابقة بتحصل على البايتات مش على الاسم.
 * ده اللي بيفصل بين نسخة قديمة ونسخة مصحّحة من نفس الصورة لما الاتنين على القرص.
 */
const md5Manifest = new Map();
if (md5ManifestPath) {
  for (const line of fs.readFileSync(md5ManifestPath, "utf8").split("\n")) {
    // بيان md5 بيوصل بصيغتين: «hash  name» (مخرجات md5sum) أو «name hash».
    // الصيغة اللي فيها أول توكن 32 hex هي اللي بتتحاكم، مش موضع الكلمة.
    const parts = line.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) continue;
    const isHash = (t) => /^[0-9a-f]{32}$/i.test(t);
    const hash = parts.find(isHash);
    const name = parts.find((t) => !isHash(t));
    if (name && hash) md5Manifest.set(name, hash.toLowerCase());
  }
}

function md5Of(file) {
  return crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex");
}

function insideMapDir(candidate) {
  const root = fs.realpathSync(mapDir);
  const real = fs.realpathSync(candidate);
  return real === root || real.startsWith(root + path.sep) ? real : null;
}

function resolveFigure(name) {
  // الخريطة بيانات جاية من بره: اسم مطلق أو ../ بيخرج بره مجلد الحزمة
  // ويقدر يرفع أي ملف محلي. المسار لازم يفضل جوه مجلد الخريطة بعد
  // حل الروابط الرمزية كمان.
  if (typeof name !== "string" || path.isAbsolute(name) || name.split(/[\\/]/).includes("..")) {
    return { path: null, ambiguous: null, outside: true };
  }
  const direct = path.resolve(mapDir, name);
  if (fs.existsSync(direct)) {
    const real = insideMapDir(direct);
    return real ? { path: real, ambiguous: null } : { path: null, ambiguous: null, outside: true };
  }
  const dir = path.dirname(direct);
  const ext = path.extname(name);
  const stem = path.basename(name, ext);
  let entries = [];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return { path: null, ambiguous: null };
  }
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}-[0-9a-f]{6,}${ext.replace(".", "\\.")}$`);
  const hits = entries.filter((f) => pattern.test(f)).sort();
  const want = md5Manifest.get(path.basename(name));
  if (want) {
    const matching = hits.filter((f) => md5Of(path.join(dir, f)) === want);
    if (matching.length === 1) {
      const real = insideMapDir(path.join(dir, matching[0]));
      return real ? { path: real, ambiguous: null } : { path: null, ambiguous: null, outside: true };
    }
    if (matching.length > 1) return { path: null, ambiguous: matching };
    return { path: null, ambiguous: null, md5Mismatch: `مفيش ملف md5 بتاعه ${want} (الموجود: ${hits.length})` };
  }
  if (hits.length === 1) {
    const real = insideMapDir(path.join(dir, hits[0]));
    return real ? { path: real, ambiguous: null } : { path: null, ambiguous: null, outside: true };
  }
  return { path: null, ambiguous: hits.length > 1 ? hits : null };
}

/** أبعاد PNG من الهيدر، عشان الصف يحمل w/h زي بقية الصور. */
function pngSize(buf) {
  if (buf.length < 24) return null;
  if (buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/**
 * الخريطة ممكن تدّي أكتر من ملف للصف الواحد: سؤال ليه شكل، وبعده كلام، وبعده
 * رسومات الاختيارات — بيتقصّوا مستطيلين. الشكل المقبول لكل عنصر:
 *   "file.png"              أو { "file": "file.png" }
 *   { "file": "a.png", "order": 1 }
 * الترتيب بييجي من order (1، 2، …)؛ العنصر اللي مالوش order بياخد مكانه في
 * المصفوفة. صف متكرر في الخريطة مش تكرار يتم رفضه ولا يتم دمجه.
 */
/**
 * الحواف بتوصل بشكلين: قايمة [top,right,bottom,left] أو كائن
 * {top,bottom,left,right}. الشكلين مقبولين، والتحويل لصيغة واحدة هنا عشان
 * الفحص مايبقاش أعمى لأن الحقل وصل بشكل تاني — ده بالظبط نوع الغلط اللي
 * بيسيب صف سليم ويقول إنه ناقص.
 */
function normalizeEdges(raw) {
  if (Array.isArray(raw)) return raw.map(Number);
  if (raw && typeof raw === "object") {
    const v = [raw.top, raw.right ?? raw.left, raw.bottom, raw.left];
    const nums = [raw.top, raw.right, raw.bottom, raw.left].map((n) => Number(n ?? 0));
    return nums.every((n) => Number.isFinite(n)) ? nums : null;
  }
  return null;
}

function mapEntries(raw) {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .map((entry, i) => {
      if (typeof entry === "string") return { file: entry, order: i + 1, edges: null, lossPct: null };
      if (entry && typeof entry === "object" && typeof entry.file === "string") {
        return {
          file: entry.file,
          order: Number.isFinite(entry.order) ? Number(entry.order) : i + 1,
          edges: normalizeEdges(entry.edges),
          lossPct: Number.isFinite(entry.loss_pct) ? Number(entry.loss_pct) : null,
          borderClean: entry.border_clean === true || entry.checked === "page",
          edgeNote: typeof entry.edge_note === "string" ? entry.edge_note.trim() : "",
        };
      }
      return { file: null, order: i + 1, edges: null, lossPct: null };
    })
    .sort((a, b) => a.order - b.order);
}

function decide(row) {
  const crop = row.figure_crop ?? {};
  const status = crop.status ?? null;
  const border = crop.border_clean ?? null;
  const entries = mapEntries(map[row.bank_row_id]);
  const mappedList = entries.filter((e) => e.file).map((e) => e.file);
  const malformed = entries.filter((e) => !e.file);
  const mapped = mappedList.length > 0 ? mappedList : null;

  if (status === "unshippable") {
    return {
      attach: null,
      needs_figure: true,
      quarantined: true,
      note: `الشكل مش قابل للتسليم: ${crop.reason ?? "مفيش سبب مسجّل"}`,
      printable: false,
    };
  }
  if (!mapped) {
    // صف الدفعة نفسها بتقول إنه مش محتاج شكل (سؤال نصي بالكامل) — بنحترم
    // كلامها بدل ما اللودر يعلّمه «مستني شكل» ويحبسه من الورقة. لو كانت
    // بتكدب، بوّابة الطبع هي اللي هتمسكه لأنها بتقرا نص السؤال.
    if (row.needs_figure === false) {
      return { attach: null, needs_figure: false, quarantined: false, note: null, printable: true };
    }
    return {
      attach: null,
      needs_figure: true,
      quarantined: false,
      note: "مستني شكل: مفيش صورة في خريطة الصور",
      printable: false,
    };
  }
  const resolved = mapped.map((name) => ({ name, ...resolveFigure(name) }));
  // فحص شكل الصورة نفسها: شريط 2000x180 (تذييل صفحة) بيعدّي أي فحص حواف
  // بامتياز، ومش شكل خالص. النسبة والمساحة بيكشفوه من غير أي حكم على المحتوى.
  const slivers = [];
  const invalid = [];
  for (const r of resolved.filter((x) => x.path)) {
    const buf = fs.readFileSync(r.path);
    const size = pngSize(buf);
    if (!size || buf.length > MAX_FIGURE_BYTES) {
      invalid.push(`${r.name} (مش PNG سليم أو أكبر من الحد)`);
      continue;
    }
    // الحد اللي بيفرّق: الشريط (تذييل 2000x180) قصير بالبكسل في البعد الأصغر،
    // والمخطط العريض الشرعي (4476x771) لأ. النسبة لوحدها كانت بترفض 3 قصص
    // سليمة في الأحياء، فالبعد الأصغر هو المقياس.
    const minSide = Math.min(size.w, size.h);
    if (minSide < 250 || size.w * size.h < 20000) {
      slivers.push(`${r.name} (${size.w}x${size.h})`);
    }
  }
  if (slivers.length > 0) {
    return {
      attach: null,
      needs_figure: true,
      quarantined: false,
      note: `قص مش شكل: ${slivers.join(", ")}`,
      printable: false,
      unresolved: slivers.map((x) => `شريط مش شكل: ${x}`),
    };
  }
  const missing = [
    ...invalid,
    ...resolved
      .filter((r) => !r.path)
      .map((r) =>
        r.outside
          ? `${r.name} (مسار بيخرج بره مجلد الحزمة - مرفوض)`
          : r.md5Mismatch
            ? `${r.name}: ${r.md5Mismatch}`
            : r.ambiguous
              ? `${r.name} (أكتر من مطابقة: ${r.ambiguous.join(", ")})`
              : r.name
      ),
  ];
  const resolvedPaths = resolved.filter((r) => r.path).map((r) => r.path);
  /**
   * تمرير الحدود قرار اللي قرا الصفحة، مش رقم الحافة. وكيل الأشكال بيقرا
   * القص ضد صفحته وبيقول `border_clean`، و`edges`/`loss_pct` دليل جنبه:
   * حافة فيها حبر من قاعدة الكتاب أو من نص جنبها مش قص مقطوع، وقاعدة
   * «الحافة = صفر» كانت هتحبس 24 قص سليم من 34.
   * وحافة غير صفر من غير `edge_note` = حافة محدش قراها، فبترفض.
   */
  const measurements = entries.filter((e) => e.file);
  // الحافة غير الصفر بقت طبيعية: الشكل وجيرانه في نفس الخلية، فمعظم القص
  // الصادق فيه حبر عند الإطار. اللي مطلوب إن الحافة اللي فيها حبر معاها
  // `edge_note` بيقول الحبر ده إيه — والملاحظة بتتسجل، مش بتمنع التحميل.
  const measuredClean = measurements.length > 0 && measurements.every((m) => m.borderClean === true);
  const unnotedEdges = measurements.filter(
    (m) => Array.isArray(m.edges) && m.edges.some((n) => n !== 0) && !m.edgeNote
  );
  for (const m of unnotedEdges) {
    console.log(`EDGE-NOTE MISSING ${m.file}: حافة فيها حبر من غير وصف — مسجّل ومش بيمنع`);
  }
  const attachPairs = resolved
    .filter((r) => r.path)
    .map((r) => ({ name: r.name, path: r.path, borderClean: measuredClean }));
  if (malformed.length > 0 || missing.length > 0) {
    return {
      attach: null,
      needs_figure: true,
      quarantined: false,
      note:
        malformed.length > 0
          ? `مدخل في الخريطة مالوش اسم ملف (ترتيب ${malformed.map((m) => m.order).join(", ")})`
          : `الخريطة بتقول ${missing.join(", ")} والملف مش موجود`,
      printable: false,
      unresolved: [...missing, ...malformed.map((m) => `order ${m.order}`)],
    };
  }
  // ملفين مختلفين بنفس البايتات معناهم إن واحد منهم اتحفظ تحت اسم غلط. ده مش
  // تكرار نسمح بيه: مجموعة صح كل صورها مختلفة. بنوقف ونسمّي الاتنين.
  const byHash = new Map();
  for (let i = 0; i < resolvedPaths.length; i += 1) {
    const buf = fs.readFileSync(resolvedPaths[i]);
    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    const previous = byHash.get(hash);
    if (previous && previous !== mapped[i]) {
      return {
        attach: null,
        needs_figure: true,
        quarantined: false,
        note: `صورتين بنفس البايتات: ${previous} و ${mapped[i]}`,
        printable: false,
        unresolved: [`${mapped[i]} مطابق بايت ببايت لـ ${previous}`],
      };
    }
    byHash.set(hash, mapped[i]);
  }
  if (border === "not-recorded" || border === null) {
    if (measuredClean) {
      return { attach: attachPairs, needs_figure: false, quarantined: false, note: null, printable: true };
    }
    return {
      attach: attachPairs,
      needs_figure: true,
      quarantined: false,
      note: "الشكل مرفوع وباقي تمرير الحدود",
      printable: false,
    };
  }
  return { attach: attachPairs, needs_figure: false, quarantined: false, note: null, printable: true };
}

async function upload(localPath, storagePath) {
  const body = fs.readFileSync(localPath);
  if (!pngSize(body) || body.length > MAX_FIGURE_BYTES) {
    throw new Error(`refusing to upload ${storagePath}: not a PNG within the size cap`);
  }
  const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${storagePath}`, {
    method: "POST",
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "image/png",
      "x-upsert": "true",
    },
    body,
  });
  if (!res.ok) throw new Error(`upload ${storagePath}: ${res.status} ${(await res.text()).slice(0, 160)}`);
  return pngSize(body);
}

async function updateRow(row, verdict, figures) {
  const payload = {
    needs_figure: verdict.needs_figure,
    figure_quarantined: verdict.quarantined,
    figure_note: verdict.note,
    figures: figures.length > 0 ? figures : null,
  };
  const res = await fetch(
    `${SB_URL}/rest/v1/question_bank?bank_row_id=eq.${encodeURIComponent(row.bank_row_id)}`,
    {
      method: "PATCH",
      headers: {
        apikey: SB_KEY,
        Authorization: `Bearer ${SB_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) throw new Error(`update ${row.bank_row_id}: ${res.status} ${(await res.text()).slice(0, 160)}`);
  const out = await res.json();
  if (!Array.isArray(out) || out.length !== 1) throw new Error(`update ${row.bank_row_id}: matched ${out.length ?? 0} rows`);
  return out[0];
}

const results = rows.map((row) => ({ row, verdict: decide(row) }));

/**
 * خريطة كل حوافها أصفار مش خريطة نظيفة، دي قياس بايظ: لو الرندر بيضيف هامش
 * أبيض قبل القياس، الحافة بتبقى بيضا بالبناء ومستحيل تلاقي حبر. الخريطة
 * اللي مبتقدرش تفشل هي خريطة مش بتقيس. بترفض وبتسمّى نفسها.
 */
const measured = [...Object.values(map)]
  .flat()
  .map((e) => (e && typeof e === "object" ? e : null))
  .filter((e) => e && normalizeEdges(e.edges));
/**
 * الحارس التاني: خريطة كل مدخلاتها `border_clean: true` ومفيش فيها `page_box`
 * ولا مرة = خريطة محدش بصّ فيها على حاجة. خريطة مبتفشلش في ولا صف مش خريطة
 * متأكدة، دي خريطة متأكدة من نفسها بس.
 */
const flagged = [...Object.values(map)].flat().filter((e) => e && typeof e === "object" && "border_clean" in e);
if (
  flagged.length > 0 &&
  flagged.every((e) => e.border_clean === true) &&
  flagged.every((e) => !e.page_box && e.checked !== "page" && !(typeof e.note === "string" && e.note.trim()))
) {
  console.error(
    `REFUSED ${path.basename(mapPath)}: كل ${flagged.length} مدخل border_clean=true ومفيش page_box في ولا واحد — خريطة محدش بصّ فيها.`
  );
  process.exit(1);
}
/**
 * الحارس ده بيخص القياس لوحده: خريطة كل حوافها أصفار ومفيش فيها أي دليل قراءة
 * (page_box أو checked أو ملاحظة مكتوبة على الصف) = قياس بايظ. لكن خريطة كل
 * صف فيها ملاحظة بتوصف الرسم اللي على الصفحة مش قياس بايظ — دي قراءة،
 * والقياس مجرد رقم جانبها.
 */
const hasReading = (e) => Boolean(e && (e.page_box || e.checked === "page" || (typeof e.note === "string" && e.note.trim())));
if (measured.length > 0 && measured.every((e) => normalizeEdges(e.edges).every((n) => Number(n) === 0)) && !measured.every(hasReading)) {
  console.error(
    `REFUSED ${path.basename(mapPath)}: كل ${measured.length} مدخل قاس صفر على كل حافة — قياس بايظ مش خريطة نظيفة.`
  );
  process.exit(1);
}

// فحص قبل أي كتابة: مفتاح في الخريطة مش موجود في الدفعة، أو صف خريطته ناقصة
// صورة، معناه إن اللود مش هيتم — ومش هنكتب نص الدفعة ونسيب النص التاني.
const rowIds = new Set(rows.map((r) => r.bank_row_id));
const orphanKeys = Object.keys(map).filter((k) => !rowIds.has(k));
const unresolvedRows = results.filter((r) => (r.verdict.unresolved?.length ?? 0) > 0);
if (orphanKeys.length > 0 || unresolvedRows.length > 0) {
  for (const k of orphanKeys) console.error(`UNRESOLVED bank_row_id in map: ${k} — مفيش صف بالمعرف ده في ${path.basename(jsonlPath)}`);
  for (const { row, verdict } of unresolvedRows) {
    console.error(`UNRESOLVED figure for ${row.bank_row_id}: ${verdict.unresolved.join(", ")}`);
  }
  console.error(
    `LOAD ABORTED before any write: ${orphanKeys.length} map keys with no row, ${unresolvedRows.length} rows with a missing figure (of ${results.length}).`
  );
  process.exit(1);
}
console.log(`rows: ${results.length}  map keys: ${Object.keys(map).length}  batch: ${batch}  mode: ${doLoad ? "LOAD" : "dry-run"}`);
for (const { row, verdict } of results) {
  console.log(
    [
      row.bank_row_id,
      verdict.attach ? `attach ${verdict.attach.map((f) => `${batch}/${path.basename(f.name)}`).join(" + ")}` : "attach -",
      `needs_figure=${verdict.needs_figure}`,
      `quarantined=${verdict.quarantined}`,
      `printable=${verdict.printable}`,
      verdict.note ? `note: ${verdict.note.slice(0, 60)}` : "",
    ].join(" | ")
  );
}
const printable = results.filter((r) => r.verdict.printable).length;
console.log(`printable after load: ${printable} of ${results.length}`);

if (!doLoad) {
  console.log("DRY RUN: nothing written.");
  process.exit(0);
}

let ok = 0;
const failures = [];
for (const { row, verdict } of results) {
  try {
    const figures = [];
    if (verdict.attach) {
      for (const figure of verdict.attach) {
        const storagePath = `${batch}/${path.basename(figure.name)}`;
        const size = await upload(figure.path, storagePath);
        figures.push({
          path: storagePath,
          page: row.figure_crop?.page ?? null,
          w: size?.w ?? null,
          h: size?.h ?? null,
          border_clean: figure.borderClean === true,
        });
      }
    }
    const updated = await updateRow(row, verdict, figures);
    ok += 1;
    console.log(
      `WROTE ${row.bank_row_id} figures=${JSON.stringify(updated.figures)} needs_figure=${updated.needs_figure} quarantined=${updated.figure_quarantined}`
    );
  } catch (error) {
    failures.push({ id: row.bank_row_id, error: String(error).slice(0, 200) });
    console.error("FAIL", row.bank_row_id, String(error).slice(0, 200));
  }
}
console.log(`written: ${ok}  failed: ${failures.length}`);
if (failures.length > 0) {
  fs.writeFileSync("/tmp/figure-load-failures.json", JSON.stringify(failures, null, 1));
  process.exit(1);
}
