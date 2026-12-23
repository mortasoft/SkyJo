import type { CardValue } from '@skyjo/shared';

interface SkyjoCardProps {
  value: CardValue | null;
  faceUp: boolean;
  isCleared?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selectable?: boolean;
  highlighted?: boolean;
  columnComplete?: boolean;
  badgeLabel?: string;
  dimmed?: boolean;
  onClick?: () => void;
  className?: string;
}

export function getCardStyle(value: CardValue): {
  bg: string;
  border: string;
  text: string;
  badge: string;
} {
  if (value <= -1) {
    return {
      bg: 'bg-gradient-to-br from-blue-600 via-blue-700 to-blue-900',
      border: 'border-blue-200/80',
      text: 'text-white',
      badge: 'text-blue-100/85',
    };
  }
  if (value === 0) {
    return {
      bg: 'bg-gradient-to-br from-sky-300 via-cyan-400 to-sky-500',
      border: 'border-sky-100',
      text: 'text-slate-950',
      badge: 'text-sky-950/70',
    };
  }
  if (value <= 4) {
    return {
      bg: 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-green-600',
      border: 'border-emerald-200',
      text: 'text-white',
      badge: 'text-emerald-100/80',
    };
  }
  if (value <= 8) {
    return {
      bg: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500',
      border: 'border-yellow-100',
      text: 'text-slate-950',
      badge: 'text-amber-950/70',
    };
  }
  return {
    bg: 'bg-gradient-to-br from-rose-500 via-red-500 to-red-700',
    border: 'border-rose-200',
    text: 'text-white',
    badge: 'text-rose-100/80',
  };
}

const SIZE_CLASSES: Record<NonNullable<SkyjoCardProps['size']>, string> = {
  xs: 'w-6 h-8 text-[10px] rounded-md border',
  sm: 'w-11 h-15 text-base rounded-lg border-[1.5px]',
  md: 'w-16 h-22 sm:w-18 sm:h-25 text-2xl rounded-xl border-2',
  lg: 'w-20 h-28 sm:w-22 sm:h-30 text-3xl rounded-2xl border-2',
};

export function SkyjoCard({
  value,
  faceUp,
  isCleared = false,
  size = 'md',
  selectable = false,
  highlighted = false,
  columnComplete = false,
  badgeLabel,
  dimmed = false,
  onClick,
  className = '',
}: SkyjoCardProps) {
  const sizeClass = SIZE_CLASSES[size];

  if (isCleared) {
    return (
      <div
        className={`${sizeClass} border-dashed border-slate-700/60 bg-slate-900/30 flex items-center justify-center ${className}`}
        aria-hidden="true"
      />
    );
  }

  const interactiveClass = selectable
    ? columnComplete
      ? 'cursor-pointer hover:-translate-y-1 active:scale-95 ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/40'
      : 'cursor-pointer hover:-translate-y-1 active:scale-95 ring-2 ring-sky-300/90 shadow-lg shadow-sky-500/30'
    : onClick
      ? 'cursor-pointer'
      : 'cursor-default';

  const highlightClass = highlighted ? 'ring-2 ring-amber-300 shadow-lg shadow-amber-400/30' : '';
  const dimClass = dimmed ? 'opacity-40 saturate-50' : '';

  const showColumnBadge = selectable && columnComplete && Boolean(badgeLabel);

  if (!faceUp || value === null) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={!selectable && !onClick}
        className={`${sizeClass} ${interactiveClass} ${highlightClass} ${dimClass} ${className} relative select-none border-slate-500/70 bg-gradient-to-br from-slate-800 via-blue-950 to-slate-900 shadow-md transition-all duration-150 flex items-center justify-center`}
      >
        {showColumnBadge && (
          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black leading-none text-slate-950 shadow-md">
            {badgeLabel}
          </span>
        )}
        <div className="absolute inset-1 rounded-sm border border-sky-400/25 flex items-center justify-center">
          {size !== 'xs' && (
            <span className="font-black tracking-tighter text-sky-400/40 rotate-[-18deg] text-[10px] sm:text-xs">
              SKY
            </span>
          )}
          {size === 'xs' && (
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400/40" />
          )}
        </div>
      </button>
    );
  }

  const style = getCardStyle(value);
  const showCorners = size === 'md' || size === 'lg';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!selectable && !onClick}
      className={`${sizeClass} ${style.bg} ${style.border} ${style.text} ${interactiveClass} ${highlightClass} ${dimClass} ${className} animate-card-pop relative select-none shadow-md transition-all duration-150 flex items-center justify-center font-black leading-none`}
    >
      {showColumnBadge && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black leading-none text-slate-950 shadow-md">
          {badgeLabel}
        </span>
      )}
      {showCorners && (
        <>
          <span className={`absolute top-1 left-1.5 text-[10px] font-bold ${style.badge}`}>
            {value}
          </span>
          <span className={`absolute bottom-1 right-1.5 text-[10px] font-bold ${style.badge} rotate-180`}>
            {value}
          </span>
        </>
      )}
      <span className="drop-shadow-sm">{value}</span>
    </button>
  );
}
