import type { CardValue, ReactionEmoji, RoomSettings } from './types.js';

export const GRID_COLS = 4;
export const GRID_ROWS = 3;
export const GRID_SIZE = GRID_COLS * GRID_ROWS; // 12
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const INITIAL_FLIPS_REQUIRED = 2;
export const TOTAL_DECK_SIZE = 150;

export const DECK_COMPOSITION: ReadonlyArray<{ value: CardValue; count: number }> = [
  { value: -2, count: 5 },
  { value: -1, count: 10 },
  { value: 0, count: 15 },
  { value: 1, count: 10 },
  { value: 2, count: 10 },
  { value: 3, count: 10 },
  { value: 4, count: 10 },
  { value: 5, count: 10 },
  { value: 6, count: 10 },
  { value: 7, count: 10 },
  { value: 8, count: 10 },
  { value: 9, count: 10 },
  { value: 10, count: 10 },
  { value: 11, count: 10 },
  { value: 12, count: 10 },
];

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  targetScore: 100,
  turnTimerSeconds: null,
};

export const REACTION_EMOJIS: readonly ReactionEmoji[] = ['👋', '🔥', '😱', '😂', '👏', '💀'];

export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
