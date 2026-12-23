import { X } from 'lucide-react';
import { useI18n } from '../i18n';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  const { t } = useI18n();
  if (!open) return null;

  const sections = [
    { title: t('rulesGoalTitle'), body: t('rulesGoalBody') },
    { title: t('rulesSetupTitle'), body: t('rulesSetupBody') },
    { title: t('rulesTurnTitle'), body: t('rulesTurnBody') },
    { title: t('rulesColumnsTitle'), body: t('rulesColumnsBody') },
    { title: t('rulesEndTitle'), body: t('rulesEndBody') },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">{t('rulesTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            aria-label={t('close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-300">
          {sections.map((s) => (
            <div key={s.title} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="mb-1 font-bold text-sky-300">{s.title}</h3>
              <p className="leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] font-bold">
          <span className="rounded-md bg-indigo-700 px-2 py-0.5 text-white">-2 / -1</span>
          <span className="rounded-md bg-sky-400 px-2 py-0.5 text-slate-950">0</span>
          <span className="rounded-md bg-emerald-500 px-2 py-0.5 text-white">1–4</span>
          <span className="rounded-md bg-amber-400 px-2 py-0.5 text-slate-950">5–8</span>
          <span className="rounded-md bg-rose-500 px-2 py-0.5 text-white">9–12</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400 transition"
        >
          {t('close')}
        </button>
      </div>
    </div>
  );
}
