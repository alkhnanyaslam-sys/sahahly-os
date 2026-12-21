/**
 * الاتجاه بالكلام: «20 مترًا غربًا» مقابل -20 في الخطوات.
 *
 * القاعدة اللي اتّفقت عليها: المقدار يكفي **بشرط** إن كلمة الاتجاه في الإجابة
 * تتطابق مع إشارة اللي الخطوات وصلتله. مش «اتجاهل الإشارة»: الكلمة بتتحوّل
 * لإشارة (شمال/يمين/فوق/شرق موجب، جنوب/غرب/يسار/تحت سالب)، ولو مش مطابقة
 * يبقى تناقض. ورقم مالوش كلمة اتجاه قريبة: الإشارة إلزامية زي ما كانت.
 *
 * Usage: npx tsx scripts/bench/direction-cases.ts
 */
import { checkQuestion } from "@/lib/exam-check";

type Case = { name: string; text: string; answer: string; steps: string; expect: "ok" | "not-ok" };

const cases: Case[] = [
  {
    name: "displacement 20 west against -20",
    text: "تحرك جسم 50 مترًا غربًا ثم 30 مترًا شرقًا. أوجد المسافة والإزاحة.",
    answer: "المسافة 80 مترًا والإزاحة 20 مترًا في اتجاه الغرب.",
    steps: "المسافة المقطوعة = 50 + 30\n= 80 مترًا\nالإزاحة المقطوعة = -50 - (-30)\n= -20 مترًا",
    expect: "ok",
  },
  {
    name: "same numbers, direction word says east - must not pass",
    text: "تحرك جسم 50 مترًا غربًا ثم 30 مترًا شرقًا. أوجد المسافة والإزاحة.",
    answer: "المسافة 80 مترًا والإزاحة 20 مترًا في اتجاه الشرق.",
    steps: "المسافة المقطوعة = 50 + 30\n= 80 مترًا\nالإزاحة المقطوعة = -50 - (-30)\n= -20 مترًا",
    expect: "not-ok",
  },
  {
    name: "no direction word, signs differ - must not pass",
    text: "جسم يتحرك بعجلة منتظمة. أوجد الإزاحة.",
    answer: "20",
    steps: "الإزاحة = -50 - (-30) = -20",
    expect: "not-ok",
  },
  {
    name: "no direction word, signs agree",
    text: "جسم يتحرك بعجلة منتظمة. أوجد الإزاحة.",
    answer: "20",
    steps: "الإزاحة = 50 - 30 = 20",
    expect: "ok",
  },
  {
    name: "wrong magnitude with a direction word - must not pass",
    text: "تحرك جسم 50 مترًا غربًا ثم 30 مترًا شرقًا.",
    answer: "الإزاحة 25 مترًا في اتجاه الغرب.",
    steps: "الإزاحة المقطوعة = -50 - (-30)\n= -20 مترًا",
    expect: "not-ok",
  },
  {
    name: "south is negative: 45 south against -45",
    text: "تحرك جسم 70 مترًا شمالًا ثم 25 مترًا جنوبًا.",
    answer: "الإزاحة 45 مترًا جنوبًا.",
    steps: "الإزاحة = 25 - 70 = -45 مترًا",
    expect: "ok",
  },
  {
    name: "north is positive: 45 north against -45 must not pass",
    text: "تحرك جسم 70 مترًا شمالًا ثم 25 مترًا جنوبًا.",
    answer: "الإزاحة 45 مترًا شمالًا.",
    steps: "الإزاحة = 25 - 70 = -45 مترًا",
    expect: "not-ok",
  },
];

let failures = 0;
for (const item of cases) {
  const result = checkQuestion({ number: 1, marks: 2, text: item.text, answer: item.answer, solution_steps: item.steps });
  const got = result.status === "ok" ? "ok" : "not-ok";
  const pass = got === item.expect;
  if (!pass) failures += 1;
  console.log(`${pass ? "PASS" : "FAIL"}  ${item.name.padEnd(52)} ${result.status}${result.note ? " | " + result.note.slice(0, 70) : ""}`);
}
console.log(failures === 0 ? "ALL PASS" : `${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
