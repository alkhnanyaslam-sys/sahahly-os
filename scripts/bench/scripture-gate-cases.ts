/**
 * حالات حقيقية لبوابة النص الشرعي، بالاتجاهين: الاقتباس الصحيح لازم يعدّي،
 * والاقتباس المحرّف لازم يتوقف. الحالة اللي خلت الملف ده يتكتب:
 * «إنا أرسلنا [موسى] إلى قومه» والإجابة المطبوعة «موسى»، والنص «نُوحًا».
 *
 * التشغيل: npx tsx scripts/bench/scripture-gate-cases.ts /path/to/quran-uthmani.txt
 */
import fs from "node:fs";
import { checkScripture, normalizeArabic } from "@/lib/exam-scripture-guard";

const corpusPath = process.argv[2] ?? "/tmp/quran-uthmani.txt";
const corpus = fs.existsSync(corpusPath) ? fs.readFileSync(corpusPath, "utf8") : null;
if (!corpus) {
  console.log("مفيش نص قرآني معتمد — البوابة لازم توقف كل اقتباس، وده اللي بنختبره.");
}

const CASES = [
  {
    name: "الاقتباس الصحيح (نوح)",
    q: "أكمل: «إنا أرسلنا ..... إلى قومه أن أنذر قومك»",
    a: "نوحًا",
    expect: "pass",
    why: "النص «إِنَّا أَرْسَلْنَا نُوحًا إِلَىٰ قَوْمِهِ»، فالإجابة صح",
  },
  {
    name: "الاقتباس المحرّف (موسى بدل نوح)",
    q: "رتب الكلمات الآتية في مكانها المناسب: (خالقكم – أليم – يا قوم – موسى) — «إنا أرسلنا ..... إلى قومه أن أنذر قومك»",
    a: "موسى",
    expect: "hold",
    why: "ده السؤال اللي عدّى «متحقق» في ورقة تربية دينية، والنص نوح مش موسى",
  },
  {
    name: "اقتباس بين قوسي ﴿ ﴾ صحيح",
    q: "قال تعالى: ﴿إنا أرسلنا نوحا إلى قومه﴾ — ما اسم النبي في الآية؟",
    a: "نوح",
    expect: "pass",
    why: "الآية مطابقة حرفيًا",
  },
  {
    name: "اقتباس بين قوسي ﴿ ﴾ محرّف",
    q: "قال تعالى: ﴿إنا أرسلنا موسى إلى قومه﴾ — ما اسم النبي في الآية؟",
    a: "موسى",
    expect: "hold",
    why: "نفس الغلط لو اتكتب كآية كاملة",
  },
  {
    name: "حديث شريف",
    q: "قال رسول الله ﷺ: «إنما الأعمال بالنيات» — أكمل معنى الحديث.",
    a: "النية تحدد قيمة العمل",
    expect: "hold",
    why: "مفيش مدونة حديث معتمدة، فالحديث بيتوقف دايمًا",
  },
  {
    name: "آية مطبوعة على ورقة وزارية حقيقية (نوح ٤٠-٤١)",
    q: "قال تعالى: ﴿حتى إذا جاء أمرنا وفار التنور قلنا احمل فيها من كل زوجين اثنين وأهلك إلا من سبق عليه القول ومن آمن وما آمن معه إلا قليل وقال اركبوا فيها بسم الله مجراها ومرساها إن ربي لغفور رحيم﴾ — ما معنى فار التنور؟",
    a: "فار الماء من التنور علامة على بدء الطوفان",
    expect: "pass",
    why: "الآية مطبوعة على ورقة اللغة العربية إعدادي ٢٠١٧ اللي جبتها النهاردة، والنص مطابق",
  },
  {
    name: "سؤال ديني من غير اقتباس",
    q: "ضع علامة (صح) أو (خطأ): الابتلاء دليل على محبة الله لعبده.",
    a: "صح",
    expect: "pass",
    why: "مفيش نص مقتبس، فالبوابة مالهاش شغل هنا",
  },
];

let failures = 0;
for (const c of CASES) {
  const verdict = checkScripture(c.q, c.a, corpus);
  const got = verdict.publishable ? "pass" : "hold";
  const ok = got === c.expect;
  if (!ok) failures += 1;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: ${got}${ok ? "" : ` (متوقع ${c.expect})`}`);
  if (!verdict.publishable) console.log(`    ${verdict.note}`);
  if (!ok) console.log(`    السبب: ${c.why}`);
}
console.log(`\n${CASES.length - failures}/${CASES.length} حالة صح | النص المعتمد: ${corpus ? normalizeArabic(corpus).length.toLocaleString("en") + " حرف بعد التوحيد" : "غير موجود"}`);
process.exit(failures === 0 ? 0 : 1);
