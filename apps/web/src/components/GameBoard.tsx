import { useEffect, useRef, useState } from 'react';
import {
  INITIAL_FLIPS_REQUIRED,
  REACTION_EMOJIS,
  type CardValue,
  type PublicCardSlot,
  type PublicGameState,
  type PublicPlayerState,
  type ReactionEmoji,
  type ReactionEvent,
} from '@skyjo/shared';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Crown,
  Globe,
  Layers,
  LogOut,
  RotateCcw,
  Trash2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { sound } from '../sound';
import { AudioControls } from './AudioControls';
import { SkyjoCard } from './SkyjoCard';

function wouldCompletePositiveColumn(
  grid: (PublicCardSlot | null)[],
  slotIndex: number,
  drawnValue: CardValue | null
): boolean {
  if (drawnValue === null || drawnValue <= 0) return false;
  const col = slotIndex % 4;
  const colIndices = [col, col + 4, col + 8];
  const otherIndices = colIndices.filter((i) => i !== slotIndex);
  return otherIndices.every((i) => {
    const s = grid[i];
    return s !== null && s.faceUp && s.value === drawnValue;
  });
}

interface GameBoardProps {
  state: PublicGameState;
  playerId: string;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  reactions: ReactionEvent[];
  clearedBanner: string | null;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onOpenRules: () => void;
  onLeave: () => void;
  onFlipInitial: (slotIndex: number) => void;
  onDrawDeck: () => void;
  onDrawDiscard: () => void;
  onSwapCard: (slotIndex: number) => void;
  onDiscardDrawn: () => void;
  onFlipCard: (slotIndex: number) => void;
  onSendReaction: (emoji: ReactionEmoji) => void;
  onReplaceWithBot: (targetPlayerId: string) => void;
  onKickPlayer: (targetPlayerId: string) => void;
}

