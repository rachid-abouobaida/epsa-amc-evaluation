'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useChartTheme } from './use-chart-theme';

export interface UsagePoint {
  label: string;
  sessions: number;
}

export interface UsageChartProps {
  data: readonly UsagePoint[];
  seriesLabel: string;
  formatValue: (value: number) => string;
}

/** Daily sessions as rounded bars. */
export function UsageChart({
  data,
  seriesLabel,
  formatValue,
}: UsageChartProps) {
  const chart = useChartTheme();

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={[...data]}
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          stroke={chart.grid}
          strokeDasharray="4 4"
          vertical={false}
        />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: chart.axis }}
          axisLine={false}
          tickLine={false}
          tickMargin={8}
          interval="preserveStartEnd"
          minTickGap={16}
        />
        <YAxis
          tick={{ fontSize: 12, fill: chart.axis }}
          axisLine={false}
          tickLine={false}
          width={48}
          tickFormatter={(value) => formatValue(Number(value))}
        />
        <Tooltip
          cursor={{ fill: chart.grid, opacity: 0.35 }}
          contentStyle={{
            background: chart.tooltipBg,
            border: `1px solid ${chart.tooltipBorder}`,
            borderRadius: 10,
            color: chart.tooltipText,
            fontSize: 12,
          }}
          formatter={(value) => [formatValue(Number(value)), seriesLabel]}
        />
        <Bar
          dataKey="sessions"
          name={seriesLabel}
          fill={chart.primary}
          radius={[6, 6, 0, 0]}
          maxBarSize={22}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
