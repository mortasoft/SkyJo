import {
  DECK_COMPOSITION,
  GRID_COLS,
  GRID_ROWS,
  GRID_SIZE,
  INITIAL_FLIPS_REQUIRED,
} from './constants.js';
import type {
  CardSlot,
  CardValue,
  GameState,
  PlayerState,
  PublicGameState,
  PublicPlayerState,
  RoomSettings,
  RoundPlayerResult,
} from './types.js';

export type Rng = () => number;

export function createDeck(): CardValue[] {
  const deck: CardValue[] = [];
  for (const entry of DECK_COMPOSITION) {
    for (let i = 0; i < entry.count; i++) {
      deck.push(entry.value);
    }
  }
  return deck;
}

export function shuffleDeck<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...state,
    settings: { ...state.settings },
    players: state.players.map((p) => ({
      ...p,
      grid: p.grid.map((slot) => (slot ? { ...slot } : null)),
    })),
    drawPile: [...state.drawPile],
    discardPile: [...state.discardPile],
    drawnCard: state.drawnCard ? { ...state.drawnCard } : null,
    finalTurnRemaining: [...state.finalTurnRemaining],
    roundHistory: state.roundHistory.map((r) => ({
      ...r,
      results: r.results.map((res) => ({ ...res })),
    })),
    winnerIds: [...state.winnerIds],
    lastClearedColumn: state.lastClearedColumn ? { ...state.lastClearedColumn } : null,
  };
}

export function getColumnIndices(col: number): [number, number, number] {
  return [col, col + GRID_COLS, col + GRID_COLS * 2];
}

export function getFaceUpCount(player: PlayerState): number {
  let count = 0;
  for (const slot of player.grid) {
    if (slot && slot.faceUp) count++;
  }
  return count;
}

export function getRemainingCount(player: PlayerState): number {
  let count = 0;
  for (const slot of player.grid) {
    if (slot) count++;
  }
  return count;
}

export function getVisibleScore(player: PlayerState): number {
  let sum = 0;
  for (const slot of player.grid) {
    if (slot && slot.faceUp) sum += slot.value;
  }
  return sum;
}

export function areAllCardsFaceUp(player: PlayerState): boolean {
  for (const slot of player.grid) {
    if (slot && !slot.faceUp) return false;
  }
  return true;
}

export function getColumnOfSlot(slotIndex: number): number {
  return slotIndex % GRID_COLS;
}

export function startRound(
  baseState: {
    roomCode: string;
    hostId: string;
    settings: RoomSettings;
    players: PlayerState[];
    roundNumber: number;
    roundHistory: GameState['roundHistory'];
    version: number;
  },
  rng: Rng = Math.random
): GameState {
  const deck = shuffleDeck(createDeck(), rng);
  const players: PlayerState[] = baseState.players.map((p) => {
    const grid: (CardSlot | null)[] = [];
    for (let i = 0; i < GRID_SIZE; i++) {
      const value = deck.pop();
      if (value === undefined) {
        throw new Error('Deck exhausted while dealing initial cards');
      }
      grid.push({ value, faceUp: false });
    }
    return {
      ...p,
      grid,
      roundScore: null,
      lastAction: undefined,
    };
  });

  const firstDiscard = deck.pop();
  if (firstDiscard === undefined) {
    throw new Error('Deck exhausted while flipping initial discard');
  }

  return {
    roomCode: baseState.roomCode,
    hostId: baseState.hostId,
    phase: 'initial_flip',
    settings: { ...baseState.settings },
    players,
    roundNumber: baseState.roundNumber,
    drawPile: deck,
    discardPile: [firstDiscard],
    activePlayerIndex: 0,
    turnPhase: 'choose_source',
    drawnCard: null,
    roundCloserId: null,
    finalTurnRemaining: [],
    turnDeadline: null,
    roundHistory: baseState.roundHistory.map((r) => ({
      ...r,
      results: r.results.map((res) => ({ ...res })),
    })),
    winnerIds: [],
    lastClearedColumn: null,
    version: baseState.version + 1,
  };
}

