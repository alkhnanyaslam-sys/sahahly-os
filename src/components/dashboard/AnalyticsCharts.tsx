"use client";

import DemoIcon from "@/components/dashboard/DemoIcon";
import { countPhrase, PAPERS, STUDENTS } from "@/lib/arabic-count";

import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState, ProgressBar, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { formatNumber, formatPercentValue } from "@/lib/utils";

export interface AssessmentAveragePoint {
  id: string;
  title: string;
  average_percent: number | null;
  submissions: number;
}

export interface WeakQuestion {
  question_number: number;
  topic: string | null;
  total: number;
  wrong: number;
  wrong_percent: number;
}

export interface WeakTopic {
  topic: string;
  total: number;
  wrong_percent: number;
}

interface AnalyticsChartsProps {
  averages: AssessmentAveragePoint[];
  assessments: { id: string; title: string }[];
  selectedId: string;
  selectedTitle: string;
  approvedCount: number;
  weakQuestions: WeakQuestion[];
  weakTopics: WeakTopic[];
}

// ألوان الهوية المعتمدة من متغيّرات globals — تشتغل في الليلي تلقائيًا.
const PRIMARY = "#1457e6";
const VIOLET = "#7b5cff";
const TEAL = "#0bb39a";
const GRID = "rgb(var(--line))";
const AXIS = "rgb(var(--ink-muted))";
const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: `1px solid ${GRID}`,
  backgroundColor: "rgb(var(--surface))",
  color: "rgb(var(--ink))",
  fontWeight: 700,
} as const;

/**
 * تقسيم الاسم على سطرين بدل قصّه بـ«…»: عنوان الواجب واسم الدرس
 * أطول من إنهم يفضلوا كلمة ناقصة على المحور.
 */
function wrapLines(text: string, perLine: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || next.length <= perLine) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
  return kept;
}

interface TickProps {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  perLine?: number;
}

