'use client';

import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { useChartTheme } from './use-chart-theme';

export interface SparklineProps {
  values: readonly number[];
  /** `id` must be unique per instance: SVG gradients are document-global. */
  id: string;
}

/** Axis-less mini trend for KPI cards. */
export function Sparkline({ values, id }: SparklineProps) {
  const chart = useChartTheme();
  const data = values.map((value, index) => ({ index, value }));
  const gradientId = `sparkline-${id}`;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={chart.primary} stopOpacity={0.3} />
            <stop offset="100%" stopColor={chart.primary} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone"
          dataKey="value"
          stroke={chart.primary}
          strokeWidth={1.75}
          fill={`url(#${gradientId})`}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