export function clearColumnIfMatching(
  player: PlayerState,
  col: number,
  discardPile: CardValue[]
): CardValue | null {
  const indices = getColumnIndices(col);
  const slots = indices.map((idx) => player.grid[idx]);
  if (slots.some((s) => !s || !s.faceUp)) return null;

  const firstVal = slots[0]!.value;
  if (slots.every((s) => s!.value === firstVal)) {
    for (const idx of indices) {
      player.grid[idx] = null;
      discardPile.push(firstVal);
    }
    return firstVal;
  }
  return null;
}

export function ensureDrawPileHasCards(state: GameState, rng: Rng = Math.random): void {
  if (state.drawPile.length > 0) return;
  if (state.discardPile.length <= 1) return;

  const topDiscard = state.discardPile.pop()!;
  state.drawPile = shuffleDeck(state.discardPile, rng);
  state.discardPile = [topDiscard];
}

function getActivePlayer(state: GameState, playerId: string): PlayerState {
  if (state.phase !== 'playing') {
    throw new Error('Game is not in playing phase');
  }
  const active = state.players[state.activePlayerIndex];
  if (!active || active.id !== playerId) {
    throw new Error('Not your turn');
  }
  return active;
}

function validateSlotIndex(slotIndex: number): void {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= GRID_SIZE) {
    throw new Error('Invalid slot index');
  }
}

export function flipInitialCard(
  input: GameState,
  playerId: string,
  slotIndex: number,
  rng: Rng = Math.random
): GameState {
  if (input.phase !== 'initial_flip') {
    throw new Error('Not in initial flip phase');
  }
  validateSlotIndex(slotIndex);

  const state = cloneGameState(input);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Player not found');
  }
  if (getFaceUpCount(player) >= INITIAL_FLIPS_REQUIRED) {
    throw new Error('You already flipped 2 cards');
  }
  const slot = player.grid[slotIndex];
  if (!slot) {
    throw new Error('Slot is empty');
  }
  if (slot.faceUp) {
    throw new Error('Card is already face up');
  }

  slot.faceUp = true;
  player.lastAction = `flipped:${slotIndex}`;

  const allReady = state.players.every((p) => getFaceUpCount(p) >= INITIAL_FLIPS_REQUIRED);
  if (allReady) {
    let bestScore = -Infinity;
    let candidates: number[] = [];
    state.players.forEach((p, idx) => {
      const score = getVisibleScore(p);
      if (score > bestScore) {
        bestScore = score;
        candidates = [idx];
      } else if (score === bestScore) {
        candidates.push(idx);
      }
    });
    const starterIdx =
      candidates.length === 1
        ? candidates[0]
        : candidates[Math.floor(rng() * candidates.length)];

    state.phase = 'playing';
    state.activePlayerIndex = starterIdx;
    state.turnPhase = 'choose_source';
    state.drawnCard = null;
  }

  state.version++;
  return state;
}

export function drawFromDeck(
  input: GameState,
  playerId: string,
  rng: Rng = Math.random
): GameState {
  const state = cloneGameState(input);
  const player = getActivePlayer(state, playerId);
  if (state.turnPhase !== 'choose_source') {
    throw new Error('Cannot draw from deck right now');
  }

  ensureDrawPileHasCards(state, rng);
  const value = state.drawPile.pop();
  if (value === undefined) {
    throw new Error('No cards left to draw');
  }

  state.drawnCard = { value, from: 'deck' };
  state.turnPhase = 'resolve_drawn';
  player.lastAction = 'draw:deck';
  state.version++;
  return state;
}

export function drawFromDiscard(input: GameState, playerId: string): GameState {
  const state = cloneGameState(input);
  const player = getActivePlayer(state, playerId);
  if (state.turnPhase !== 'choose_source') {
    throw new Error('Cannot draw from discard right now');
  }

  const value = state.discardPile.pop();
  if (value === undefined) {
    throw new Error('Discard pile is empty');
  }

  state.drawnCard = { value, from: 'discard' };
  state.turnPhase = 'resolve_drawn';
  player.lastAction = 'draw:discard';
  state.version++;
  return state;
}