export function GameBoard({
  state,
  playerId,
  musicEnabled,
  sfxEnabled,
  reactions,
  clearedBanner,
  onToggleMusic,
  onToggleSfx,
  onOpenRules,
  onLeave,
  onFlipInitial,
  onDrawDeck,
  onDrawDiscard,
  onSwapCard,
  onDiscardDrawn,
  onFlipCard,
  onSendReaction,
  onReplaceWithBot,
  onKickPlayer,
}: GameBoardProps) {
  const { t, lang, setLang } = useI18n();
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const lastTickRef = useRef<number | null>(null);

  const me = state.players.find((p) => p.id === playerId);
  const opponents = state.players.filter((p) => p.id !== playerId);
  const inspected = inspectedId ? state.players.find((p) => p.id === inspectedId) ?? null : null;
  const isHost = state.hostId === playerId;

  const isMyTurn = state.phase === 'playing' && state.activePlayerId === playerId;
  const activePlayer = state.players.find((p) => p.id === state.activePlayerId) ?? null;
  const closerPlayer = state.roundCloserId
    ? state.players.find((p) => p.id === state.roundCloserId) ?? null
    : null;

  useEffect(() => {
    if (!state.turnDeadline) {
      setSecondsLeft(null);
      lastTickRef.current = null;
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((state.turnDeadline! - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (isMyTurn && diff > 0 && diff <= 5 && lastTickRef.current !== diff) {
        lastTickRef.current = diff;
        sound.timerTick();
      }
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [state.turnDeadline, isMyTurn]);

  if (!me) return null;

  const needsInitialFlip =
    state.phase === 'initial_flip' && me.faceUpCount < INITIAL_FLIPS_REQUIRED;

  const canDraw = isMyTurn && state.turnPhase === 'choose_source';
  const canResolveDrawn = isMyTurn && state.turnPhase === 'resolve_drawn';
  const canMustFlip = isMyTurn && state.turnPhase === 'must_flip';
  const canDiscardDrawn = canResolveDrawn && state.drawnCard?.from === 'deck';
  const drawnValue = state.drawnCard?.value ?? null;
  const disconnectedHumans = state.players.filter((p) => !p.isBot && !p.connected);

  const getStepLabel = (): string | null => {
    if (state.phase === 'initial_flip') return null;
    if (!isMyTurn) return null;
    if (state.turnPhase === 'choose_source') return t('step1of2');
    return t('step2of2');
  };

  const getOpponentActivity = (): string => {
    if (!activePlayer) return '';
    if (state.turnPhase === 'choose_source') return t('opponentDrawing');
    if (state.turnPhase === 'resolve_drawn') return t('opponentDeciding');
    return t('opponentFlipping');
  };

  const handleMyCardClick = (idx: number) => {
    const slot = me.grid[idx];
    if (!slot) return;
    if (needsInitialFlip && !slot.faceUp) {
      onFlipInitial(idx);
      return;
    }
    if (canResolveDrawn) {
      onSwapCard(idx);
      return;
    }
    if (canMustFlip && !slot.faceUp) {
      onFlipCard(idx);
    }
  };

  const isMyCardSelectable = (idx: number): boolean => {
    const slot = me.grid[idx];
    if (!slot) return false;
    if (needsInitialFlip) return !slot.faceUp;
    if (canResolveDrawn) return true;
    if (canMustFlip) return !slot.faceUp;
    return false;
  };

  const isMyCardDimmed = (idx: number): boolean => {
    const slot = me.grid[idx];
    if (!slot) return false;
    if (needsInitialFlip) return slot.faceUp;
    if (canMustFlip) return slot.faceUp;
    if (canDraw) return true;
    return false;
  };

  const isColumnCompletion = (idx: number): boolean => {
    if (!canResolveDrawn) return false;
    return wouldCompletePositiveColumn(me.grid, idx, drawnValue);
  };

  const stepLabel = getStepLabel();

  const latestReactionFor = (pid: string): ReactionEvent | undefined => {
    for (let i = reactions.length - 1; i >= 0; i--) {
      if (reactions[i].playerId === pid) return reactions[i];
    }
    return undefined;
  };

  return (
    <div className="min-h-screen flex flex-col justify-between pb-3">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-950/85 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onLeave}
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white transition"
            aria-label={t('leaveRoom')}
          >
            <LogOut className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-black tracking-widest text-sky-400">
                {state.roomCode}
              </span>
              <span className="text-[11px] font-bold text-slate-400">
                · {t('round')} {state.roundNumber}
              </span>
            </div>
            <span className="block text-[10px] font-semibold text-slate-500">
              {t('goal')}: {state.settings.targetScore}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowScoreboard(true)}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-slate-700 transition"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden sm:inline">{t('scoreboard')}</span>
          </button>
          <AudioControls
            musicEnabled={musicEnabled}
            sfxEnabled={sfxEnabled}
            onToggleMusic={onToggleMusic}
            onToggleSfx={onToggleSfx}
            compact
          />
          <button
            type="button"
            onClick={onOpenRules}
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:border-slate-700 transition"
            aria-label={t('rules')}
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] font-bold uppercase text-slate-300 hover:border-slate-700 transition"
          >
            <Globe className="h-3.5 w-3.5" />
            {lang}
          </button>
        </div>
      </header>

      {/* Final round banner */}
      {state.isFinalRound && (
        <div className="bg-gradient-to-r from-amber-500/20 via-amber-400/25 to-amber-500/20 border-b border-amber-400/30 px-3 py-1 text-center text-xs font-black tracking-wide text-amber-200">
          {t('finalRound')}
          {closerPlayer ? ` (${t('closedBy')}: ${closerPlayer.name})` : ''}
        </div>
      )}

      {/* Host quick banner for disconnected human players */}
      {isHost && disconnectedHumans.length > 0 && (
        <div className="space-y-1 border-b border-rose-500/30 bg-rose-950/50 px-3 py-1.5">
          {disconnectedHumans.map((p) => (
            <div
              key={p.id}
              className="mx-auto flex max-w-lg flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-1.5 font-bold text-rose-200">
                <WifiOff className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                {p.name} {t('disconnectedNotice')}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onReplaceWithBot(p.id)}
                  className="flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 transition"
                >
                  <Bot className="h-3 w-3" />
                  {t('replaceWithBot')}
                </button>
                <button
                  type="button"
                  onClick={() => onKickPlayer(p.id)}
                  className="flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30 transition"
                >
                  <Trash2 className="h-3 w-3" />
                  {t('kick')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Column cleared toast */}
      {clearedBanner && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-30 -translate-x-1/2 rounded-full border border-emerald-400/50 bg-emerald-500/90 px-4 py-1.5 text-xs font-black text-slate-950 shadow-xl animate-card-pop">
          {clearedBanner}
        </div>
      )}

      {/* Opponents compact strip */}
      <section className="w-full px-2 pt-2">
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 justify-start sm:justify-center">
          {opponents.map((op) => {
            const isActive = state.activePlayerId === op.id;
            const reaction = latestReactionFor(op.id);
            return (
              <button
                key={op.id}
                type="button"
                onClick={() => setInspectedId(op.id)}
                className={`relative shrink-0 rounded-2xl border p-2 text-left transition ${
                  isActive
                    ? 'border-amber-400 bg-slate-900/95 shadow-lg shadow-amber-400/15'
                    : !op.connected
                      ? 'border-rose-500/50 bg-slate-900/70'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                {reaction && (
                  <span
                    key={reaction.timestamp}
                    className="animate-reaction-float pointer-events-none absolute top-0 left-1/2 z-20 text-2xl"
                  >
                    {reaction.emoji}
                  </span>
                )}
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    {op.isBot && <Bot className="h-3 w-3 shrink-0 text-indigo-400" />}
                    {!op.connected && <WifiOff className="h-3 w-3 shrink-0 text-rose-400" />}
                    {op.id === state.hostId && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                    <span className="truncate max-w-[78px] text-[11px] font-bold text-slate-100">
                      {op.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-black text-sky-300">{op.visibleScore}</span>
                </div>

                <div className="grid grid-cols-4 gap-0.5">
                  {op.grid.map((slot, idx) => (
                    <SkyjoCard
                      key={idx}
                      value={slot?.value ?? null}
                      faceUp={slot?.faceUp ?? false}
                      isCleared={slot === null}
                      size="xs"
                    />
                  ))}
                </div>

                <div className="mt-1 flex items-center justify-between text-[9px] font-semibold text-slate-400">
                  <span>{t('total')}: <strong className="text-slate-200">{op.totalScore}</strong></span>
                  {op.id === state.roundCloserId && (
                    <span className="rounded bg-amber-400/20 px-1 text-amber-300 font-bold">
                      {t('closedBy')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Center Table: Deck, Drawn Card, Discard + Contextual Action Panel */}
      <section className="my-2 flex flex-col items-center justify-center gap-2.5 px-3">
        <div className="flex items-center justify-center gap-5 sm:gap-8">
          {/* Draw Pile */}
          <div className="flex flex-col items-center gap-1">
            <SkyjoCard
              value={null}
              faceUp={false}
              size="md"
              selectable={canDraw}
              dimmed={!canDraw && state.turnPhase !== 'choose_source' && isMyTurn}
              onClick={canDraw ? onDrawDeck : undefined}
            />
            <span className="text-[11px] font-bold text-slate-300">
              {t('deck')} ({state.drawPileCount})
            </span>
          </div>

          {/* Drawn Card staging area */}
          {state.drawnCard && (
            <div className="flex flex-col items-center gap-1 rounded-2xl border border-amber-400/40 bg-slate-900/90 px-3 py-2 shadow-xl">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                {t('drawnCard')}
              </span>
              <SkyjoCard
                value={state.drawnCard.value}
                faceUp={state.drawnCard.value !== null}
                size="md"
                highlighted
              />
            </div>
          )}

          {/* Discard Pile */}
          <div className="flex flex-col items-center gap-1">
            <SkyjoCard
              value={state.discardTop}
              faceUp={state.discardTop !== null}
              isCleared={state.discardTop === null}
              size="md"
              selectable={canDraw && state.discardTop !== null}
              dimmed={!canDraw && state.turnPhase !== 'choose_source' && isMyTurn}
              onClick={canDraw && state.discardTop !== null ? onDrawDiscard : undefined}
            />
            <span className="text-[11px] font-bold text-slate-300">
              {t('discard')} ({state.discardCount})
            </span>
          </div>
        </div>

        {/* Dedicated Contextual Action Panel */}
        <div
          className={`w-full max-w-sm rounded-2xl border px-3.5 py-2.5 shadow-lg transition ${
            isMyTurn || needsInitialFlip
              ? 'border-sky-400/50 bg-slate-900/95 shadow-sky-500/10'
              : 'border-slate-800 bg-slate-900/75'
          }`}
        >
          {/* Panel header: step badge + turn title + timer */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {stepLabel && (
                <span className="shrink-0 rounded-md bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-sky-300">
                  {stepLabel}
                </span>
              )}
              <span className="truncate text-xs font-extrabold text-white">
                {state.phase === 'initial_flip'
                  ? needsInitialFlip
                    ? me.faceUpCount === 0
                      ? t('initialFlipRemaining2')
                      : t('initialFlipRemaining1')
                    : t('initialFlipDone')
                  : isMyTurn
                    ? t('yourTurn')
                    : activePlayer
                      ? `${activePlayer.name} · ${getOpponentActivity()}`
                      : ''}
              </span>
            </div>
            {secondsLeft !== null && (
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
                  secondsLeft <= 5
                    ? 'bg-rose-500 text-white'
                    : 'bg-slate-800 text-amber-300'
                }`}
              >
                {secondsLeft}s
              </span>
            )}
          </div>

          {/* Initial flip 2-dot progress */}
          {state.phase === 'initial_flip' && needsInitialFlip && (
            <div className="mt-2 flex items-center gap-1.5">
              {[0, 1].map((dot) => (
                <span
                  key={dot}
                  className={`h-1.5 flex-1 rounded-full transition ${
                    dot < me.faceUpCount ? 'bg-emerald-400' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Step 1: explicit Draw Deck vs Take Discard buttons */}
          {canDraw && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onDrawDeck}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-sky-500/20 hover:bg-sky-400 active:scale-[0.98] transition"
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span>{t('drawDeckAction')}</span>
              </button>
              <button
                type="button"
                disabled={state.discardTop === null}
                onClick={onDrawDiscard}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-400/15 px-3 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/25 active:scale-[0.98] disabled:opacity-40 transition"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {t('takeDiscardAction')}
                  {state.discardTop !== null ? ` (${state.discardTop})` : ''}
                </span>
              </button>
            </div>
          )}

          {/* Step 2: resolve drawn card */}
          {canResolveDrawn && state.drawnCard && (
            <div className="mt-1.5 space-y-2">
              {canDiscardDrawn ? (
                <>
                  <p className="text-[11px] font-medium text-slate-300">
                    {t('swapOrDiscardHint')}
                  </p>
                  <button
                    type="button"
                    onClick={onDiscardDrawn}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-extrabold text-white shadow-md shadow-rose-500/20 hover:bg-rose-400 active:scale-[0.98] transition"
                  >
                    {t('discardAndFlipAction')}
                    {state.drawnCard.value !== null ? ` (${state.drawnCard.value})` : ''}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[11px] font-medium text-slate-300">
                    {t('swapBoardHint')}
                  </p>
                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span>{t('mandatorySwapNotice')}</span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Step 2b: must flip a hidden card */}
          {canMustFlip && (
            <p className="mt-1 text-[11px] font-semibold text-sky-200">
              {t('mustFlipHint')}
            </p>
          )}
        </div>
      </section>

      {/* My Board */}
      <section className="mx-auto w-full max-w-sm px-3">
        <div
          className={`relative rounded-3xl border p-3 shadow-2xl transition ${
            isMyTurn || needsInitialFlip
              ? 'border-sky-400/50 bg-slate-900/90 shadow-sky-500/10'
              : 'border-slate-800 bg-slate-900/75'
          }`}
        >
          {(() => {
            const myReaction = latestReactionFor(me.id);
            return myReaction ? (
              <span
                key={myReaction.timestamp}
                className="animate-reaction-float pointer-events-none absolute -top-2 left-1/2 z-20 text-3xl"
              >
                {myReaction.emoji}
              </span>
            ) : null;
          })()}

          <div className="mb-2.5 flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black text-white">{me.name}</span>
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                {t('you')}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="text-slate-400">
                {t('visible')}: <strong className="text-sky-300">{me.visibleScore}</strong>
              </span>
              <span className="text-slate-400">
                {t('total')}: <strong className="text-white">{me.totalScore}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 justify-items-center">
            {me.grid.map((slot, idx) => (
              <SkyjoCard
                key={idx}
                value={slot?.value ?? null}
                faceUp={slot?.faceUp ?? false}
                isCleared={slot === null}
                size="md"
                selectable={isMyCardSelectable(idx)}
                dimmed={isMyCardDimmed(idx)}
                columnComplete={isColumnCompletion(idx)}
                badgeLabel={t('columnBadge')}
                onClick={isMyCardSelectable(idx) ? () => handleMyCardClick(idx) : undefined}
              />
            ))}
          </div>

          {/* Quick Emoji Reaction Bar */}
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSendReaction(emoji)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-800 bg-slate-950/70 text-base hover:scale-110 hover:border-slate-600 active:scale-95 transition"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Opponent Inspection Modal */}
      {inspected && (
        <OpponentModal
          player={inspected}
          isHost={isHost}
          onClose={() => setInspectedId(null)}
          onReplaceWithBot={() => {
            onReplaceWithBot(inspected.id);
            setInspectedId(null);
          }}
          onKick={() => {
            onKickPlayer(inspected.id);
            setInspectedId(null);
          }}
        />
      )}

      {/* Scoreboard Modal */}
      {showScoreboard && (
        <ScoreboardModal
          state={state}
          onClose={() => setShowScoreboard(false)}
        />
      )}
    </div>
  );
}

function OpponentModal({
  player,
  isHost,
  onClose,
  onReplaceWithBot,
  onKick,
}: {
  player: PublicPlayerState;
  isHost: boolean;
  onClose: () => void;
  onReplaceWithBot: () => void;
  onKick: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t('inspectOpponent')}
            </p>
            <h3 className="flex items-center gap-1.5 text-lg font-black text-white">
              {player.isBot && <Bot className="h-4 w-4 text-indigo-400" />}
              {player.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-300">
          <span>{t('visible')}: <strong className="text-sky-300">{player.visibleScore}</strong></span>
          <span>{t('total')}: <strong className="text-white">{player.totalScore}</strong></span>
        </div>

        <div className="grid grid-cols-4 gap-2 justify-items-center">
          {player.grid.map((slot, idx) => (
            <SkyjoCard
              key={idx}
              value={slot?.value ?? null}
              faceUp={slot?.faceUp ?? false}
              isCleared={slot === null}
              size="sm"
            />
          ))}
        </div>

        {isHost && !player.isBot && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onReplaceWithBot}
              className="flex items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
            >
              <Bot className="h-3.5 w-3.5" />
              {t('replaceWithBot')}
            </button>
            <button
              type="button"
              onClick={onKick}
              className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('kick')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreboardModal({
  state,
  onClose,
}: {
  state: PublicGameState;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const sorted = [...state.players].sort((a, b) => a.totalScore - b.totalScore);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-black text-white">{t('scoreboard')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          {sorted.map((p, i) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm"
            >
              <div className="flex items-center gap-2">
                <span className="w-5 text-xs font-black text-slate-500">#{i + 1}</span>
                <span className="font-bold text-white">{p.name}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">
                  {t('visible')}: <strong className="text-sky-300">{p.visibleScore}</strong>
                </span>
                <span className="font-black text-white">{p.totalScore}</span>
              </div>
            </div>
          ))}
        </div>

        {state.roundHistory.length > 0 && (
          <div className="mt-4 max-h-48 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400">
                  <th className="px-2 py-1 text-left">{t('round')}</th>
                  {state.players.map((p) => (
                    <th key={p.id} className="px-2 py-1 text-right truncate max-w-[60px]">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state.roundHistory.map((rh) => (
                  <tr key={rh.roundNumber} className="border-t border-slate-800/70">
                    <td className="px-2 py-1 font-bold text-slate-300">R{rh.roundNumber}</td>
                    {state.players.map((p) => {
                      const res = rh.results.find((r) => r.playerId === p.id);
                      return (
                        <td
                          key={p.id}
                          className={`px-2 py-1 text-right font-semibold ${
                            res?.doubled ? 'text-rose-400' : 'text-slate-200'
                          }`}
                        >
                          {res ? `${res.finalScore}${res.doubled ? '×2' : ''}` : '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
