import Link from "next/link";
import { toArabicDigits } from "@/lib/utils";
import { addDaysKey, dayLabelAr, saturdayIndex } from "./dates";
import "./visual.css";

const WEEKS = 12;

/**
 * خريطة حرارة نشاط المذاكرة: كل مربع يوم، ولونه بعدد الكويزات المنتهية
 * فعليًا في اليوم ده (quiz_sessions بحالة submitted) آخر 12 أسبوعًا.
 * لا نشاط = مربعات فاضية ورسالة بداية مشجعة، من غير أي رقم وهمي.
 */
export default function ActivityHeatmap({
  counts,
  todayKey,
}: {
  /** مفتاح يوم القاهرة ← عدد الكويزات المنتهية فيه. */
  counts: Record<string, number>;
  todayKey: string;
}) {
  const currentSaturday = addDaysKey(todayKey, -saturdayIndex(todayKey));
  const start = addDaysKey(currentSaturday, -(WEEKS - 1) * 7);

  const columns: { key: string; count: number; future: boolean }[][] = [];
  let total = 0;
  let activeDays = 0;
  for (let w = 0; w < WEEKS; w += 1) {
    const column = [];
    for (let d = 0; d < 7; d += 1) {
      const key = addDaysKey(start, w * 7 + d);
      const count = counts[key] ?? 0;
      if (key <= todayKey) {
        total += count;
        if (count > 0) activeDays += 1;
      }
      column.push({ key, count, future: key > todayKey });
    }
    columns.push(column);
  }

  // سلسلة الأيام المتتالية: من النهاردة، أو من امبارح لو النهاردة لسه فاضي.
  let streak = 0;
  let cursor = (counts[todayKey] ?? 0) > 0 ? todayKey : addDaysKey(todayKey, -1);
  while ((counts[cursor] ?? 0) > 0) {
    streak += 1;
    cursor = addDaysKey(cursor, -1);
  }

  const level = (count: number) => (count === 0 ? "" : count === 1 ? " l1" : count === 2 ? " l2" : count === 3 ? " l3" : " l4");

  return (
    <section className="card mt" aria-label="نشاط مذاكرتك آخر ١٢ أسبوع">
      <div className="card-head">
        <div>
          <h3>نشاط مذاكرتك</h3>
          <p className="card-sub">كل مربع يوم، وكل ما اللون يغمق كويزاتك المنتهية في اليوم ده أكتر — آخر ١٢ أسبوع.</p>
        </div>
      </div>

      <div
        className="nz-v2-heat"
        role="img"
        aria-label={
          total > 0
            ? `أنهيت ${total} كويز في ${activeDays} يوم نشاط خلال آخر ١٢ أسبوع`
            : "لسه مفيش كويزات منتهية في آخر ١٢ أسبوع"
        }
      >
        {columns.map((column, w) => (
          <div className="nz-v2-heat-col" key={w} aria-hidden="true">
            {column.map((cell) => (
              <span
                key={cell.key}
                className={`nz-v2-heat-cell${level(cell.count)}${cell.future ? " future" : ""}${cell.key === todayKey ? " today" : ""}`}
                title={
                  cell.future
                    ? dayLabelAr(cell.key)
                    : `${dayLabelAr(cell.key)}: ${cell.count === 0 ? "مفيش كويزات" : `${toArabicDigits(cell.count)} كويز منتهي`}`
                }
              />
            ))}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: ".5rem", marginTop: ".6rem" }}>
        <span className="small muted">من ١٢ أسبوع ← للنهاردة (المربع المؤطر)</span>
        <span className="nz-v2-heat-legend" aria-hidden="true">
          أقل
          <i style={{ background: "var(--d-line2,#edf1f8)" }} />
          <i style={{ background: "rgba(11,179,154,.28)" }} />
          <i style={{ background: "rgba(11,179,154,.5)" }} />
          <i style={{ background: "rgba(11,179,154,.75)" }} />
          <i style={{ background: "#0bb39a" }} />
          أكتر
        </span>
      </div>

      {total > 0 ? (
        <div className="nz-v2-heat-stats">
          <div className="st"><b className="num">{toArabicDigits(total)}</b><span>كويز منتهي</span></div>
          <div className="st"><b className="num">{toArabicDigits(activeDays)}</b><span>يوم نشاط</span></div>
          <div className="st"><b className="num">{toArabicDigits(streak)}</b><span>{streak === 1 ? "يوم متتالي" : "أيام متتالية"}</span></div>
        </div>
      ) : (
        <p className="card-sub" style={{ marginTop: ".8rem" }}>
          لسه الخريطة فاضية — وده طبيعي في البداية. أول كويز تنهيه هيولّع أول مربع،
          وكل يوم مذاكرة هيبان هنا.{" "}
          <Link href="/student/quiz/new" className="link" style={{ fontWeight: 700 }}>
            ابدأ أول كويز
          </Link>
        </p>
      )}
    </section>
  );
}