export function swapCard(
  input: GameState,
  playerId: string,
  slotIndex: number
): GameState {
  validateSlotIndex(slotIndex);
  const state = cloneGameState(input);
  const player = getActivePlayer(state, playerId);
  if (state.turnPhase !== 'resolve_drawn' || !state.drawnCard) {
    throw new Error('Must draw a card before swapping');
  }

  const slot = player.grid[slotIndex];
  if (!slot) {
    throw new Error('Cannot swap with a cleared slot');
  }

  const oldValue = slot.value;
  slot.value = state.drawnCard.value;
  slot.faceUp = true;

  state.discardPile.push(oldValue);
  state.drawnCard = null;
  player.lastAction = `swap:${slotIndex}`;

  const col = getColumnOfSlot(slotIndex);
  const clearedVal = clearColumnIfMatching(player, col, state.discardPile);
  if (clearedVal !== null) {
    state.lastClearedColumn = {
      playerId: player.id,
      col,
      value: clearedVal,
      timestamp: Date.now(),
    };
  }

  return advanceTurnAndCheckRoundEnd(state);
}

export function discardDrawnCard(input: GameState, playerId: string): GameState {
  const state = cloneGameState(input);
  const player = getActivePlayer(state, playerId);
  if (state.turnPhase !== 'resolve_drawn' || !state.drawnCard) {
    throw new Error('No drawn card to discard');
  }
  if (state.drawnCard.from !== 'deck') {
    throw new Error('Card taken from discard must be swapped');
  }

  state.discardPile.push(state.drawnCard.value);
  state.drawnCard = null;
  state.turnPhase = 'must_flip';
  player.lastAction = 'discard:drawn';
  state.version++;
  return state;
}

export function flipCardAfterDiscard(
  input: GameState,
  playerId: string,
  slotIndex: number
): GameState {
  validateSlotIndex(slotIndex);
  const state = cloneGameState(input);
  const player = getActivePlayer(state, playerId);
  if (state.turnPhase !== 'must_flip') {
    throw new Error('Not in flip phase');
  }

  const slot = player.grid[slotIndex];
  if (!slot) {
    throw new Error('Slot is empty');
  }
  if (slot.faceUp) {
    throw new Error('Card is already face up');
  }

  slot.faceUp = true;
  player.lastAction = `flip:${slotIndex}`;

  const col = getColumnOfSlot(slotIndex);
  const clearedVal = clearColumnIfMatching(player, col, state.discardPile);
  if (clearedVal !== null) {
    state.lastClearedColumn = {
      playerId: player.id,
      col,
      value: clearedVal,
      timestamp: Date.now(),
    };
  }

  return advanceTurnAndCheckRoundEnd(state);
}

export function finalizeRound(state: GameState): GameState {
  // Reveal all remaining hidden cards and clear any newly formed matching columns
  for (const player of state.players) {
    for (const slot of player.grid) {
      if (slot && !slot.faceUp) {
        slot.faceUp = true;
      }
    }
    for (let col = 0; col < GRID_COLS; col++) {
      clearColumnIfMatching(player, col, state.discardPile);
    }
  }

  const closerId = state.roundCloserId ?? state.players[state.activePlayerIndex]?.id ?? '';
  const rawScores = state.players.map((p) => ({
    player: p,
    rawScore: getVisibleScore(p),
  }));

  const otherScores = rawScores
    .filter((entry) => entry.player.id !== closerId)
    .map((entry) => entry.rawScore);
  const minOtherScore = otherScores.length > 0 ? Math.min(...otherScores) : Infinity;

  const results: RoundPlayerResult[] = rawScores.map(({ player, rawScore }) => {
    const isCloser = player.id === closerId;
    const doubled = isCloser && rawScore > 0 && rawScore >= minOtherScore;
    const finalScore = doubled ? rawScore * 2 : rawScore;
    player.roundScore = finalScore;
    player.totalScore += finalScore;
    return {
      playerId: player.id,
      name: player.name,
      rawScore,
      finalScore,
      doubled,
      totalScore: player.totalScore,
    };
  });

  state.roundHistory.push({
    roundNumber: state.roundNumber,
    closerId,
    results,
  });

  state.drawnCard = null;
  state.turnPhase = 'choose_source';
  state.turnDeadline = null;
  state.finalTurnRemaining = [];

  const someoneReachedTarget = state.players.some(
    (p) => p.totalScore >= state.settings.targetScore
  );

  if (someoneReachedTarget) {
    state.phase = 'game_over';
    const minTotal = Math.min(...state.players.map((p) => p.totalScore));
    state.winnerIds = state.players
      .filter((p) => p.totalScore === minTotal)
      .map((p) => p.id);
  } else {
    state.phase = 'round_end';
    state.winnerIds = [];
  }

  state.version++;
  return state;
}

