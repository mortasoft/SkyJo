import type { PublicGameState } from '@skyjo/shared';
import { RotateCcw, Trophy, Users } from 'lucide-react';
import { useI18n } from '../i18n';

interface GameOverModalProps {
  state: PublicGameState;
  isHost: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  onLeave: () => void;
}

export function GameOverModal({
  state,
  isHost,
  onPlayAgain,
  onBackToLobby,
  onLeave,
}: GameOverModalProps) {
  const { t } = useI18n();
  const sorted = [...state.players].sort((a, b) => a.totalScore - b.totalScore);
  const winners = sorted.filter((p) => state.winnerIds.includes(p.id));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-900 p-6 shadow-2xl shadow-amber-500/10">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 shadow-lg shadow-amber-500/30">
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-black text-white">{t('gameOverTitle')}</h2>
          <p className="mt-1 text-sm font-semibold text-amber-300">
            {winners.length > 1 ? t('winners') : t('winner')}:{' '}
            <span className="text-white">{winners.map((w) => w.name).join(', ')}</span>
          </p>
        </div>

        <div className="space-y-2">
          {sorted.map((p, idx) => {
            const isWinner = state.winnerIds.includes(p.id);
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                  isWinner
                    ? 'border-amber-400/50 bg-amber-400/10'
                    : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${
                      isWinner
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-bold text-white">{p.name}</span>
                </div>
                <span className="text-lg font-black text-white">{p.totalScore}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-6 space-y-2.5">
          {isHost ? (
            <>
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 transition"
              >
                <RotateCcw className="h-4 w-4" />
                {t('playAgain')}
              </button>
              <button
                type="button"
                onClick={onBackToLobby}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-slate-200 hover:bg-slate-700 transition"
              >
                <Users className="h-4 w-4" />
                {t('backToLobby')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onLeave}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-slate-200 hover:bg-slate-700 transition"
            >
              {t('leaveRoom')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
