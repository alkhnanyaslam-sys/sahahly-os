/**
 * حالات خلط الأسئلة (قرار إسلام 28 ديسمبر 2026): ٢٥٪ صور بقدر التوفر
 * مع إظهار النسبة الفعلية، ومستوى (سهل/متوسط/صعب/متفوق) يوزّع فعليًا
 * بتدرج موثق، وعشوائية حقيقية جوه كل خلية.
 */
import {
  bandQuotas,
  graduatedOrder,
  imageTargetCount,
  normalizeBand,
  selectMix,
  type DifficultyBand,
  type MixCandidate,
} from "../../src/lib/quiz-mix-core";
import { selectPaper, type BankQuestion } from "../../src/lib/question-bank-paper";

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) {
    failures += 1;
    console.log(`FAIL ${name}`);
  }
}

/** مولّد عشوائي ببذرة ثابتة: نفس الحالات كل تشغيل، بلا صدفة في البنش. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

interface Row extends MixCandidate {
  id: string;
}
function pool(spec: Partial<Record<DifficultyBand | "unrated", { text: number; image: number }>>): Row[] {
  const rows: Row[] = [];
  for (const [band, counts] of Object.entries(spec)) {
    for (let i = 0; i < (counts?.text ?? 0); i++) {
      rows.push({ id: `${band}-txt-${i}`, band: band === "unrated" ? null : (band as DifficultyBand), hasImage: false });
    }
    for (let i = 0; i < (counts?.image ?? 0); i++) {
      rows.push({ id: `${band}-img-${i}`, band: band === "unrated" ? null : (band as DifficultyBand), hasImage: true });
    }
  }
  return rows;
}

// تطبيع النطاق: عمود الصعوبة أولًا، وlevel القديم لو حرفيًا اسم مستوى،
// و«الثالث الثانوي» مش صعوبة مهما اتكرر.
check("normalize difficulty column", normalizeBand("expert", "الثالث الثانوي") === "expert");
check("normalize legacy level", normalizeBand(null, "hard") === "hard");
check("normalize arabic level", normalizeBand(null, "صعب") === "hard");
check("grade text is unrated", normalizeBand(null, "الثالث الثانوي") === null);
check("empty is unrated", normalizeBand(null, null) === null && normalizeBand("", undefined) === null);

// هدف الصور: 25 من 100، و5 من 20، وواحد على الأقل في كويز صغير.
check("image target 100", imageTargetCount(100) === 25);
check("image target 20", imageTargetCount(20) === 5);
check("image target 10", imageTargetCount(10) === 3);
check("image target 3", imageTargetCount(3) === 1);
check("image target off", imageTargetCount(20, 0) === 0);

// حصص النطاقات مجموعها العدد بالظبط لكل مستوى وعدد.
for (const level of ["easy", "medium", "hard", "expert"] as DifficultyBand[]) {
  for (const count of [3, 5, 10, 15, 20, 60, 100]) {
    const quotas = bandQuotas(level, count);
    const sum = Object.values(quotas).reduce((a, b) => a + b, 0);
    check(`quotas sum ${level}/${count}`, sum === count);
  }
}
check("medium distribution 20", JSON.stringify(bandQuotas("medium", 20)) === JSON.stringify({ easy: 5, medium: 10, hard: 5, expert: 0 }));
check("expert distribution 20", JSON.stringify(bandQuotas("expert", 20)) === JSON.stringify({ easy: 0, medium: 0, hard: 6, expert: 14 }));

const rich = pool({
  easy: { text: 200, image: 100 },
  medium: { text: 200, image: 100 },
  hard: { text: 200, image: 100 },
  expert: { text: 200, image: 100 },
});

// بركة غنية: كل مستوى بيحقق حصصه و٢٥٪ صور بالظبط، بلا غير مقيّم.
for (const level of ["easy", "medium", "hard", "expert"] as DifficultyBand[]) {
  const { picked, report, quotasMet } = selectMix(rich, { count: 20, level, random: seeded(42) });
  check(`${level} picks 20`, picked.length === 20);
  check(`${level} images 5/20`, report.imageActual === 5 && report.imagePercent === 25 && !report.imageShortfall);
  check(`${level} quotas met`, quotasMet);
  check(`${level} band counts`, JSON.stringify(report.bandCounts) === JSON.stringify(bandQuotas(level, 20)));
  check(`${level} no unrated`, report.unratedCount === 0);
  // التدرج: النطاقات مرتبة تصاعديًا في المحاولة.
  const order = picked.map((row) => ["easy", "medium", "hard", "expert"].indexOf(row.band!));
  check(`${level} graduated order`, order.every((v, i) => i === 0 || v >= order[i - 1]!));
  check(`${level} unique picks`, new Set(picked.map((row) => row.id)).size === 20);
}

// 100 سؤال = 25 صورة بالحرف لما الصور متوفرة.
{
  const { report } = selectMix(rich, { count: 100, level: "medium", random: seeded(7) });
  check("100 questions 25 images", report.imageActual === 25 && report.imagePercent === 25);
}

// صور قليلة في الجزئية: بياخد كل الموجود ويقول النسبة الفعلية، مش بيألف.
{
  const scarce = pool({ easy: { text: 100, image: 1 }, medium: { text: 100, image: 1 }, hard: { text: 100, image: 0 } });
  const { picked, report, quotasMet } = selectMix(scarce, { count: 20, level: "medium", random: seeded(3) });
  check("scarce images all taken", report.imageActual === 2);
  check("scarce images percent honest", report.imagePercent === 10 && report.imageShortfall && !quotasMet);
  check("scarce note says actual", report.note.includes("2 من 20") && report.note.includes("الهدف 5"));
  check("scarce still fills count", picked.length === 20);
}

// مفيش صور خالص: صفر بيتقال صفر.
{
  const textOnly = pool({ medium: { text: 50, image: 0 } });
  const { report } = selectMix(textOnly, { count: 10, level: "medium", random: seeded(5) });
  check("no images zero honest", report.imageActual === 0 && report.imagePercent === 0 && report.imageShortfall);
}

// مستوى متفوق وبركة مفيهاش متفوق مقيّم: بيعلَى لأقرب نطاق (صعب) قبل
// النزول، وغير المقيّم آخر احتياطي وبيتعدّ في التقرير.
{
  const noExpert = pool({ medium: { text: 50, image: 20 }, hard: { text: 50, image: 20 }, unrated: { text: 50, image: 20 } });
  const { report } = selectMix(noExpert, { count: 20, level: "expert", random: seeded(9) });
  check("expert fills from hard first", report.bandCounts.hard === 20 && report.unratedCount === 0);
}
{
  const onlyUnrated = pool({ unrated: { text: 80, image: 20 } });
  const { picked, report, quotasMet } = selectMix(onlyUnrated, { count: 20, level: "hard", random: seeded(11) });
  check("unrated pool still serves", picked.length === 20);
  check("unrated counted honestly", report.unratedCount === 20 && !quotasMet);
  check("unrated images still 25%", report.imageActual === 5);
  check("unrated note", report.note.includes("من غير تقييم صعوبة"));
}

// «الكل» للمدرس: مفيش حصص نطاق بس نسبة الصور عقد لسه.
{
  const { picked, report } = selectMix(rich, { count: 20, level: null, random: seeded(13) });
  check("all-level images 25%", report.imageActual === 5 && picked.length === 20);
  check("all-level label", report.levelLabel === "الكل");
}

// إيقاف الصور (مدرس قافل الأشكال): صفر صور حتى لو البركة مليانة.
{
  const { report } = selectMix(rich, { count: 20, level: "medium", imageRatio: 0, random: seeded(15) });
  check("images off means zero", report.imageActual === 0 && report.imageTarget === 0 && !report.imageShortfall);
}

// عشوائية فعلية: بذور مختلفة بتدي اختيارات مختلفة، ونفس البذرة ثابتة.
{
  const a = selectMix(rich, { count: 20, level: "medium", random: seeded(1) }).picked.map((r) => r.id).join(",");
  const b = selectMix(rich, { count: 20, level: "medium", random: seeded(2) }).picked.map((r) => r.id).join(",");
  const a2 = selectMix(rich, { count: 20, level: "medium", random: seeded(1) }).picked.map((r) => r.id).join(",");
  check("random actually varies", a !== b);
  check("seeded deterministic", a === a2);
}

// طلب أكبر من البركة: بياخد الموجود كله وبيقول العدد الفعلي.
{
  const small = pool({ medium: { text: 4, image: 2 } });
  const { picked, report } = selectMix(small, { count: 20, level: "medium", random: seeded(17) });
  check("small pool returns all", picked.length === 6 && report.picked === 6 && report.requested === 20);
}

// ترتيب متدرج لوحده: الصور متوزعة مش متكومة، وغير المقيّم آخر حاجة.
{
  const rows = pool({ easy: { text: 6, image: 2 }, hard: { text: 6, image: 2 }, unrated: { text: 2, image: 0 } });
  const ordered = graduatedOrder(rows, seeded(19));
  check("graduated unrated last", ordered.slice(-2).every((row) => row.band === null));
  const easyImagesAt = ordered.map((row, i) => (row.band === "easy" && row.hasImage ? i : -1)).filter((i) => i >= 0);
  check("images spread not clustered", easyImagesAt.length === 2 && easyImagesAt[1]! - easyImagesAt[0]! >= 2);
}


// ورقة المدرس: نفس الخلط مع قيد الدرجات، وترتيب متدرج، وتقرير فعلي.
{
  const rows: BankQuestion[] = [];
  for (const band of ["easy", "medium", "hard", "expert"] as DifficultyBand[]) {
    for (let i = 0; i < 40; i++) {
      const image = i % 2 === 0;
      rows.push({
        id: `${band}-${i}`,
        subject: "الفيزياء",
        lesson_key: null,
        topic: null,
        stage: null,
        level: "الثالث الثانوي",
        difficulty: band,
        format: "short_answer",
        question: `سؤال ${band} رقم ${i} بنص مختلف تمامًا عن غيره`,
        options: [],
        correct_index: null,
        model_answer: "إجابة",
        explanation: null,
        marks: 1,
        has_figure: image,
        needs_figure: image,
        figures: image ? [{ path: `fig/${band}-${i}.png` }] : [],
        answer_status: "official",
        source: "ministry",
        source_url: null,
        source_page: null,
      });
    }
  }
  const paper = selectPaper(rows, {
    subject: "الفيزياء",
    count: 20,
    totalMarks: 20,
    allowFigures: true,
    difficulty: "expert",
  });
  check("paper picks 20", paper.count === 20 && paper.totalMarks === 20);
  check("paper images 25%", paper.mix.imageActual === 5 && paper.mix.imagePercent === 25);
  check("paper expert distribution", paper.mix.bandCounts.expert === 14 && paper.mix.bandCounts.hard === 6);
  const paperOrder = paper.questions.map((row) => ["easy", "medium", "hard", "expert"].indexOf(row.difficulty!));
  check("paper graduated order", paperOrder.every((v, i) => i === 0 || v >= paperOrder[i - 1]!));

  const noFigures = selectPaper(rows, {
    subject: "الفيزياء",
    count: 20,
    totalMarks: 20,
    allowFigures: false,
    difficulty: "medium",
  });
  check("paper figures off zero images", noFigures.mix.imageActual === 0 && noFigures.count === 20);

  const allLevels = selectPaper(rows, {
    subject: "الفيزياء",
    count: 20,
    totalMarks: 20,
    allowFigures: true,
  });
  check("paper all-levels images 25%", allLevels.mix.imageActual === 5 && allLevels.mix.levelLabel === "الكل");
}

if (failures > 0) {
  console.log(`FAIL quiz-mix-cases: ${failures} failure(s)`);
  process.exit(1);
}
console.log("PASS quiz-mix-cases");
