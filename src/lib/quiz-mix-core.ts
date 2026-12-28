/**
 * خلط الأسئلة: ٢٥٪ صور + مستوى صعوبة حقيقي متدرج (قرار إسلام، 28 ديسمبر 2026).
 *
 * «الأسئلة عشوائية نص وصور، كل 100 سؤال منهم 25 صورة، متدرجة المستوى
 * وتقييم صعوبة حقيقي مش أي كلام، أفكار صعبة، واعلَ بالمستوى حسب ما
 * الطالب أو المدرس يحدد.»
 *
 * الحقيقة قبل الكود ده: مفيش حقل صعوبة موثوق في البنك. عمود `level`
 * بيحمل الصف الدراسي («الثالث الثانوي») من إدخال المدرس والتحميلات،
 * ومسار حصاد الكويزات بس هو اللي كتب فيه easy/medium/hard. واختيار
 * كويز الطالب ماكانش بيقرا المستوى أصلًا: الطالب يختار «صعب» والبركة
 * تتخلط كلها على بعضها. وورقة المدرس ماكانش فيها مستوى خالص، وصفوف
 * `needs_figure` كانت بره بركتها حتى لو الشكل مرفوع معاها.
 *
 * القواعد هنا:
 *  - الصورة = شكل مرفوع فعلًا على الصف (`figures` غير فاضية)، مش علامة.
 *  - الهدف ٢٥٪ صور من العدد المطلوب، بقدر توفر الصور في الجزئية
 *    المختارة (مادة/فصول). لو الصور أقل، النقص بيتقال برقمه الفعلي
 *    في تقرير الخلط — مفيش تأليف ومفيش نسبة متقالة مش موجودة.
 *  - المستوى اللي الطالب/المدرس يختاره مش فلتر صلب يقفل الكويز لو
 *    البنك ناقص تقييم، ولا اسم على الفاضي: توزيع متدرج موثق تحت،
 *    والأسئلة بتترتب في المحاولة من الأسهل للأصعب (تدرج)، والخلط
 *    العشوائي جوه كل مستوى. اللي مالوش تقييم صعوبة بيتحسب «غير
 *    مقيّم» في التقرير ويدخل آخر الاحتياطي، مش بيتلبس مستوى مش بتاعه.
 *  - تقييم الصعوبة نفسه له معايير مكتوبة (BAND_CRITERIA) بتتطبق وقت
 *    توليد/إدخال السؤال وتتختم في عمود `difficulty` (هجرة 074).
 *    الصفوف القديمة اللي `level` بتاعها حرفيًا easy/medium/hard
 *    بتتقرا على إنها مقيّمة؛ غير كده غير مقيّمة بصدق.
 */

import { shuffle } from "@/lib/shuffle";

export type DifficultyBand = "easy" | "medium" | "hard" | "expert";

export const DIFFICULTY_BANDS: readonly DifficultyBand[] = [
  "easy",
  "medium",
  "hard",
  "expert",
] as const;

export const BAND_LABELS: Record<DifficultyBand, string> = {
  easy: "سهل",
  medium: "متوسط",
  hard: "صعب",
  expert: "متفوق",
};

/**
 * معايير تقييم الصعوبة — دي اللي بتتقال لأي مسار بيولّد أو يدخل سؤال،
 * ودي اللي التوزيع تحت مبني عليها. «صعب» مش سؤال طويل، و«متفوق» مش
 * سؤال غامض: الفرق في عدد الخطوات وطبيعة الفكرة وتمييز البدائل.
 */
export const BAND_CRITERIA: Record<DifficultyBand, string> = {
  easy: "تذكّر أو فهم مباشر: خطوة واحدة، تعريف أو قانون أو ملاحظة من الشكل، وبدائل بعيدة عن بعضها.",
  medium: "تطبيق بمستوى المنهج: خطوتان مترابطتان أو تعويض بقيم جديدة، وبدائل فيها غلطة شائعة واحدة.",
  hard: "تحليل وربط: فكرة غير مباشرة أو دمج مفهومين، وبدائل متقاربة بتفرّق بين الفهم والحفظ.",
  expert: "أفكار صعبة مركّبة بمستويات عليا: أكثر من فكرة في سؤال واحد أو حالة حدّية/استثناء، وبدائل كلها معقولة ظاهريًا والتمييز بينها دقيق.",
};

