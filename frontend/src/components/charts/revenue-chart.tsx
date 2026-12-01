'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useChartTheme } from './use-chart-theme';

export interface RevenuePoint {
  label: string;
  revenue: number;
  target: number;
}

export interface RevenueChartProps {
  data: readonly RevenuePoint[];
  revenueLabel: string;
  targetLabel: string;
  formatValue: (value: number) => string;
}

/** Actual vs. target revenue as two stacked areas (target dashed, no fill). */
export function RevenueChart({
  data,
  revenueLabel,
  targetLabel,
  formatValue,
}: RevenueChartProps) {
  const chart = useChartTheme();

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={[...data]}
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        <defs>
          <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={chart.primary} stopOpacity={0.35} />
            <stop offset="100%" stopColor={chart.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid
          stroke={chart.grid}
          strokeDasharray="4 4"
          vertical={false}
        />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 12, fill: chart.axis }}
          axisLine={false}
          tickLine={false}
          tickMargin={8}
        />
        <YAxis
          tick={{ fontSize: 12, fill: chart.axis }}
          axisLine={false}
          tickLine={false}
          width={58}
          tickFormatter={(value) => formatValue(Number(value))}
        />
        <Tooltip
          contentStyle={{
            background: chart.tooltipBg,
            border: `1px solid ${chart.tooltipBorder}`,
            borderRadius: 10,
            color: chart.tooltipText,
            fontSize: 12,
          }}
          formatter={(value, name) => [
            formatValue(Number(value)),
            String(name),
          ]}
        />
        <Area
          type="monotone"
          dataKey="target"
          name={targetLabel}
          stroke={chart.axis}
          strokeDasharray="5 5"
          strokeWidth={1.5}
          fill="none"
        />
        <Area
          type="monotone"
          dataKey="revenue"
          name={revenueLabel}
          stroke={chart.primary}
          strokeWidth={2.5}
          fill="url(#revenue-fill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
