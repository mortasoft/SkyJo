import { GRID_COLS, GRID_SIZE, INITIAL_FLIPS_REQUIRED } from './constants.js';
import {
  getColumnIndices,
  getFaceUpCount,
  getVisibleScore,
  type Rng,
} from './engine.js';
import type {
  BotDifficulty,
  CardValue,
  DrawSource,
  GameState,
  PlayerState,
} from './types.js';

// Average expected value of a random card in SkyJo deck:
// (5*-2 + 10*-1 + 15*0 + 10*(1+..+12)) / 150 = (-10 - 10 + 780) / 150 = 5.07
const EXPECTED_HIDDEN_VALUE = 5.07;

export type BotResolveAction =
  | { type: 'swap'; slotIndex: number }
  | { type: 'discard' };

function getHiddenSlotIndices(player: PlayerState): number[] {
  const indices: number[] = [];
  for (let i = 0; i < GRID_SIZE; i++) {
    const slot = player.grid[i];
    if (slot && !slot.faceUp) indices.push(i);
  }
  return indices;
}

function getAllOccupiedSlotIndices(player: PlayerState): number[] {
  const indices: number[] = [];
  for (let i = 0; i < GRID_SIZE; i++) {
    if (player.grid[i]) indices.push(i);
  }
  return indices;
}

/**
 * Returns how many face-up cards in `col` match `value`, excluding `excludeSlot`.
 */
function countMatchingFaceUpInColumn(
  player: PlayerState,
  col: number,
  value: CardValue,
  excludeSlot?: number
): number {
  let count = 0;
  for (const idx of getColumnIndices(col)) {
    if (idx === excludeSlot) continue;
    const slot = player.grid[idx];
    if (slot && slot.faceUp && slot.value === value) {
      count++;
    }
  }
  return count;
}

/**
 * Estimates whether completing a column with `value` improves the score.
 * Clearing a column of 3x `value` removes `3 * value` from the board:
 * - Good if `value > 0`
 * - Neutral if `value === 0`
 * - Bad if `value < 0`
 */
function isBeneficialColumnClear(value: CardValue): boolean {
  return value > 0;
}

function findColumnCompletionSlot(
  player: PlayerState,
  value: CardValue
): number | null {
  if (!isBeneficialColumnClear(value)) return null;

  for (let col = 0; col < GRID_COLS; col++) {
    const indices = getColumnIndices(col);
    const matching = indices.filter((idx) => {
      const s = player.grid[idx];
      return s && s.faceUp && s.value === value;
    });
    if (matching.length === 2) {
      const target = indices.find((idx) => !matching.includes(idx));
      if (target !== undefined && player.grid[target]) {
        return target;
      }
    }
  }
  return null;
}

function getHighestFaceUpSlot(player: PlayerState): { slotIndex: number; value: CardValue } | null {
  let best: { slotIndex: number; value: CardValue } | null = null;
  for (let i = 0; i < GRID_SIZE; i++) {
    const slot = player.grid[i];
    if (slot && slot.faceUp) {
      if (!best || slot.value > best.value) {
        best = { slotIndex: i, value: slot.value };
      }
    }
  }
  return best;
}

export function chooseInitialFlips(
  player: PlayerState,
  rng: Rng = Math.random
): number[] {
  const hidden = getHiddenSlotIndices(player);
  const needed = Math.max(0, INITIAL_FLIPS_REQUIRED - getFaceUpCount(player));
  if (needed === 0 || hidden.length === 0) return [];

  const pool = [...hidden];
  const chosen: number[] = [];
  while (chosen.length < needed && pool.length > 0) {
    const pick = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(pick, 1)[0]);
  }
  return chosen;
}

export function chooseDrawSource(
  state: GameState,
  playerId: string,
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): DrawSource {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 'deck';

  const discardTop =
    state.discardPile.length > 0
      ? state.discardPile[state.discardPile.length - 1]
      : null;

  if (discardTop === null || state.drawPile.length === 0 && state.discardPile.length <= 1) {
    return state.drawPile.length > 0 ? 'deck' : 'discard';
  }

  if (difficulty === 'casual') {
    if (discardTop <= 2) return 'discard';
    const highest = getHighestFaceUpSlot(player);
    if (highest && highest.value - discardTop >= 5 && rng() < 0.7) {
      return 'discard';
    }
    return 'deck';
  }

  // Tactical bot:
  // 1. Always take discard if it completes a positive-value column!
  if (findColumnCompletionSlot(player, discardTop) !== null) {
    return 'discard';
  }

  // 2. Always take very low cards (-2, -1, 0, 1, 2)
  if (discardTop <= 2) {
    return 'discard';
  }

  // 3. Check if discard matches an existing face-up card in a column (setting up a clear)
  if (discardTop > 0 && discardTop <= 6) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (countMatchingFaceUpInColumn(player, col, discardTop) >= 1) {
        return 'discard';
      }
    }
  }

  // 4. Take if it clearly beats our highest face-up card
  const highest = getHighestFaceUpSlot(player);
  if (highest && highest.value - discardTop >= 4) {
    return 'discard';
  }

  // 5. Avoid taking high cards when we can still draw from the deck
  return 'deck';
}