/**
 * توزيع كل مستوى مختار على نطاقات الصعوبة. التدرج مقصود: اللي يختار
 * «متوسط» بيبدأ بأسئلة سهلة تسخّنه ويخلص بصعبة، واللي يختار «متفوق»
 * بيبدأ بصعب ويعلى لمتفوق — مش كل الأسئلة من نفس النطاق ولا قفزة من
 * الصفر لأصعب حاجة. النسب دي هي العقد؛ التقرير بيقول اللي اتحقق فعلًا.
 */
export const LEVEL_DISTRIBUTION: Record<DifficultyBand, Partial<Record<DifficultyBand, number>>> = {
  easy: { easy: 0.7, medium: 0.3 },
  medium: { easy: 0.25, medium: 0.5, hard: 0.25 },
  hard: { medium: 0.2, hard: 0.55, expert: 0.25 },
  expert: { hard: 0.3, expert: 0.7 },
};

/** نسبة الصور المستهدفة: 25 من كل 100. */
export const IMAGE_RATIO = 0.25;

const BAND_ALIASES: Record<string, DifficultyBand> = {
  easy: "easy",
  medium: "medium",
  hard: "hard",
  expert: "expert",
  "سهل": "easy",
  "متوسط": "medium",
  "صعب": "hard",
  "متفوق": "expert",
};

/**
 * نطاق صعوبة الصف من عمود `difficulty` (الأصل) أو `level` القديم لو
 * قيمته حرفيًا اسم مستوى. «الثالث الثانوي» وأي نص تاني = غير مقيّم.
 */
export function normalizeBand(
  difficulty: unknown,
  level?: unknown
): DifficultyBand | null {
  for (const raw of [difficulty, level]) {
    if (typeof raw !== "string") continue;
    const band = BAND_ALIASES[raw.trim().toLowerCase()];
    if (band) return band;
  }
  return null;
}

export function isDifficultyBand(value: unknown): value is DifficultyBand {
  return typeof value === "string" && (DIFFICULTY_BANDS as readonly string[]).includes(value);
}

/** هدف الصور لعدد مطلوب: أقرب عدد صحيح لـ25٪، وسؤال صورة واحد على الأقل من 3. */
export function imageTargetCount(count: number, ratio: number = IMAGE_RATIO): number {
  if (count <= 0 || ratio <= 0) return 0;
  return Math.min(count, Math.max(1, Math.round(count * ratio)));
}

/**
 * حصص النطاقات لعدد مطلوب بطريقة أكبر باقٍ، فالمجموع دايمًا = العدد
 * بالظبط ومفيش سؤال بيضيع في التقريب.
 */
export function bandQuotas(
  level: DifficultyBand,
  count: number
): Record<DifficultyBand, number> {
  const shares = LEVEL_DISTRIBUTION[level];
  const quotas = { easy: 0, medium: 0, hard: 0, expert: 0 } as Record<DifficultyBand, number>;
  if (count <= 0) return quotas;
  const remainders: { band: DifficultyBand; rest: number }[] = [];
  let assigned = 0;
  for (const band of DIFFICULTY_BANDS) {
    const exact = (shares[band] ?? 0) * count;
    quotas[band] = Math.floor(exact);
    assigned += quotas[band];
    remainders.push({ band, rest: exact - quotas[band] });
  }
  remainders.sort((a, b) => b.rest - a.rest);
  for (let i = 0; assigned < count && i < remainders.length; i++) {
    quotas[remainders[i]!.band] += 1;
    assigned += 1;
  }
  return quotas;
}

