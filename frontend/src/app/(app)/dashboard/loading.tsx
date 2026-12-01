import { ScreenSkeleton } from '@/components/shared/screen-skeleton';

/** The dashboard leads with KPI tiles, so its placeholder is card-shaped. */
export default function DashboardLoading() {
  return <ScreenSkeleton variant="cards" rows={4} />;
}