export function chooseResolveAction(
  state: GameState,
  playerId: string,
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): BotResolveAction {
  const player = state.players.find((p) => p.id === playerId);
  const drawn = state.drawnCard;
  if (!player || !drawn) {
    throw new Error('Cannot resolve without player or drawn card');
  }

  const cardVal = drawn.value;
  const mustSwap = drawn.from === 'discard';
  const hidden = getHiddenSlotIndices(player);
  const occupied = getAllOccupiedSlotIndices(player);

  if (occupied.length === 0) {
    return { type: 'discard' };
  }

  // 1. Tactical check: avoid triggering round end if our score would risk x2 penalty
  const isClosingMove = (slotIndex: number): boolean => {
    const slot = player.grid[slotIndex];
    return (
      state.roundCloserId === null &&
      hidden.length === 1 &&
      slot !== null &&
      !slot.faceUp
    );
  };

  const evaluateClosingRisk = (newOwnScore: number): boolean => {
    if (newOwnScore <= 0) return false;
    const minOtherVisible = Math.min(
      ...state.players
        .filter((p) => p.id !== player.id)
        .map((p) => {
          const otherHidden = getHiddenSlotIndices(p).length;
          return getVisibleScore(p) + otherHidden * (EXPECTED_HIDDEN_VALUE - 1.5);
        })
    );
    return newOwnScore >= minOtherVisible;
  };

  if (difficulty === 'casual') {
    const highest = getHighestFaceUpSlot(player);

    // Swap if it clearly lowers a face-up card
    if (highest && cardVal < highest.value - 1) {
      return { type: 'swap', slotIndex: highest.slotIndex };
    }

    // If low card, swap with a random hidden card
    if (cardVal <= 4 && hidden.length > 0) {
      const idx = hidden[Math.floor(rng() * hidden.length)];
      return { type: 'swap', slotIndex: idx };
    }

    if (mustSwap) {
      if (highest && cardVal <= highest.value) {
        return { type: 'swap', slotIndex: highest.slotIndex };
      }
      if (hidden.length > 0) {
        return { type: 'swap', slotIndex: hidden[Math.floor(rng() * hidden.length)] };
      }
      return { type: 'swap', slotIndex: occupied[0] };
    }

    return { type: 'discard' };
  }

  // Tactical bot:
  // 1. If the card completes a positive-value column, take it immediately!
  const completionSlot = findColumnCompletionSlot(player, cardVal);
  if (completionSlot !== null) {
    return { type: 'swap', slotIndex: completionSlot };
  }

  // 2. Score every occupied slot for swapping with `cardVal`
  let bestSlot: number | null = null;
  let bestGain = -Infinity;

  for (const idx of occupied) {
    const slot = player.grid[idx]!;
    const col = idx % GRID_COLS;
    let gain: number;

    if (slot.faceUp) {
      // Avoid breaking a positive pair of 2 matching cards unless cardVal is much lower
      const sameInCol = countMatchingFaceUpInColumn(player, col, slot.value, idx);
      const breakPairPenalty = sameInCol >= 1 && slot.value > 0 ? 3.5 : 0;
      gain = slot.value - cardVal - breakPairPenalty;
    } else {
      // Expected gain of replacing a hidden card with cardVal
      gain = EXPECTED_HIDDEN_VALUE - cardVal;
      if (isClosingMove(idx)) {
        const projected = getVisibleScore(player) + cardVal;
        if (evaluateClosingRisk(projected)) {
          gain -= 8;
        }
      }
    }

    // Bonus for creating a pair in a column (with positive/zero value)
    if (cardVal > 0 && countMatchingFaceUpInColumn(player, col, cardVal, idx) === 1) {
      gain += 2.2;
    }

    // Slight preference to NOT overwrite a negative card with a non-negative card
    if (slot.faceUp && slot.value < 0 && cardVal > slot.value) {
      gain -= 4;
    }

    if (gain > bestGain) {
      bestGain = gain;
      bestSlot = idx;
    }
  }

  if (mustSwap) {
    return { type: 'swap', slotIndex: bestSlot ?? occupied[0] };
  }

  // Only swap if it yields a positive expected improvement
  if (bestSlot !== null && bestGain > 0.2) {
    return { type: 'swap', slotIndex: bestSlot };
  }

  return { type: 'discard' };
}

export function chooseFlipAfterDiscard(
  state: GameState,
  playerId: string,
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Player not found');
  }
  const hidden = getHiddenSlotIndices(player);
  if (hidden.length === 0) {
    throw new Error('No hidden cards left to flip');
  }

  if (difficulty === 'casual' || hidden.length === 1) {
    return hidden[Math.floor(rng() * hidden.length)];
  }

  // Tactical: prefer flipping slots in columns that already have 1 or 2 face-up matching cards
  // so we can discover and clear columns sooner.
  let bestSlot = hidden[0];
  let bestWeight = -Infinity;

  for (const idx of hidden) {
    const col = idx % GRID_COLS;
    const indices = getColumnIndices(col);
    const faceUpVals = indices
      .map((i) => player.grid[i])
      .filter((s): s is NonNullable<typeof s> => Boolean(s && s.faceUp))
      .map((s) => s.value);

    let weight = rng() * 0.5;
    if (faceUpVals.length === 2 && faceUpVals[0] === faceUpVals[1] && faceUpVals[0] > 0) {
      weight += 3;
    } else if (faceUpVals.length === 1 && faceUpVals[0] > 0) {
      weight += 1;
    }

    if (weight > bestWeight) {
      bestWeight = weight;
      bestSlot = idx;
    }
  }

  return bestSlot;
}