export interface MixCandidate {
  band: DifficultyBand | null;
  hasImage: boolean;
}

export interface MixReport {
  /** المستوى المختار، أو null لو الاختيار «الكل». */
  level: DifficultyBand | null;
  levelLabel: string;
  requested: number;
  picked: number;
  imageTarget: number;
  imageActual: number;
  /** نسبة الصور الفعلية من اللي اتختار فعلًا، برقم صحيح. */
  imagePercent: number;
  /** الصور أقل من الهدف لأن الجزئية مفيهاش صور كفاية. */
  imageShortfall: boolean;
  bandCounts: Record<DifficultyBand, number>;
  /** أسئلة من غير تقييم صعوبة دخلت الاختيار. */
  unratedCount: number;
  /** جملة عربية جاهزة للعرض بتقول اللي حصل فعلًا. */
  note: string;
}

function bandIndex(band: DifficultyBand | null): number {
  return band === null ? DIFFICULTY_BANDS.length : DIFFICULTY_BANDS.indexOf(band);
}

/** تقرير خلط لمجموعة مختارة فعلًا — بيتحسب من الصفوف نفسها مش من النية. */
export function mixReportFor(
  picked: readonly MixCandidate[],
  opts: { level: DifficultyBand | null; requested: number; imageRatio?: number }
): MixReport {
  const bandCounts = { easy: 0, medium: 0, hard: 0, expert: 0 } as Record<DifficultyBand, number>;
  let unratedCount = 0;
  let imageActual = 0;
  for (const row of picked) {
    if (row.band) bandCounts[row.band] += 1;
    else unratedCount += 1;
    if (row.hasImage) imageActual += 1;
  }
  const imageTarget = imageTargetCount(opts.requested, opts.imageRatio ?? IMAGE_RATIO);
  const imagePercent = picked.length > 0 ? Math.round((imageActual / picked.length) * 100) : 0;
  const imageShortfall = imageActual < imageTarget;
  const levelLabel = opts.level ? BAND_LABELS[opts.level] : "الكل";
  const bandText = DIFFICULTY_BANDS.filter((band) => bandCounts[band] > 0)
    .map((band) => `${bandCounts[band]} ${BAND_LABELS[band]}`)
    .join("، ");
  const parts = [
    `المستوى: ${levelLabel}`,
    `أسئلة بصور: ${imageActual} من ${picked.length} (${imagePercent}٪${imageShortfall ? ` — الهدف ${imageTarget} والجزئية دي مفيهاش صور جاهزة أكتر من كده` : ""})`,
  ];
  if (bandText) parts.push(`التوزيع الفعلي: ${bandText}`);
  if (unratedCount > 0) {
    parts.push(`${unratedCount} سؤال لسه من غير تقييم صعوبة ودخل كاحتياطي`);
  }
  return {
    level: opts.level,
    levelLabel,
    requested: opts.requested,
    picked: picked.length,
    imageTarget,
    imageActual,
    imagePercent,
    imageShortfall,
    bandCounts,
    unratedCount,
    note: parts.join(" · "),
  };
}

/**
 * ترتيب متدرج: من الأسهل للأصعب، خلط عشوائي جوه كل نطاق، والصور
 * متوزعة على المحاولة مش متكومة في أولها أو آخرها. غير المقيّم آخر
 * حاجة لأنه مجهول الصعوبة، والتقرير بيقول عدده.
 */
