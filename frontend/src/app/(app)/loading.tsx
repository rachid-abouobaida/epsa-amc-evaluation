import { ScreenSkeleton } from '@/components/shared/screen-skeleton';

/**
 * Shown while a screen inside the console streams in — navigating between the
 * list screens keeps the sidebar and topbar interactive and fills the content
 * area with a shape that matches what is coming, instead of an empty panel.
 */
export default function AppLoading() {
  return <ScreenSkeleton />;
}
