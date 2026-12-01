'use client';

import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { useChartTheme } from './use-chart-theme';

export interface ChannelSlice {
  label: string;
  value: number;
}

export interface ChannelChartProps {
  data: readonly ChannelSlice[];
  /** Renders the centre label (e.g. the total). */
  centerLabel?: string;
  centerValue?: string;
}

/** Donut chart for a part-to-whole breakdown (acquisition channels). */
export function ChannelChart({
  data,
  centerLabel,
  centerValue,
}: ChannelChartProps) {
  const chart = useChartTheme();

  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={[...data]}
          dataKey="value"
          nameKey="label"
          innerRadius="58%"
          outerRadius="82%"
          paddingAngle={2}
          stroke="none"
        >
          {data.map((slice, index) => (
            <Cell
              key={slice.label}
              fill={chart.palette[index % chart.palette.length]}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            background: chart.tooltipBg,
            border: `1px solid ${chart.tooltipBorder}`,
            borderRadius: 10,
            color: chart.tooltipText,
            fontSize: 12,
          }}
          formatter={(value, name) => [`${value}%`, String(name)]}
        />
        <Legend
          verticalAlign="bottom"
          iconType="circle"
          formatter={(value) => (
            <span style={{ color: chart.axis, fontSize: 12 }}>{value}</span>
          )}
        />
        {centerValue ? (
          <text x="50%" y="46%" textAnchor="middle" dominantBaseline="middle">
            <tspan
              x="50%"
              dy="-2"
              style={{ fontSize: 22, fontWeight: 600, fill: chart.tooltipText }}
            >
              {centerValue}
            </tspan>
            {centerLabel ? (
              <tspan x="50%" dy="20" style={{ fontSize: 11, fill: chart.axis }}>
                {centerLabel}
              </tspan>
            ) : null}
          </text>
        ) : null}
      </PieChart>
    </ResponsiveContainer>
  );
}