export function graduatedOrder<T extends MixCandidate>(
  rows: readonly T[],
  random: () => number = Math.random
): T[] {
  const byBand = new Map<number, T[]>();
  for (const row of rows) {
    const key = bandIndex(row.band);
    const list = byBand.get(key) ?? [];
    list.push(row);
    byBand.set(key, list);
  }
  const out: T[] = [];
  for (const key of [...byBand.keys()].sort((a, b) => a - b)) {
    const group = byBand.get(key)!;
    const images = shuffle(group.filter((row) => row.hasImage), random);
    const texts = shuffle(group.filter((row) => !row.hasImage), random);
    // توزيع الصور بانتظام: صورة كل (نص/صور) تقريبًا بدل كومة واحدة.
    const merged: T[] = [];
    let ii = 0;
    let ti = 0;
    while (ii < images.length || ti < texts.length) {
      const imageShare = images.length === 0 ? 0 : images.length / group.length;
      const shouldImage =
        ii < images.length &&
        (ti >= texts.length || (merged.length + 1) * imageShare > ii + 0.5);
      if (shouldImage) merged.push(images[ii++]!);
      else merged.push(texts[ti++]!);
    }
    out.push(...merged);
  }
  return out;
}

export interface MixSelection<T> {
  picked: T[];
  report: MixReport;
  /** هل اتحققت حصص النطاق والصور كاملة من مقيّم/صور فعليين؟ */
  quotasMet: boolean;
}

/**
 * اختيار الخلط نفسه: دالة نقية على مرشحين مصنّفين (نطاق + صورة).
 *
 * الحصص: نطاقات المستوى المختار، وجواها ٢٥٪ صور. النقص بيتملى بترتيب
 * صادق: نفس النطاق من النوع التاني، بعدين النطاق الأقرب (والأعلى
 * الأول لما المستوى صعب/متفوق — «اعلَ بالمستوى»)، وبعدين غير
 * المقيّم آخر احتياطي. لو الصور ناقصة، الملء بيفضّل صفوف الصور من
 * أي نطاق قبل نص زيادة، عشان النسبة تقرب من الهدف بقدر الموجود.
 * الاختيار عشوائي فعليًا: كل مرشح في خليته له نفس الفرصة، والترتيب
 * النهائي متدرج الصعوبة.
 */
