import bundleAnalyzer from '@next/bundle-analyzer';
import createNextIntlPlugin from 'next-intl/plugin';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

const withNextIntl = createNextIntlPlugin('./src/features/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output keeps the Docker image small. Skipped on Vercel, which
  // manages its own build output.
  ...(process.env.VERCEL ? {} : { output: 'standalone' }),
  reactStrictMode: true,
  poweredByHeader: false,
  // Next 16 validates the Origin header in dev; allow the LAN/VPN origins a
  // team commonly hits while developing.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  experimental: {
    // antd and its icon set are large barrel exports; tree-shake them per route.
    optimizePackageImports: ['antd', '@ant-design/icons', 'recharts'],
  },
};

export default withBundleAnalyzer(withNextIntl(nextConfig));