/** تسمية محور أفقي: سطرين تحت النقطة. */
function AxisTickX({ x = 0, y = 0, payload, perLine = 26 }: TickProps) {
  const lines = wrapLines(String(payload?.value ?? ""), perLine);
  return (
    <g transform={`translate(${x},${y})`}>
      {lines.map((line, index) => (
        <text
          key={index}
          x={0}
          y={0}
          dy={13 + index * 13}
          textAnchor="middle"
          fill={AXIS}
          fontSize={11}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

/** تسمية محور رأسي: سطرين جنب العمود، محاذاة لليمين. */
function AxisTickY({ x = 0, y = 0, payload, perLine = 22 }: TickProps) {
  const lines = wrapLines(String(payload?.value ?? ""), perLine);
  const offset = lines.length > 1 ? -6 : 0;
  return (
    <g transform={`translate(${x},${y})`}>
      {lines.map((line, index) => (
        <text
          key={index}
          x={-4}
          y={0}
          dy={4 + offset + index * 13}
          textAnchor="end"
          fill={AXIS}
          fontSize={11}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export default function AnalyticsCharts({
  averages,
  assessments,
  selectedId,
  selectedTitle,
  approvedCount,
  weakQuestions,
  weakTopics,
}: AnalyticsChartsProps) {
  const router = useRouter();

  const lineData = averages
    .filter((point) => point.average_percent !== null)
    .map((point) => ({
      name: point.title,
      fullTitle: point.title,
      average: point.average_percent as number,
      submissions: point.submissions,
    }));

  const topicData = weakTopics.slice(0, 8).map((topic) => ({
    name: topic.topic,
    fullName: topic.topic,
    wrong: topic.wrong_percent,
  }));

  return (
    <div className="space-y-5">
      <SectionCard
        title="متوسط الدرجات في الواجبات"
        subtitle="متوسط درجات الأوراق اللي اعتمدتها، كنسبة من الدرجة الكلية لكل واجب أو امتحان."
        icon="bars"
        tone="blue"
        ariaLabel="متوسط الدرجات"
        bodyClassName="p-4 sm:p-5"
      >

        {lineData.length > 0 ? (
          <div dir="ltr" className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
                <XAxis
                  dataKey="name"
                  tick={<AxisTickX perLine={26} />}
                  height={52}
                  interval={0}
                  // الهامش الداخلي بيبعد أول وآخر نقطة عن حد الرسم، فالتسمية
                  // المركزية بتفضل جوه الـSVG بدل ما تتقص من بره.
                  padding={{ left: 72, right: 72 }}
                  stroke={GRID}
                />
                <YAxis
                  domain={[0, 100]}
                  unit="٪"
                  tick={{ fill: AXIS, fontSize: 12 }}
                  stroke={GRID}
                />
                <Tooltip
                  formatter={(value: number) => [formatPercentValue(value), "المتوسط"]}
                  labelFormatter={(_label, payload) =>
                    payload?.[0]?.payload?.fullTitle ?? ""
                  }
                  contentStyle={TOOLTIP_STYLE}
                />
                <Line
                  type="monotone"
                  dataKey="average"
                  stroke={PRIMARY}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: PRIMARY, strokeWidth: 0 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState icon="bars" tone="blue" title="لسه مفيش أوراق معتمدة" body="أول ما تعتمد ورقة، متوسط الدرجات يظهر هنا." />
        )}
      </SectionCard>

      <SectionCard
        title={`نقاط الضعف في: ${selectedTitle}`}
        subtitle={`محسوبة على ${countPhrase(approvedCount, PAPERS)} اعتمدتها.`}
        icon="target"
        tone="violet"
        ariaLabel="نقاط الضعف"
        bodyClassName="p-4 sm:p-5"
        action={
          <div>
            <label htmlFor="analytics-assessment" className="sr-only">
              اختار الواجب
            </label>
            <select
              id="analytics-assessment"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={selectedId}
              onChange={(e) =>
                router.push(`/dashboard/analytics?assessment=${encodeURIComponent(e.target.value)}`)
              }
            >
              {assessments.map((assessment) => (
                <option key={assessment.id} value={assessment.id}>
                  {assessment.title}
                </option>
              ))}
            </select>
          </div>
        }
      >
        {approvedCount === 0 ? (
          <EmptyState icon="target" tone="violet" title="لسه مفيش أوراق معتمدة للواجب ده" body="اعتمد أول ورقة والتحليل يتحسب عليها على طول." />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-[0.9375rem] font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">أضعف الدروس (نسبة الغلط)</h3>
              {topicData.length > 0 ? (
                <div dir="ltr" className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topicData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                    >
                      <CartesianGrid stroke={GRID} strokeDasharray="3 3" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 100]}
                        unit="٪"
                        tick={{ fill: AXIS, fontSize: 12 }}
                        stroke={GRID}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={190}
                        tick={<AxisTickY perLine={24} />}
                        stroke={GRID}
                      />
                      <Tooltip
                        formatter={(value: number) => [formatPercentValue(value), "نسبة الغلط"]}
                        labelFormatter={(_label, payload) =>
                          payload?.[0]?.payload?.fullName ?? ""
                        }
                        contentStyle={TOOLTIP_STYLE}
                      />
                      <Bar dataKey="wrong" radius={[0, 4, 4, 0]}>
                        {topicData.map((entry) => (
                          <Cell
                            key={entry.fullName}
                            fill={entry.wrong >= 75 ? VIOLET : TEAL}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState icon="target" tone="teal" title={`مفيش دروس عدّت نسبة الغلط ${formatPercentValue(50)}`} />
              )}
            </div>

            <div>
              <h3 className="mb-3 text-[0.9375rem] font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">أسئلة غلط فيها أكتر من {formatPercentValue(50)}</h3>
              {weakQuestions.length > 0 ? (
                <ul className="space-y-2">
                  {weakQuestions.map((question) => (
                    <li
                      key={question.question_number}
                      className="flex items-start gap-3 rounded-[16px] border border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#ffffff,#131e33)] px-3.5 py-3"
                    >
                      <DemoIcon name="alert"
                        size={18}
                        className="mt-0.5 shrink-0 text-[light-dark(#92600d,#f2c169)]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-[light-dark(#0a1e46,#f2f6ff)]">
                          السؤال {formatNumber(question.question_number)}
                          {question.topic ? (
                            <span className="font-semibold text-[light-dark(#334155,#c3d2ea)]"> · {question.topic}</span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
                          <span>
                            {question.total === 1
                              ? "غلط فيه الطالب الوحيد"
                              : `غلط فيه ${formatNumber(question.wrong)} من ${countPhrase(question.total, STUDENTS)}`}
                          </span>
                          <StatusPill tone={question.wrong_percent >= 75 ? "danger" : "amber"} dot={false}>
                            {formatPercentValue(question.wrong_percent)} غلط
                          </StatusPill>
                        </p>
                        <ProgressBar value={question.wrong_percent} tone={question.wrong_percent >= 75 ? "danger" : "amber"} label={`نسبة الغلط في السؤال ${question.question_number}`} className="mt-2 h-1.5" />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon="target" tone="teal" title={`مفيش أسئلة عدّت نسبة الغلط ${formatPercentValue(50)}`} />
              )}
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
                         }