export function selectMix<T extends MixCandidate>(
  rows: readonly T[],
  opts: {
    count: number;
    level: DifficultyBand | null;
    imageRatio?: number;
    random?: () => number;
  }
): MixSelection<T> {
  const random = opts.random ?? Math.random;
  const count = Math.max(0, Math.min(opts.count, rows.length));
  const ratio = opts.imageRatio ?? IMAGE_RATIO;
  const imageTarget = imageTargetCount(opts.count, ratio);

  // خلايا (نطاق × صورة) مخلوطة: العشوائية جوه الخلية، والحصص بين الخلايا.
  const cells = new Map<string, T[]>();
  for (const row of rows) {
    const key = `${row.band ?? "unrated"}|${row.hasImage ? "img" : "txt"}`;
    const list = cells.get(key) ?? [];
    list.push(row);
    cells.set(key, list);
  }
  for (const [key, list] of cells) cells.set(key, shuffle(list, random));
  const take = (band: DifficultyBand | null, image: boolean, n: number): T[] => {
    const list = cells.get(`${band ?? "unrated"}|${image ? "img" : "txt"}`) ?? [];
    return list.splice(0, Math.max(0, n));
  };
  const available = (band: DifficultyBand | null, image: boolean): number =>
    (cells.get(`${band ?? "unrated"}|${image ? "img" : "txt"}`) ?? []).length;

  const picked: T[] = [];
  let leftoverImages: T[] = [];
  if (opts.level) {
    const quotas = bandQuotas(opts.level, opts.count);
    // هدف الصور بيتوزع على النطاقات بنفس نسبتها، فكل مرحلة من التدرج
    // فيها صورها، مش الصور كلها في السهل بس.
    const imageQuotas = { easy: 0, medium: 0, hard: 0, expert: 0 } as Record<DifficultyBand, number>;
    let imageAssigned = 0;
    const rests: { band: DifficultyBand; rest: number }[] = [];
    for (const band of DIFFICULTY_BANDS) {
      const exact = quotas[band] * ratio;
      imageQuotas[band] = Math.min(quotas[band], Math.floor(exact));
      imageAssigned += imageQuotas[band];
      rests.push({ band, rest: exact - Math.floor(exact) });
    }
    rests.sort((a, b) => b.rest - a.rest);
    for (const { band } of rests) {
      if (imageAssigned >= imageTarget) break;
      if (imageQuotas[band] < quotas[band]) {
        imageQuotas[band] += 1;
        imageAssigned += 1;
      }
    }
    for (const band of DIFFICULTY_BANDS) {
      if (quotas[band] === 0) continue;
      picked.push(...take(band, true, imageQuotas[band]));
      picked.push(...take(band, false, quotas[band] - imageQuotas[band]));
    }
  } else {
    // «الكل»: مفيش حصص نطاق، بس نسبة الصور لسه عقد. بنسحب الصور
    // المطلوبة من كل النطاقات مخلوطة، والنص بيكمّل.
    const allImages = shuffle(
      DIFFICULTY_BANDS.flatMap((band) => take(band, true, available(band, true))).concat(
        take(null, true, available(null, true))
      ),
      random
    );
    picked.push(...allImages.slice(0, imageTarget));
    // اللي اتسحب زيادة بيرجع لبركة الملء تحت.
    leftoverImages = allImages.slice(imageTarget);
  }

  // الملء: أي نقص في العدد أو الصور بيتملى من الباقي بترتيب قرب
  // النطاق من المستوى المختار، والصورة قبل النص لو هدف الصور لسه ناقص.
  if (picked.length < count) {
    const levelIdx = opts.level ? bandIndex(opts.level) : null;
    const upwardFirst = opts.level === "hard" || opts.level === "expert";
    const rest: T[] = [];
    for (const list of cells.values()) rest.push(...list);
    rest.push(...leftoverImages);
    const imagesPicked = picked.filter((row) => row.hasImage).length;
    const imageDeficit = imageTarget - imagesPicked;
    const distanceOf = (row: T): number =>
      levelIdx === null || row.band === null
        ? row.band === null
          ? 99
          : 0
        : Math.abs(bandIndex(row.band) - levelIdx) * 2 +
          (upwardFirst
            ? bandIndex(row.band) < levelIdx
              ? 1
              : 0
            : bandIndex(row.band) > levelIdx
              ? 1
              : 0);
    const shuffledRest = shuffle(rest, random);
    // مرحلة أولى: سد عجز الصور بس، بعدد العجز بالظبط — تفضيل الصورة
    // بلا سقف كان بيحوّل بركة غير مقيّمة لكويز كله صور.
    const chosen = new Set<T>();
    if (imageDeficit > 0) {
      const imageFill = shuffledRest
        .filter((row) => row.hasImage)
        .sort((a, b) => distanceOf(a) - distanceOf(b))
        .slice(0, Math.min(imageDeficit, count - picked.length));
      for (const row of imageFill) chosen.add(row);
      picked.push(...imageFill);
    }
    // مرحلة تانية: بقية العدد بقرب النطاق، والنص قبل الصورة لما هدف
    // الصور اتحقق — النسبة عقد في الاتجاهين، مش حد أدنى بس.
    if (picked.length < count) {
      const scored = shuffledRest
        .filter((row) => !chosen.has(row))
        .map((row, i) => ({
          row,
          score: distanceOf(row) + (row.hasImage ? 50 : 0),
          i,
        }));
      scored.sort((a, b) => a.score - b.score || a.i - b.i);
      picked.push(...scored.slice(0, count - picked.length).map((item) => item.row));
    }
  }

  const finalPicked = graduatedOrder(picked.slice(0, count), random);
  const report = mixReportFor(finalPicked, {
    level: opts.level,
    requested: opts.count,
    imageRatio: ratio,
  });
  const quotasMet =
    finalPicked.length >= opts.count &&
    !report.imageShortfall &&
    report.unratedCount === 0 &&
    (!opts.level ||
      DIFFICULTY_BANDS.every(
        (band) => report.bandCounts[band] >= bandQuotas(opts.level!, opts.count)[band]
      ));
  return { picked: finalPicked, report, quotasMet };
}
