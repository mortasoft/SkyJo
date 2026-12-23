import type { PublicGameState } from '@skyjo/shared';
import { ArrowRight, Trophy } from 'lucide-react';
import { useI18n } from '../i18n';

interface RoundSummaryModalProps {
  state: PublicGameState;
  isHost: boolean;
  onNextRound: () => void;
}

export function RoundSummaryModal({ state, isHost, onNextRound }: RoundSummaryModalProps) {
  const { t } = useI18n();
  const latest = state.roundHistory[state.roundHistory.length - 1];
  if (!latest) return null;

  const sorted = [...latest.results].sort((a, b) => a.totalScore - b.totalScore);
  const anyDoubled = latest.results.some((r) => r.doubled);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
              {t('round')} {latest.roundNumber}
            </p>
            <h2 className="text-xl font-black text-white">{t('roundSummaryTitle')}</h2>
          </div>
          <div className="rounded-xl bg-slate-800 px-3 py-1.5 text-right">
            <span className="block text-[10px] font-semibold uppercase text-slate-400">
              {t('goal')}
            </span>
            <span className="text-sm font-black text-amber-300">{state.settings.targetScore}</span>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-3 py-2">{t('player')}</th>
                <th className="px-2 py-2 text-right">{t('rawScore')}</th>
                <th className="px-2 py-2 text-right">{t('roundScore')}</th>
                <th className="px-3 py-2 text-right">{t('total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sorted.map((r, i) => (
                <tr key={r.playerId} className={i === 0 ? 'bg-emerald-500/10' : ''}>
                  <td className="px-3 py-2.5 font-semibold text-white">
                    <div className="flex items-center gap-1.5">
                      {i === 0 && <Trophy className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                      <span className="truncate max-w-[130px]">{r.name}</span>
                      {r.playerId === latest.closerId && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                          {t('closedBy')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right text-slate-400">{r.rawScore}</td>
                  <td className="px-2 py-2.5 text-right font-bold">
                    <span className={r.doubled ? 'text-rose-400' : 'text-slate-100'}>
                      {r.finalScore}
                    </span>
                    {r.doubled && (
                      <span className="ml-1 rounded bg-rose-500/20 px-1 py-0.5 text-[10px] font-black text-rose-300">
                        {t('doubledBadge')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-black text-white">{r.totalScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {anyDoubled && (
          <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {t('doubledNote')}
          </p>
        )}

        {isHost ? (
          <button
            type="button"
            onClick={onNextRound}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 text-sm font-extrabold text-slate-950 hover:bg-sky-400 active:scale-[0.99] transition"
          >
            {t('nextRound')}
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <p className="mt-5 text-center text-sm font-medium text-slate-400">
            {t('waitingNextRound')}
          </p>
        )}
      </div>
    </div>
  );
}
