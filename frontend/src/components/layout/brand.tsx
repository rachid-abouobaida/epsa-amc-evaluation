import Image from 'next/image';
import { siteConfig } from '@/features/site/config';
import { cn } from '@/libs/utils';

export interface BrandMarkProps {
  size?: number;
  className?: string;
  /** Tuile blanche pour faire ressortir le sceau sur le rail sombre. */
  solid?: boolean;
}

/**
 * Official IAV Hassan II / EPSA Agadir Seal BrandMark.
 */
export function BrandMark({
  size = 32,
  className,
  solid = false,
}: BrandMarkProps) {
  return (
    <div
      style={{ width: size, height: size }}
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-xs',
        solid ? 'bg-white p-[3px] ring-1 ring-white/25' : 'bg-white/10 p-0.5',
        className,
      )}
    >
      <Image
        src="/brand/logo-seal.png"
        alt={siteConfig.appName}
        width={size}
        height={size}
        className="h-full w-full object-contain"
        priority
      />
    </div>
  );
}

export interface BrandProps {
  /** Hides the wordmark (collapsed rail). */
  compact?: boolean;
  className?: string;
  /** White tile behind the seal, for dark or photographic backgrounds. */
  solid?: boolean;
}

/** Logo + wordmark, as shown at the top of the sidebar and on auth screens. */
export function Brand({ compact = false, className, solid = false }: BrandProps) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <BrandMark size={34} solid={solid} />
      {!compact ? (
        <span className="flex flex-col leading-tight">
          <span className="text-[14px] font-bold tracking-tight text-inherit">
            EPSA Agadir
          </span>
          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            Sciences Agronomiques
          </span>
        </span>
      ) : null}
    </span>
  );
}
