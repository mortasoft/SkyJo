import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_SETTINGS,
  GRID_SIZE,
  chooseDrawSource,
  chooseFlipAfterDiscard,
  chooseInitialFlips,
  chooseResolveAction,
  discardDrawnCard,
  drawFromDeck,
  drawFromDiscard,
  flipCardAfterDiscard,
  flipInitialCard,
  startRound,
  swapCard,
  type CardValue,
  type PlayerState,
} from './index.js';

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('SkyJo bots', () => {
  it('tactical bot takes discard card that completes a positive column', () => {
    const rng = createRng(1);
    const players: PlayerState[] = [
      { id: 'b1', name: 'Bot1', isBot: true, botDifficulty: 'tactical', connected: true, grid: [], totalScore: 0, roundScore: null },
      { id: 'b2', name: 'Bot2', isBot: true, botDifficulty: 'casual', connected: true, grid: [], totalScore: 0, roundScore: null },
    ];
    let state = startRound(
      {
        roomCode: 'BOT1',
        hostId: 'b1',
        settings: { ...DEFAULT_ROOM_SETTINGS },
        players,
        roundNumber: 1,
        roundHistory: [],
        version: 0,
      },
      rng
    );

    state.phase = 'playing';
    state.activePlayerIndex = 0;
    state.turnPhase = 'choose_source';
    state.players[0].grid = Array.from({ length: GRID_SIZE }, () => ({ value: 3 as CardValue, faceUp: false }));
    state.players[0].grid[2] = { value: 9, faceUp: true };
    state.players[0].grid[6] = { value: 9, faceUp: true };
    state.discardPile.push(9);

    expect(chooseDrawSource(state, 'b1', 'tactical', rng)).toBe('discard');
    state = drawFromDiscard(state, 'b1');
    const resolve = chooseResolveAction(state, 'b1', 'tactical', rng);
    expect(resolve).toEqual({ type: 'swap', slotIndex: 10 });
  });

  it('tactical bot does NOT intentionally clear a negative column (-2)', () => {
    const rng = createRng(2);
    const players: PlayerState[] = [
      { id: 'b1', name: 'Bot1', isBot: true, botDifficulty: 'tactical', connected: true, grid: [], totalScore: 0, roundScore: null },
      { id: 'b2', name: 'Bot2', isBot: true, botDifficulty: 'casual', connected: true, grid: [], totalScore: 0, roundScore: null },
    ];
    let state = startRound(
      {
        roomCode: 'BOT2',
        hostId: 'b1',
        settings: { ...DEFAULT_ROOM_SETTINGS },
        players,
        roundNumber: 1,
        roundHistory: [],
        version: 0,
      },
      rng
    );

    state.phase = 'playing';
    state.activePlayerIndex = 0;
    state.turnPhase = 'resolve_drawn';
    state.players[0].grid = Array.from({ length: GRID_SIZE }, () => ({ value: 8 as CardValue, faceUp: true }));
    state.players[0].grid[0] = { value: -2, faceUp: true };
    state.players[0].grid[4] = { value: -2, faceUp: true };
    state.players[0].grid[8] = { value: 12, faceUp: true };
    state.drawnCard = { value: -2, from: 'deck' };

    // Wait: replacing a 12 with -2 improves score by 14, which is massive.
    // What if slot 8 is already 0? Clearing -2,-2,-2 would turn -6 into 0 (+6 worse!).
    // With a column-completion blind spot it would always return slot 8; verify it avoids bad clears when possible.
    state.players[0].grid[8] = { value: 0, faceUp: true };
    const resolve = chooseResolveAction(state, 'b1', 'tactical', rng);
    // Should swap the -2 into one of the 8s instead of completing the -2 column
    expect(resolve.type).toBe('swap');
    if (resolve.type === 'swap') {
      expect(resolve.slotIndex).not.toBe(8);
    }
  });

  it('simulates full multi-round games between bots to game_over without errors', () => {
    const rng = createRng(42);
    const players: PlayerState[] = [
      { id: 'b1', name: 'Tactico 1', isBot: true, botDifficulty: 'tactical', connected: true, grid: [], totalScore: 0, roundScore: null },
      { id: 'b2', name: 'Casual 1', isBot: true, botDifficulty: 'casual', connected: true, grid: [], totalScore: 0, roundScore: null },
      { id: 'b3', name: 'Tactico 2', isBot: true, botDifficulty: 'tactical', connected: true, grid: [], totalScore: 0, roundScore: null },
      { id: 'b4', name: 'Casual 2', isBot: true, botDifficulty: 'casual', connected: true, grid: [], totalScore: 0, roundScore: null },
    ];

    let state = startRound(
      {
        roomCode: 'SIM1',
        hostId: 'b1',
        settings: { targetScore: 100, turnTimerSeconds: null },
        players,
        roundNumber: 1,
        roundHistory: [],
        version: 0,
      },
      rng
    );

    let safety = 0;
    while (state.phase !== 'game_over' && safety < 5000) {
      safety++;
      if (state.phase === 'initial_flip') {
        for (const p of state.players) {
          const flips = chooseInitialFlips(p, rng);
          for (const slot of flips) {
            state = flipInitialCard(state, p.id, slot, rng);
          }
        }
      } else if (state.phase === 'playing') {
        const active = state.players[state.activePlayerIndex];
        const diff = active.botDifficulty ?? 'casual';

        if (state.turnPhase === 'choose_source') {
          const source = chooseDrawSource(state, active.id, diff, rng);
          state =
            source === 'discard'
              ? drawFromDiscard(state, active.id)
              : drawFromDeck(state, active.id, rng);
        } else if (state.turnPhase === 'resolve_drawn') {
          const action = chooseResolveAction(state, active.id, diff, rng);
          state =
            action.type === 'swap'
              ? swapCard(state, active.id, action.slotIndex)
              : discardDrawnCard(state, active.id);
        } else if (state.turnPhase === 'must_flip') {
          const slot = chooseFlipAfterDiscard(state, active.id, diff, rng);
          state = flipCardAfterDiscard(state, active.id, slot);
        }
      } else if (state.phase === 'round_end') {
        state = startRound(
          {
            roomCode: state.roomCode,
            hostId: state.hostId,
            settings: state.settings,
            players: state.players,
            roundNumber: state.roundNumber + 1,
            roundHistory: state.roundHistory,
            version: state.version,
          },
          rng
        );
      }
    }

    expect(state.phase).toBe('game_over');
    expect(state.winnerIds.length).toBeGreaterThanOrEqual(1);
    expect(state.roundHistory.length).toBeGreaterThanOrEqual(1);
  });
});