export function advanceTurnAndCheckRoundEnd(state: GameState): GameState {
  const active = state.players[state.activePlayerIndex];

  if (state.roundCloserId === null) {
    if (areAllCardsFaceUp(active)) {
      state.roundCloserId = active.id;
      state.finalTurnRemaining = state.players
        .filter((p) => p.id !== active.id)
        .map((p) => p.id);
    }
  } else {
    state.finalTurnRemaining = state.finalTurnRemaining.filter((id) => id !== active.id);
    if (state.finalTurnRemaining.length === 0) {
      return finalizeRound(state);
    }
  }

  state.activePlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
  state.turnPhase = 'choose_source';
  state.drawnCard = null;
  state.version++;
  return state;
}

export function sanitizeStateForPlayer(
  state: GameState,
  viewerPlayerId: string
): PublicGameState {
  const activePlayer = state.players[state.activePlayerIndex];
  const isViewerActive = activePlayer?.id === viewerPlayerId;

  const players: PublicPlayerState[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    botDifficulty: p.botDifficulty,
    connected: p.connected,
    grid: p.grid.map((slot) => {
      if (!slot) return null;
      return {
        value: slot.faceUp ? slot.value : null,
        faceUp: slot.faceUp,
      };
    }),
    visibleScore: getVisibleScore(p),
    faceUpCount: getFaceUpCount(p),
    remainingCount: getRemainingCount(p),
    totalScore: p.totalScore,
    roundScore: p.roundScore,
    lastAction: p.lastAction,
  }));

  const drawnCard = state.drawnCard
    ? {
        from: state.drawnCard.from,
        value:
          state.drawnCard.from === 'discard' || isViewerActive
            ? state.drawnCard.value
            : null,
      }
    : null;

  return {
    roomCode: state.roomCode,
    hostId: state.hostId,
    phase: state.phase,
    settings: { ...state.settings },
    players,
    roundNumber: state.roundNumber,
    drawPileCount: state.drawPile.length,
    discardTop:
      state.discardPile.length > 0
        ? state.discardPile[state.discardPile.length - 1]
        : null,
    discardCount: state.discardPile.length,
    activePlayerId: state.phase === 'playing' ? (activePlayer?.id ?? null) : null,
    turnPhase: state.turnPhase,
    drawnCard,
    roundCloserId: state.roundCloserId,
    isFinalRound: state.roundCloserId !== null && state.phase === 'playing',
    turnDeadline: state.turnDeadline,
    roundHistory: state.roundHistory.map((r) => ({
      ...r,
      results: r.results.map((res) => ({ ...res })),
    })),
    winnerIds: [...state.winnerIds],
    lastClearedColumn: state.lastClearedColumn ? { ...state.lastClearedColumn } : null,
    version: state.version,
  };
}

export function getRowIndices(row: number): number[] {
  const result: number[] = [];
  for (let col = 0; col < GRID_COLS; col++) {
    result.push(row * GRID_COLS + col);
  }
  return result;
}

export const BOARD_DIMENSIONS = { cols: GRID_COLS, rows: GRID_ROWS, size: GRID_SIZE };
