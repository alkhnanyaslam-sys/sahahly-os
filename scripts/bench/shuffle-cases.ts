import { optionsAreOrderBound, shuffle, shuffleOptions } from "../../src/lib/shuffle";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  if (!ok) failures++;
}

// Fisher-Yates بيحافظ على العناصر وبيغيّر الترتيب فعليًا عبر محاولات.
const base = [1, 2, 3, 4, 5, 6, 7, 8];
const orders = new Set<string>();
for (let i = 0; i < 200; i++) {
  const s = shuffle(base);
  if ([...s].sort((a, b) => a - b).join() !== base.join()) check("shuffle keeps elements", false);
  orders.add(s.join());
}
check("shuffle keeps elements", true);
check("shuffle varies order", orders.size > 100);
check("shuffle does not mutate input", base.join() === "1,2,3,4,5,6,7,8");

// الإجابة الصحيحة بتفضل مربوطة باختيارها بعد الخلط، واللاتكس بيتحرك معاه.
for (let i = 0; i < 200; i++) {
  const r = shuffleOptions({
    options: ["أحمر", "أخضر", "أزرق", "أصفر"],
    optionsLatex: ["r", "g", "b", "y"],
    correctIndex: 2,
    acceptedIndices: [2, 0],
  });
  if (r.options[r.correctIndex!] !== "أزرق") check("correct stays bound", false);
  if (r.optionsLatex![r.correctIndex!] !== "b") check("latex stays bound", false);
  const accepted = r.acceptedIndices!.map((x) => r.options[x]).sort().join();
  if (accepted !== ["أحمر", "أزرق"].sort().join()) check("accepted stays bound", false);
}
check("correct stays bound", true);
check("latex stays bound", true);
check("accepted stays bound", true);

// الترتيب المنطقي ما يتخلطش.
check("all-of-above is order bound", optionsAreOrderBound(["أ", "ب", "كل ما سبق"]));
check("numeric sequence is order bound", optionsAreOrderBound(["١", "٢", "٣", "٤"]));
check("plain options are not order bound", !optionsAreOrderBound(["القاهرة", "الجيزة", "أسوان", "الأقصر"]));
const bound = shuffleOptions({ options: ["أ", "ب", "كل ما سبق"], correctIndex: 2 });
check("order-bound options unchanged", bound.options.join() === "أ,ب,كل ما سبق" && bound.correctIndex === 2);

if (failures > 0) process.exit(1);
console.log("shuffle cases passed");
