export type CardValue = -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type BotDifficulty = 'casual' | 'tactical';

export type GamePhase = 'lobby' | 'initial_flip' | 'playing' | 'round_end' | 'game_over';

export type TurnPhase = 'choose_source' | 'resolve_drawn' | 'must_flip';

export type DrawSource = 'deck' | 'discard';

export type ReactionEmoji = '👋' | '🔥' | '😱' | '😂' | '👏' | '💀';

export interface CardSlot {
  value: CardValue;
  faceUp: boolean;
}

export interface PublicCardSlot {
  value: CardValue | null;
  faceUp: boolean;
}

export interface RoomSettings {
  targetScore: number;
  turnTimerSeconds: number | null;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  connected: boolean;
  grid: (CardSlot | null)[];
  totalScore: number;
  roundScore: number | null;
  lastAction?: string;
}

export interface PublicPlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  connected: boolean;
  grid: (PublicCardSlot | null)[];
  visibleScore: number;
  faceUpCount: number;
  remainingCount: number;
  totalScore: number;
  roundScore: number | null;
  lastAction?: string;
}

export interface RoundPlayerResult {
  playerId: string;
  name: string;
  rawScore: number;
  finalScore: number;
  doubled: boolean;
  totalScore: number;
}

export interface RoundSummary {
  roundNumber: number;
  closerId: string;
  results: RoundPlayerResult[];
}

export interface DrawnCardState {
  value: CardValue;
  from: DrawSource;
}

export interface PublicDrawnCardState {
  value: CardValue | null;
  from: DrawSource;
}

export interface LastClearedColumn {
  playerId: string;
  col: number;
  value: CardValue;
  timestamp: number;
}

export interface GameState {
  roomCode: string;
  hostId: string;
  phase: GamePhase;
  settings: RoomSettings;
  players: PlayerState[];
  roundNumber: number;
  drawPile: CardValue[];
  discardPile: CardValue[];
  activePlayerIndex: number;
  turnPhase: TurnPhase;
  drawnCard: DrawnCardState | null;
  roundCloserId: string | null;
  finalTurnRemaining: string[];
  turnDeadline: number | null;
  roundHistory: RoundSummary[];
  winnerIds: string[];
  lastClearedColumn: LastClearedColumn | null;
  version: number;
}

export interface PublicGameState {
  roomCode: string;
  hostId: string;
  phase: GamePhase;
  settings: RoomSettings;
  players: PublicPlayerState[];
  roundNumber: number;
  drawPileCount: number;
  discardTop: CardValue | null;
  discardCount: number;
  activePlayerId: string | null;
  turnPhase: TurnPhase;
  drawnCard: PublicDrawnCardState | null;
  roundCloserId: string | null;
  isFinalRound: boolean;
  turnDeadline: number | null;
  roundHistory: RoundSummary[];
  winnerIds: string[];
  lastClearedColumn: LastClearedColumn | null;
  version: number;
}

export interface AckResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface ReactionEvent {
  roomCode: string;
  playerId: string;
  playerName: string;
  emoji: ReactionEmoji;
  timestamp: number;
}

export interface CreateRoomPayload {
  playerId: string;
  name: string;
  settings?: Partial<RoomSettings>;
  initialBots?: BotDifficulty[];
}

export interface JoinRoomPayload {
  roomCode: string;
  playerId: string;
  name: string;
}

export interface UpdateSettingsPayload {
  roomCode: string;
  playerId: string;
  settings: Partial<RoomSettings>;
}

export interface AddBotPayload {
  roomCode: string;
  playerId: string;
  difficulty: BotDifficulty;
}

export interface TargetPlayerPayload {
  roomCode: string;
  playerId: string;
  targetPlayerId: string;
}

export interface RoomActionPayload {
  roomCode: string;
  playerId: string;
}

export interface SlotActionPayload {
  roomCode: string;
  playerId: string;
  slotIndex: number;
}

export interface SendReactionPayload {
  roomCode: string;
  playerId: string;
  emoji: ReactionEmoji;
}
