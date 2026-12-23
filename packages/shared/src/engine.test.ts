import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  GRID_SIZE,
  TOTAL_DECK_SIZE,
  clearColumnIfMatching,
  createDeck,
  discardDrawnCard,
  drawFromDeck,
  drawFromDiscard,
  finalizeRound,
  flipCardAfterDiscard,
  flipInitialCard,
  getFaceUpCount,
  sanitizeStateForPlayer,
  startRound,
  swapCard,
  type CardValue,
  type GameState,
  type PlayerState,
} from './index.js';

function makePlayers(count = 2): PlayerState[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    isBot: false,
    connected: true,
    grid: [],
    totalScore: 0,
    roundScore: null,
  }));
}

function makeStartedState(count = 2, rng = () => 0.42): GameState {
  return startRound(
    {
      roomCode: 'TEST',
      hostId: 'p1',
      settings: { ...DEFAULT_ROOM_SETTINGS },
      players: makePlayers(count),
      roundNumber: 1,
      roundHistory: [],
      version: 0,
    },
    rng
  );
}

describe('SkyJo engine', () => {
  it('creates an official 150-card deck with exact counts', () => {
    const deck = createDeck();
    expect(deck.length).toBe(TOTAL_DECK_SIZE);

    const counts = new Map<CardValue, number>();
    for (const v of deck) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }

    expect(counts.get(-2)).toBe(5);
    expect(counts.get(-1)).toBe(10);
    expect(counts.get(0)).toBe(15);
    for (let v = 1; v <= 12; v++) {
      expect(counts.get(v as CardValue)).toBe(10);
    }
  });

  it('deals 12 hidden cards per player and starts initial_flip phase', () => {
    const state = makeStartedState(3);
    expect(state.phase).toBe('initial_flip');
    expect(state.players.length).toBe(3);
    for (const p of state.players) {
      expect(p.grid.length).toBe(GRID_SIZE);
      expect(getFaceUpCount(p)).toBe(0);
    }
    expect(state.discardPile.length).toBe(1);
    expect(state.drawPile.length).toBe(TOTAL_DECK_SIZE - 3 * GRID_SIZE - 1);
  });

  it('handles simultaneous initial flips and starts with highest visible sum', () => {
    let state = makeStartedState(2);
    // Force known values for deterministic starter selection
    state.players[0].grid[0] = { value: 2, faceUp: false };
    state.players[0].grid[1] = { value: 3, faceUp: false };
    state.players[1].grid[0] = { value: 9, faceUp: false };
    state.players[1].grid[1] = { value: 8, faceUp: false };

    state = flipInitialCard(state, 'p1', 0);
    expect(state.phase).toBe('initial_flip');
    state = flipInitialCard(state, 'p2', 0);
    expect(state.phase).toBe('initial_flip');
    state = flipInitialCard(state, 'p1', 1);
    expect(state.phase).toBe('initial_flip');
    state = flipInitialCard(state, 'p2', 1);

    expect(state.phase).toBe('playing');
    expect(state.activePlayerIndex).toBe(1); // p2 has 17 > 5
    expect(state.turnPhase).toBe('choose_source');
  });

  it('enforces draw-from-discard mandatory swap', () => {
    let state = makeStartedState(2);
    state = flipInitialCard(state, 'p1', 0);
    state = flipInitialCard(state, 'p1', 1);
    state = flipInitialCard(state, 'p2', 0);
    state = flipInitialCard(state, 'p2', 1);

    const activeId = state.players[state.activePlayerIndex].id;
    state = drawFromDiscard(state, activeId);
    expect(state.turnPhase).toBe('resolve_drawn');
    expect(state.drawnCard?.from).toBe('discard');
    expect(() => discardDrawnCard(state, activeId)).toThrow();

    state = swapCard(state, activeId, 2);
    expect(state.turnPhase).toBe('choose_source');
    expect(state.players[(state.activePlayerIndex + 1) % 2].grid[2]?.faceUp).toBe(true);
  });

  it('allows discarding a deck card and requires flipping a hidden card', () => {
    let state = makeStartedState(2);
    state = flipInitialCard(state, 'p1', 0);
    state = flipInitialCard(state, 'p1', 1);
    state = flipInitialCard(state, 'p2', 0);
    state = flipInitialCard(state, 'p2', 1);

    const activeIdx = state.activePlayerIndex;
    const activeId = state.players[activeIdx].id;

    state = drawFromDeck(state, activeId);
    const drawnVal = state.drawnCard!.value;
    state = discardDrawnCard(state, activeId);
    expect(state.turnPhase).toBe('must_flip');
    expect(state.discardPile[state.discardPile.length - 1]).toBe(drawnVal);

    state = flipCardAfterDiscard(state, activeId, 5);
    expect(state.turnPhase).toBe('choose_source');
    expect(state.activePlayerIndex).toBe((activeIdx + 1) % 2);
  });

  it('reshuffles discard pile into draw pile when deck is empty', () => {
    let state = makeStartedState(2);
    state = flipInitialCard(state, 'p1', 0);
    state = flipInitialCard(state, 'p1', 1);
    state = flipInitialCard(state, 'p2', 0);
    state = flipInitialCard(state, 'p2', 1);

    state.drawPile = [];
    state.discardPile = [1, 2, 3, 4, 12];
    const activeId = state.players[state.activePlayerIndex].id;

    state = drawFromDeck(state, activeId, () => 0.1);
    expect(state.drawnCard).not.toBeNull();
    expect(state.discardPile).toEqual([12]);
    expect(state.drawPile.length).toBe(3);
  });

  it('clears a matching vertical column of 3 face-up cards', () => {
    const player = makePlayers(1)[0];
    player.grid = Array.from({ length: GRID_SIZE }, () => ({ value: 1 as CardValue, faceUp: false }));
    player.grid[1] = { value: 7, faceUp: true };
    player.grid[5] = { value: 7, faceUp: true };
    player.grid[9] = { value: 7, faceUp: true };

    const discard: CardValue[] = [];
    const cleared = clearColumnIfMatching(player, 1, discard);
    expect(cleared).toBe(7);
    expect(player.grid[1]).toBeNull();
    expect(player.grid[5]).toBeNull();
    expect(player.grid[9]).toBeNull();
    expect(discard).toEqual([7, 7, 7]);
  });

  it('doubles closer score when tied or higher and positive', () => {
    let state = makeStartedState(2);
    state.phase = 'playing';
    state.roundCloserId = 'p1';
    state.players[0].grid = Array.from({ length: GRID_SIZE }, (_, i) => ({
      value: (i === 0 ? 10 : 0) as CardValue,
      faceUp: true,
    }));
    state.players[1].grid = Array.from({ length: GRID_SIZE }, (_, i) => ({
      value: (i === 0 ? 10 : 0) as CardValue,
      faceUp: true,
    }));

    state = finalizeRound(state);
    const p1 = state.roundHistory[0].results.find((r) => r.playerId === 'p1')!;
    const p2 = state.roundHistory[0].results.find((r) => r.playerId === 'p2')!;
    expect(p1.doubled).toBe(true);
    expect(p1.finalScore).toBe(20);
    expect(p2.doubled).toBe(false);
    expect(p2.finalScore).toBe(10);
  });

  it('does NOT double closer score when strictly lowest or <= 0', () => {
    let state = makeStartedState(2);
    state.phase = 'playing';
    state.roundCloserId = 'p1';
    state.players[0].grid = Array.from({ length: GRID_SIZE }, () => ({
      value: 0 as CardValue,
      faceUp: true,
    }));
    state.players[1].grid = Array.from({ length: GRID_SIZE }, () => ({
      value: -1 as CardValue,
      faceUp: true,
    }));
    // Clear columns would remove -1s if matching, so break columns with mixed values
    state.players[0].grid[0] = { value: -2, faceUp: true };
    state.players[0].grid[1] = { value: 0, faceUp: true };
    state.players[1].grid[0] = { value: -2, faceUp: true };
    state.players[1].grid[1] = { value: -1, faceUp: true };

    state = finalizeRound(state);
    const p1 = state.roundHistory[0].results.find((r) => r.playerId === 'p1')!;
    expect(p1.doubled).toBe(false);
    expect(p1.finalScore).toBe(p1.rawScore);
  });

  it('sanitizes hidden card values and deck-drawn card for non-active viewers', () => {
    let state = makeStartedState(2);
    state = flipInitialCard(state, 'p1', 0);
    state = flipInitialCard(state, 'p1', 1);
    state = flipInitialCard(state, 'p2', 0);
    state = flipInitialCard(state, 'p2', 1);

    const activeIdx = state.activePlayerIndex;
    const activeId = state.players[activeIdx].id;
    const otherId = state.players[(activeIdx + 1) % 2].id;

    state = drawFromDeck(state, activeId);

    const activeView = sanitizeStateForPlayer(state, activeId);
    const otherView = sanitizeStateForPlayer(state, otherId);

    expect(activeView.drawnCard?.value).not.toBeNull();
    expect(otherView.drawnCard?.value).toBeNull();

    for (const p of otherView.players) {
      for (const slot of p.grid) {
        if (slot && !slot.faceUp) {
          expect(slot.value).toBeNull();
        }
      }
    }
  });

  it('ends game when a player reaches targetScore and picks lowest total as winner', () => {
    let state = makeStartedState(2);
    state.settings.targetScore = 50;
    state.players[0].totalScore = 45;
    state.players[1].totalScore = 20;
    state.roundCloserId = 'p2';
    state.phase = 'playing';

    state.players[0].grid = Array.from({ length: GRID_SIZE }, (_, i) => ({
      value: (i < 4 ? 1 : 2) as CardValue,
      faceUp: true,
    }));
    state.players[1].grid = Array.from({ length: GRID_SIZE }, (_, i) => ({
      value: (i < 4 ? 0 : 1) as CardValue,
      faceUp: true,
    }));

    state = finalizeRound(state);
    expect(state.phase).toBe('game_over');
    expect(state.winnerIds).toEqual(['p2']);
  });
});
