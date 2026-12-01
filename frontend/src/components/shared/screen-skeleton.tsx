import { cn } from '@/libs/utils';

export interface ScreenSkeletonProps {
  /** `table` for list screens, `cards` for dashboards and galleries. */
  variant?: 'table' | 'cards';
  /** Number of placeholder rows (table) or tiles (cards). @default 8 */
  rows?: number;
  className?: string;
}

/**
 * Route-level placeholder used by `loading.tsx` files.
 *
 * Deliberately plain markup with no antd and no client boundary: it is the
 * first thing the server can paint while a screen's own code and data are still
 * streaming, so it must not depend on either.
 */
export function ScreenSkeleton({
  variant = 'table',
  rows = 8,
  className,
}: ScreenSkeletonProps) {
  const block = 'rounded bg-black/6 dark:bg-white/8';

  return (
    <div
      aria-busy="true"
      className={cn('animate-pulse space-y-4', className)}
      role="status"
    >
      {/* Title + description, then the toolbar every list screen shares. */}
      <div className={cn(block, 'h-8 w-52')} />
      <div className={cn(block, 'h-4 w-80 max-w-full')} />

      {variant === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: rows }, (_, index) => (
            <div
              key={index}
              className={cn(
                block,
                'h-28 rounded-xl border border-black/6 dark:border-white/8',
              )}
            />
          ))}
        </div>
      ) : (
        <div className="pt-4">
          <div className={cn(block, 'mb-4 h-10 w-full max-w-md')} />
          <div className="overflow-hidden rounded-xl border border-black/8 dark:border-white/10">
            <div className={cn(block, 'h-11 rounded-none')} />
            {Array.from({ length: rows }, (_, index) => (
              <div
                key={index}
                className="h-12 border-b border-black/5 bg-black/4 last:border-b-0 dark:border-white/6 dark:bg-white/4"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
