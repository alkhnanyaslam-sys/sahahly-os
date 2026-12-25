"use client";

/**
 * فلتر رأس القسم من الديمو (.x-filter في xOwnerHead): بيخفي صفوف
 * [data-txt] اللي مش مطابقة، زي سلوك الديمو بالضبط.
 */
export function OwnerFilter() {
  return (
    <input
      className="nz-x-filter"
      placeholder="بحث وفلترة في القسم…"
      aria-label="بحث وفلترة"
      onInput={(event) => {
        const query = event.currentTarget.value.trim().toLowerCase();
        const main = event.currentTarget.closest("main") ?? document;
        main.querySelectorAll<HTMLElement>("[data-txt]").forEach((row) => {
          row.style.display =
            !query || (row.dataset.txt ?? "").includes(query) ? "" : "none";
        });
      }}
    />
  );
}
