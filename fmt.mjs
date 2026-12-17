import { formatPercentAr } from "./src/lib/utils.ts";
for (const v of [90, 24.6]) {
  const s = formatPercentAr(v);
  console.log(JSON.stringify(v), "->", JSON.stringify(s), Array.from(s).map(c => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4,"0")).join(" "));
}
