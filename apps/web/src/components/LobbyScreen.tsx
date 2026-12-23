import { useState } from 'react';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  type BotDifficulty,
  type PublicGameState,
  type RoomSettings,
} from '@skyjo/shared';
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Play,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { AudioControls } from './AudioControls';

interface LobbyScreenProps {
  state: PublicGameState;
  playerId: string;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onUpdateSettings: (settings: Partial<RoomSettings>) => void;
  onAddBot: (difficulty: BotDifficulty) => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onStartGame: () => void;
  onLeave: () => void;
  onOpenRules: () => void;
}

const TARGET_PRESETS = [50, 100];
const TIMER_OPTIONS: (number | null)[] = [null, 15, 30, 45, 60];

export function LobbyScreen({
  state,
  playerId,
  musicEnabled,
  sfxEnabled,
  onToggleMusic,
  onToggleSfx,
  onUpdateSettings,
  onAddBot,
  onKickPlayer,
  onStartGame,
  onLeave,
  onOpenRules,
}: LobbyScreenProps) {
  const { t } = useI18n();
  const isHost = state.hostId === playerId;
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const shareUrl = `${window.location.origin}/?room=${state.roomCode}`;

  const copyText = async (text: string, which: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored
    }
    if (which === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const canStart = state.players.length >= MIN_PLAYERS;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onLeave}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('leaveRoom')}
          </button>
          <span className="text-sm font-black tracking-wide text-slate-200">{t('lobbyTitle')}</span>
          <div className="flex items-center gap-1.5">
            <AudioControls
              musicEnabled={musicEnabled}
              sfxEnabled={sfxEnabled}
              onToggleMusic={onToggleMusic}
              onToggleSfx={onToggleSfx}
            />
            <button
              type="button"
              onClick={onOpenRules}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('rules')}</span>
            </button>
          </div>
        </div>

        {/* Shareable Room Code */}
        <div className="rounded-3xl border border-sky-500/30 bg-slate-900/90 p-5 text-center shadow-xl">
          <p className="text-[11px] font-bold uppercase tracking-widest text-sky-400">
            {t('roomCode')}
          </p>
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="font-mono text-4xl font-black tracking-[0.28em] text-white">
              {state.roomCode}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => copyText(state.roomCode, 'code')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 transition"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? t('copied') : t('copyCode')}
            </button>
            <button
              type="button"
              onClick={() => copyText(shareUrl, 'link')}
              className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400 transition"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copiedLink ? t('copied') : t('copyLink')}
            </button>
          </div>
        </div>

        {/* Players list */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white">
              {t('players')} ({state.players.length}/{MAX_PLAYERS})
            </h2>
            {isHost && state.players.length < MAX_PLAYERS && (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddBot('casual')}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
                >
                  {t('addBotCasual')}
                </button>
                <button
                  type="button"
                  onClick={() => onAddBot('tactical')}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 transition"
                >
                  {t('addBotTactical')}
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {state.players.map((p) => {
              const isMe = p.id === playerId;
              const isPlayerHost = p.id === state.hostId;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        p.isBot
                          ? 'bg-indigo-500/25 text-indigo-300'
                          : isMe
                            ? 'bg-sky-500/25 text-sky-300'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {p.isBot ? <Bot className="h-4 w-4" /> : p.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-white text-sm">{p.name}</span>
                        {isMe && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                            {t('you')}
                          </span>
                        )}
                        {isPlayerHost && (
                          <span className="flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            <Crown className="h-2.5 w-2.5" />
                            {t('host')}
                          </span>
                        )}
                        {p.isBot && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                            {p.botDifficulty === 'tactical' ? t('tactical') : t('casual')}
                          </span>
                        )}
                      </div>
                      {!p.connected && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-rose-400">
                          <WifiOff className="h-3 w-3" />
                          {t('offline')}
                        </span>
                      )}
                    </div>
                  </div>

                  {isHost && !isMe && (
                    <button
                      type="button"
                      onClick={() => onKickPlayer(p.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition"
                      aria-label={t('kick')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Settings */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-xl space-y-3">
          <h2 className="text-sm font-extrabold text-white">{t('settings')}</h2>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400">{t('targetScore')}</span>
            <div className="flex items-center gap-1.5">
              {TARGET_PRESETS.map((score) => (
                <button
                  key={score}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ targetScore: score })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    state.settings.targetScore === score
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                  } disabled:opacity-60`}
                >
                  {score}
                </button>
              ))}
              {isHost ? (
                <input
                  type="number"
                  min={20}
                  max={500}
                  step={10}
                  value={state.settings.targetScore}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 20 && val <= 500) {
                      onUpdateSettings({ targetScore: val });
                    }
                  }}
                  className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-center text-xs font-bold text-white outline-none focus:border-sky-400"
                />
              ) : (
                !TARGET_PRESETS.includes(state.settings.targetScore) && (
                  <span className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950">
                    {state.settings.targetScore}
                  </span>
                )
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400">{t('turnTimer')}</span>
            <div className="flex flex-wrap items-center gap-1">
              {TIMER_OPTIONS.map((opt) => (
                <button
                  key={opt === null ? 'off' : opt}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ turnTimerSeconds: opt })}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    state.settings.turnTimerSeconds === opt
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                  } disabled:opacity-60`}
                >
                  {opt === null ? t('off') : `${opt}${t('secondsShort')}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Start Button */}
        {isHost ? (
          <div>
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartGame}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 text-base font-black text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-40 transition"
            >
              <Play className="h-5 w-5" />
              {t('startGame')}
            </button>
            {!canStart && (
              <p className="mt-2 text-center text-xs font-semibold text-slate-400">
                {t('needTwoPlayers')}
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 py-3.5 text-center text-sm font-semibold text-slate-400">
            {t('waitingHost')}
          </div>
        )}
      </div>
    </div>
  );
}
