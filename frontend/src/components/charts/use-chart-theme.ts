'use client';

import { theme } from 'antd';

export interface ChartTheme {
  /** Tick and legend text. */
  axis: string;
  /** Horizontal grid lines. */
  grid: string;
  primary: string;
  /** Categorical palette, primary first. */
  palette: string[];
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
}

/**
 * Chart colours pulled from the live antd theme, so charts follow the accent
 * colour, the light/dark mode and the density setting like every other
 * component — instead of hard-coding a palette recharts cannot theme.
 */
export function useChartTheme(): ChartTheme {
  const { token } = theme.useToken();

  return {
    axis: token.colorTextTertiary,
    grid: token.colorBorderSecondary,
    primary: token.colorPrimary,
    palette: [
      token.colorPrimary,
      '#10b981',
      '#f59e0b',
      '#0ea5e9',
      '#8b5cf6',
      '#ec4899',
    ],
    tooltipBg: token.colorBgElevated,
    tooltipBorder: token.colorBorderSecondary,
    tooltipText: token.colorText,
  };
}
