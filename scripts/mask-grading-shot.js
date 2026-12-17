/* تقنيع عمود «الطالب» في لقطة مراجعة التصحيح.
   بيستبدل نص الاسم جوه نفس العنصر، فالخط والحجم والمحاذاة زي ما هما.
   الدرجات والحالات وأكواد الطلاب (ST-…) ما بتتلمسش. */
(function () {
  var masked = ["أحمد م.", "سارة ع.", "محمد س.", "مريم ح.", "يوسف ع.", "نور ا.",
                "سلمى ط.", "أحمد ج.", "باسم ع.", "زياد ف.", "مازن ت.", "ملك أ.",
                "سلمى م.", "حبيبة س.", "نور ا.", "كريم ط.", "هبة ر."];
  var rows = [].slice.call(document.querySelectorAll("tr")).filter(function (tr) {
    return /ST-[A-Z0-9]{4,}/.test(tr.textContent || "");
  });
  var done = 0;
  rows.forEach(function (tr, i) {
    var codeEl = [].slice.call(tr.querySelectorAll("*")).filter(function (el) {
      return /^ST-[A-Z0-9]+$/.test((el.textContent || "").trim());
    })[0];
    if (!codeEl) return;
    var cell = codeEl.closest("td") || codeEl.parentElement;
    if (!cell) return;
    var walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, null);
    var best = null, bestLen = 0, node;
    while ((node = walker.nextNode())) {
      var t = (node.nodeValue || "").trim();
      if (t.length > bestLen && /[\u0600-\u06FF]/.test(t) && !/^ST-/.test(t)) {
        best = node; bestLen = t.length;
      }
    }
    if (best) { best.nodeValue = masked[i % masked.length]; done += 1; }
  });
  return { rows: rows.length, masked: done };
})();
