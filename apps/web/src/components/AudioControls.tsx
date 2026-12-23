import { Music, Volume2, VolumeX } from 'lucide-react';
import { useI18n } from '../i18n';

interface AudioControlsProps {
  musicEnabled: boolean;
  sfxEnabled: boolean;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  compact?: boolean;
}

export function AudioControls({
  musicEnabled,
  sfxEnabled,
  onToggleMusic,
  onToggleSfx,
  compact = false,
}: AudioControlsProps) {
  const { t } = useI18n();
  const baseClass = compact
    ? 'rounded-lg border p-1.5 transition'
    : 'rounded-xl border p-2 transition';

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onToggleMusic}
        title={musicEnabled ? t('musicOn') : t('musicOff')}
        aria-label={musicEnabled ? t('musicOn') : t('musicOff')}
        className={`${baseClass} relative ${
          musicEnabled
            ? 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
            : 'border-slate-800 bg-slate-900/80 text-slate-500 hover:border-slate-700 hover:text-slate-300'
        }`}
      >
        <Music className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
        {!musicEnabled && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 h-[2px] w-4 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-slate-400"
          />
        )}
      </button>

      <button
        type="button"
        onClick={onToggleSfx}
        title={sfxEnabled ? t('sfxOn') : t('sfxOff')}
        aria-label={sfxEnabled ? t('sfxOn') : t('sfxOff')}
        className={`${baseClass} ${
          sfxEnabled
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            : 'border-slate-800 bg-slate-900/80 text-slate-500 hover:border-slate-700 hover:text-slate-300'
        }`}
      >
        {sfxEnabled ? (
          <Volume2 className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
        ) : (
          <VolumeX className={compact ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
        )}
      </button>
    </div>
  );
}
