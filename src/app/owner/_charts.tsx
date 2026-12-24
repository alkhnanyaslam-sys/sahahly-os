"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatNumber } from "@/lib/utils";
import type { SeriesPoint } from "./_data";

/** رسوم مركز تحكم المالك — recharts بألوان العلامة، RTL-safe. */

export type ChartSeries = { key: string; label: string; color: string };

// لوحة الهوية المعتمدة: أزرق كهربائي، أخضر مزرق، بنفسجي ناعم، كحلي، ودرجاتها.
const BRAND = "#2563EB";
const TEAL = "#0AA88F";
const VIOLET = "#7C6CE8";
const AMBER = "#F2A93B";
const NAVY = "#0C1A36";
const BLUE_SOFT = "#60A5FA";

export const CHART_COLORS = [BRAND, TEAL, VIOLET, AMBER, NAVY, BLUE_SOFT, "#1D4ED8", "#067A68"];

function tooltipStyle() {
  return {
    backgroundColor: "rgb(var(--surface))",
    border: "1px solid rgb(var(--line))",
    borderRadius: 10,
    color: "rgb(var(--ink))",
    fontSize: 13,
  } as const;
}

const axisProps = {
  tick: { fill: "rgb(var(--ink-muted))", fontSize: 12 },
  axisLine: { stroke: "rgb(var(--line))" },
  tickLine: false as const,
};

export function TimeSeriesChart({
  data,
  series,
  kind = "bar",
  height = 260,
}: {
  data: SeriesPoint[];
  series: ChartSeries[];
  kind?: "bar" | "area";
  height?: number;
}) {
  if (data.length === 0) return null;
  const common = (
    <>
      <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="label" {...axisProps} minTickGap={24} reversed />
      <YAxis {...axisProps} orientation="right" allowDecimals={false} width={44} />
      <Tooltip
        contentStyle={tooltipStyle()}
        formatter={(value: number, name: string) => [formatNumber(Number(value) || 0), name]}
      />
      {series.length > 1 ? <Legend wrapperStyle={{ fontSize: 13 }} /> : null}
    </>
  );
  return (
    <div dir="ltr" style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {kind === "area" ? (
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            {series.map((item) => (
              <Area
                key={item.key}
                type="monotone"
                dataKey={item.key}
                name={item.label}
                stroke={item.color}
                fill={item.color}
                fillOpacity={0.18}
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            {series.map((item) => (
              <Bar key={item.key} dataKey={item.key} name={item.label} fill={item.color} radius={[4, 4, 0, 0]} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** أشرطة أفقية لتوزيع (مواد/مراحل) — أوضح من دائرة مع أسماء عربية طويلة. */
export function DistributionChart({
  data,
  height,
  valueLabel = "العدد",
}: {
  data: { label: string; value: number }[];
  height?: number;
  valueLabel?: string;
}) {
  if (data.length === 0) return null;
  const chartHeight = height ?? Math.max(180, data.length * 38);
  return (
    <div dir="ltr" style={{ height: chartHeight }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" {...axisProps} allowDecimals={false} reversed />
          <YAxis
            type="category"
            dataKey="label"
            {...axisProps}
            orientation="right"
            width={110}
            tick={{ fill: "rgb(var(--ink-soft))", fontSize: 12 }}
          />
          <Tooltip
            contentStyle={tooltipStyle()}
            formatter={(value: number) => [formatNumber(Number(value) || 0), valueLabel]}
          />
          <Bar dataKey="value" name={valueLabel} radius={[0, 4, 4, 0]}>
            {data.map((entry, index) => (
              <Cell key={entry.label} fill={CHART_COLORS[index % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
