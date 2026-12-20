/**
 * حالات حقيقية من البنك لبوابة الشكل.
 * التشغيل: npx tsx scripts/bench/figure-gate-cases.ts
 */
import { gateFigureReference, hasFigureReference } from "../../src/lib/exam-figure-gate";

interface Case {
  name: string;
  text: string;
  expectSafe: boolean;
  why: string;
}

const cases: Case[] = [
  {
    name: "فيزياء بالفرنساوي بتشاور على شكل — p21/q36 (البنك، ministry_2023)",
    text:
      "Un fil (X) ou passe un courant electrique d'intensite (I) est place dans differents champs magnetiques comme dans la figure. Lequel des choix suivants represente l'ordre correct de la quantite de la force qui influence le fil selon chaque figure.",
    expectSafe: false,
    why: "السؤال كله معتمد على الشكل، والصف مش معاه شكل. عدّى من البوابة قبل كده لأن البوابة كانت عربي بس.",
  },
  {
    name: "فيزياء بالفرنساوي من غير إشارة لشكل",
    text:
      "Un fil conducteur de longueur 20 cm parcouru par un courant de 2 A est place perpendiculairement a un champ magnetique de 0,5 T. Calculez l'intensite de la force magnetique.",
    expectSafe: true,
    why: "سؤال كامل بالكلام، مفيش إشارة لشكل.",
  },
  {
    name: "كيمياء بالفرنساوي بتشاور على الجدول",
    text:
      "D'apres la figure ci-dessous, classez les trois elements par ordre croissant d'electronegativite.",
    expectSafe: false,
    why: "«D'apres la figure ci-dessous» إشارة صريحة.",
  },
  {
    name: "إنجليزي بيشاور على الشكل",
    text: "The diagram below shows a wave travelling along a string. What is the wavelength?",
    expectSafe: false,
    why: "«The diagram below» إشارة صريحة.",
  },
  {
    name: "عربي: إشارة في الآخر تتشال والسؤال يفضل واقف",
    text: "اكتب معادلة تحلل كربونات الكالسيوم بالحرارة كما بالشكل.",
    expectSafe: true,
    why: "الحالة اللي البوابة اتبنت عليها؛ لازم تفضل شغالة بعد إضافة اللغات.",
  },
  {
    name: "عربي: الشكل هو السؤال",
    text: "الشكل المقابل يبين ثلاث مكثفات موصلة معًا.",
    expectSafe: false,
    why: "لو شيلنا «الشكل المقابل» يفضل فعل من غير فاعل.",
  },
];

let pass = 0;
for (const c of cases) {
  const r = gateFigureReference(c.text);
  const ok = r.safe === c.expectSafe;
  if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${c.name}: safe=${r.safe} ref=${r.hasReference}`);
  if (!ok) console.log(`    ${c.why}`);
}
console.log(`\n${pass}/${cases.length} حالة صح | hasFigureReference على السؤال الفرنساوي: ${hasFigureReference(cases[0].text)}`);
if (pass !== cases.length) process.exit(1);
