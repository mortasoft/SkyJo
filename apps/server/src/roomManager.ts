import {
  DEFAULT_ROOM_SETTINGS,
  INITIAL_FLIPS_REQUIRED,
  MAX_PLAYERS,
  MIN_PLAYERS,
  REACTION_EMOJIS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  chooseDrawSource,
  chooseFlipAfterDiscard,
  chooseInitialFlips,
  chooseResolveAction,
  discardDrawnCard,
  drawFromDeck,
  drawFromDiscard,
  flipCardAfterDiscard,
  flipInitialCard,
  getFaceUpCount,
  sanitizeStateForPlayer,
  startRound,
  swapCard,
  type AckResult,
  type BotDifficulty,
  type GameState,
  type PlayerState,
  type ReactionEmoji,
  type ReactionEvent,
  type RoomSettings,
} from '@skyjo/shared';
import type { Server, Socket } from 'socket.io';

const BOT_NAMES_CASUAL = ['Bot Nova', 'Bot Luna', 'Bot Milo', 'Bot Coco', 'Bot Kai', 'Bot Leo', 'Bot Mia'];
const BOT_NAMES_TACTICAL = ['Bot Orion', 'Bot Vega', 'Bot Atlas', 'Bot Zara', 'Bot Echo', 'Bot Max', 'Bot Aria'];

const BOT_STEP_DELAY_MS = 850;
const HOST_DISCONNECT_GRACE_MS = 15_000;
const INACTIVE_ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

interface RoomRecord {
  state: GameState;
  lastActivity: number;
  socketByPlayerId: Map<string, string>;
  playerBySocketId: Map<string, string>;
  botTimer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  hostGraceTimer: ReturnType<typeof setTimeout> | null;
  botCounter: number;
}

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private socketToRoom = new Map<string, string>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor(private io: Server) {
    this.cleanupInterval = setInterval(() => this.cleanupInactiveRooms(), CLEANUP_INTERVAL_MS);
    this.cleanupInterval.unref?.();
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }

  private clearTimers(room: RoomRecord): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.hostGraceTimer) {
      clearTimeout(room.hostGraceTimer);
      room.hostGraceTimer = null;
    }
  }

  private clearActionTimers(room: RoomRecord): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).slice(-3).toUpperCase()}`;
  }

  private sanitizeName(raw: string): string {
    const trimmed = raw.trim().replace(/\s+/g, ' ');
    return (trimmed || 'Jugador').slice(0, 20);
  }

  private normalizeSettings(partial?: Partial<RoomSettings>, current?: RoomSettings): RoomSettings {
    const base = current ?? DEFAULT_ROOM_SETTINGS;
    let targetScore = base.targetScore;
    if (partial?.targetScore !== undefined && Number.isFinite(partial.targetScore)) {
      targetScore = Math.max(20, Math.min(500, Math.round(partial.targetScore)));
    }
    let turnTimerSeconds = base.turnTimerSeconds;
    if (partial?.turnTimerSeconds !== undefined) {
      if (partial.turnTimerSeconds === null || partial.turnTimerSeconds <= 0) {
        turnTimerSeconds = null;
      } else {
        turnTimerSeconds = Math.max(10, Math.min(120, Math.round(partial.turnTimerSeconds)));
      }
    }
    return { targetScore, turnTimerSeconds };
  }

  private makeBotPlayer(room: RoomRecord, difficulty: BotDifficulty): PlayerState {
    room.botCounter++;
    const pool = difficulty === 'tactical' ? BOT_NAMES_TACTICAL : BOT_NAMES_CASUAL;
    const baseName = pool[(room.botCounter - 1) % pool.length];
    const usedNames = new Set(room.state.players.map((p) => p.name));
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name)) {
      name = `${baseName} ${suffix++}`;
    }

    return {
      id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      isBot: true,
      botDifficulty: difficulty,
      connected: true,
      grid: [],
      totalScore: 0,
      roundScore: null,
    };
  }

  private emitState(room: RoomRecord): void {
    room.lastActivity = Date.now();
    for (const [playerId, socketId] of room.socketByPlayerId.entries()) {
      const targetSocket = this.io.sockets.sockets.get(socketId);
      if (targetSocket) {
        targetSocket.emit('room:state', sanitizeStateForPlayer(room.state, playerId));
      }
    }
  }

  private bindSocket(room: RoomRecord, socket: Socket, playerId: string): void {
    const prevRoomCode = this.socketToRoom.get(socket.id);
    if (prevRoomCode && prevRoomCode !== room.state.roomCode) {
      const prevRoom = this.rooms.get(prevRoomCode);
      if (prevRoom) {
        const prevPlayerId = prevRoom.playerBySocketId.get(socket.id);
        prevRoom.playerBySocketId.delete(socket.id);
        if (prevPlayerId && prevRoom.socketByPlayerId.get(prevPlayerId) === socket.id) {
          prevRoom.socketByPlayerId.delete(prevPlayerId);
        }
      }
      socket.leave(prevRoomCode);
    }

    const existingSocketId = room.socketByPlayerId.get(playerId);
    if (existingSocketId && existingSocketId !== socket.id) {
      room.playerBySocketId.delete(existingSocketId);
      this.socketToRoom.delete(existingSocketId);
    }

    room.socketByPlayerId.set(playerId, socket.id);
    room.playerBySocketId.set(socket.id, playerId);
    this.socketToRoom.set(socket.id, room.state.roomCode);
    socket.join(room.state.roomCode);
  }

  private getRoom(roomCode: string): RoomRecord | undefined {
    return this.rooms.get(roomCode.trim().toUpperCase());
  }

  private transferHostIfNeeded(room: RoomRecord): void {
    const currentHost = room.state.players.find((p) => p.id === room.state.hostId);
    if (currentHost && !currentHost.isBot && currentHost.connected) return;

    const nextHost = room.state.players.find((p) => !p.isBot && p.connected);
    if (nextHost) {
      room.state.hostId = nextHost.id;
      room.state.version++;
    }
  }

  private scheduleAutomation(room: RoomRecord): void {
    this.clearActionTimers(room);
    const { state } = room;

    if (state.phase === 'initial_flip') {
      const pendingBots = state.players.filter(
        (p) => p.isBot && getFaceUpCount(p) < INITIAL_FLIPS_REQUIRED
      );

      if (pendingBots.length > 0) {
        room.botTimer = setTimeout(() => {
          room.botTimer = null;
          if (room.state.phase !== 'initial_flip') return;
          try {
            const bot = room.state.players.find(
              (p) => p.isBot && getFaceUpCount(p) < INITIAL_FLIPS_REQUIRED
            );
            if (!bot) return;
            const flips = chooseInitialFlips(bot);
            if (flips.length > 0) {
              room.state = flipInitialCard(room.state, bot.id, flips[0]);
              this.syncTurnDeadline(room);
              this.emitState(room);
              this.scheduleAutomation(room);
            }
          } catch {
            // Ignore race conditions
          }
        }, 550);
      }

      if (state.settings.turnTimerSeconds && state.turnDeadline) {
        const delay = Math.max(0, state.turnDeadline - Date.now());
        room.turnTimer = setTimeout(() => {
          room.turnTimer = null;
          if (room.state.phase !== 'initial_flip') return;
          try {
            for (const p of room.state.players) {
              const needed = chooseInitialFlips(p);
              for (const slot of needed) {
                if (room.state.phase !== 'initial_flip') break;
                room.state = flipInitialCard(room.state, p.id, slot);
              }
            }
            this.syncTurnDeadline(room);
            this.emitState(room);
            this.scheduleAutomation(room);
          } catch {
            // Ignore
          }
        }, delay);
      }
      return;
    }

    if (state.phase !== 'playing') {
      state.turnDeadline = null;
      return;
    }

    const active = state.players[state.activePlayerIndex];
    if (!active) return;

    if (active.isBot) {
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        this.executeBotStep(room, active.id, active.botDifficulty ?? 'casual');
      }, BOT_STEP_DELAY_MS);
    }

    if (state.settings.turnTimerSeconds && state.turnDeadline && !active.isBot) {
      const delay = Math.max(0, state.turnDeadline - Date.now());
      room.turnTimer = setTimeout(() => {
        room.turnTimer = null;
        if (room.state.phase !== 'playing') return;
        const curr = room.state.players[room.state.activePlayerIndex];
        if (!curr || curr.id !== active.id) return;
        this.executeBotStep(room, curr.id, 'casual');
      }, delay);
    }
  }

  private syncTurnDeadline(room: RoomRecord): void {
    const secs = room.state.settings.turnTimerSeconds;
    if (!secs) {
      room.state.turnDeadline = null;
      return;
    }
    if (room.state.phase === 'initial_flip') {
      if (!room.state.turnDeadline) {
        room.state.turnDeadline = Date.now() + Math.max(secs, 20) * 1000;
      }
      return;
    }
    if (room.state.phase === 'playing') {
      const active = room.state.players[room.state.activePlayerIndex];
      room.state.turnDeadline = active && !active.isBot ? Date.now() + secs * 1000 : null;
      return;
    }
    room.state.turnDeadline = null;
  }

  private executeBotStep(
    room: RoomRecord,
    playerId: string,
    difficulty: BotDifficulty
  ): void {
    if (room.state.phase !== 'playing') return;
    const active = room.state.players[room.state.activePlayerIndex];
    if (!active || active.id !== playerId) return;

    try {
      if (room.state.turnPhase === 'choose_source') {
        const source = chooseDrawSource(room.state, playerId, difficulty);
        room.state =
          source === 'discard'
            ? drawFromDiscard(room.state, playerId)
            : drawFromDeck(room.state, playerId);
      } else if (room.state.turnPhase === 'resolve_drawn') {
        const action = chooseResolveAction(room.state, playerId, difficulty);
        room.state =
          action.type === 'swap'
            ? swapCard(room.state, playerId, action.slotIndex)
            : discardDrawnCard(room.state, playerId);
      } else if (room.state.turnPhase === 'must_flip') {
        const slot = chooseFlipAfterDiscard(room.state, playerId, difficulty);
        room.state = flipCardAfterDiscard(room.state, playerId, slot);
      }

      this.syncTurnDeadline(room);
      this.emitState(room);
      this.scheduleAutomation(room);
    } catch {
      // If something unexpected happened, do not crash the server
    }
  }

  public createRoom(
    socket: Socket,
    playerId: string,
    name: string,
    settings?: Partial<RoomSettings>,
    initialBots?: BotDifficulty[]
  ): AckResult<{ roomCode: string }> {
    const roomCode = this.generateRoomCode();
    const hostPlayer: PlayerState = {
      id: playerId,
      name: this.sanitizeName(name),
      isBot: false,
      connected: true,
      grid: [],
      totalScore: 0,
      roundScore: null,
    };

    const room: RoomRecord = {
      state: {
        roomCode,
        hostId: playerId,
        phase: 'lobby',
        settings: this.normalizeSettings(settings),
        players: [hostPlayer],
        roundNumber: 0,
        drawPile: [],
        discardPile: [],
        activePlayerIndex: 0,
        turnPhase: 'choose_source',
        drawnCard: null,
        roundCloserId: null,
        finalTurnRemaining: [],
        turnDeadline: null,
        roundHistory: [],
        winnerIds: [],
        lastClearedColumn: null,
        version: 1,
      },
      lastActivity: Date.now(),
      socketByPlayerId: new Map(),
      playerBySocketId: new Map(),
      botTimer: null,
      turnTimer: null,
      hostGraceTimer: null,
      botCounter: 0,
    };

    if (initialBots && initialBots.length > 0) {
      for (const diff of initialBots.slice(0, MAX_PLAYERS - 1)) {
        room.state.players.push(this.makeBotPlayer(room, diff));
      }
    }

    this.rooms.set(roomCode, room);
    this.bindSocket(room, socket, playerId);
    this.emitState(room);
    return { ok: true, data: { roomCode } };
  }

  public joinRoom(
    socket: Socket,
    roomCode: string,
    playerId: string,
    name: string
  ): AckResult<{ roomCode: string }> {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'ROOM_NOT_FOUND' };
    }

    const existing = room.state.players.find((p) => p.id === playerId);
    if (existing) {
      existing.connected = true;
      existing.name = this.sanitizeName(name);
      if (room.hostGraceTimer && room.state.hostId === playerId) {
        clearTimeout(room.hostGraceTimer);
        room.hostGraceTimer = null;
      }
      room.state.version++;
      this.bindSocket(room, socket, playerId);
      this.emitState(room);
      return { ok: true, data: { roomCode: room.state.roomCode } };
    }

    if (room.state.phase !== 'lobby') {
      return { ok: false, error: 'GAME_ALREADY_STARTED' };
    }
    if (room.state.players.length >= MAX_PLAYERS) {
      return { ok: false, error: 'ROOM_FULL' };
    }

    room.state.players.push({
      id: playerId,
      name: this.sanitizeName(name),
      isBot: false,
      connected: true,
      grid: [],
      totalScore: 0,
      roundScore: null,
    });
    room.state.version++;
    this.bindSocket(room, socket, playerId);
    this.emitState(room);
    return { ok: true, data: { roomCode: room.state.roomCode } };
  }

  public leaveRoom(socket: Socket, roomCode: string, playerId: string): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: true };

    const idx = room.state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: true };

    room.socketByPlayerId.delete(playerId);
    room.playerBySocketId.delete(socket.id);
    this.socketToRoom.delete(socket.id);
    socket.leave(room.state.roomCode);

    if (room.state.phase === 'lobby') {
      room.state.players.splice(idx, 1);
    } else {
      room.state.players[idx].connected = false;
    }

    const connectedHumans = room.state.players.filter((p) => !p.isBot && p.connected);
    if (connectedHumans.length === 0) {
      this.clearTimers(room);
      this.rooms.delete(room.state.roomCode);
      return { ok: true };
    }

    this.transferHostIfNeeded(room);
    room.state.version++;
    this.emitState(room);
    return { ok: true };
  }

  public handleDisconnect(socket: Socket): void {
    const roomCode = this.socketToRoom.get(socket.id);
    if (!roomCode) return;
    this.socketToRoom.delete(socket.id);

    const room = this.rooms.get(roomCode);
    if (!room) return;

    const playerId = room.playerBySocketId.get(socket.id);
    room.playerBySocketId.delete(socket.id);
    if (!playerId) return;

    if (room.socketByPlayerId.get(playerId) === socket.id) {
      room.socketByPlayerId.delete(playerId);
      const player = room.state.players.find((p) => p.id === playerId);
      if (player) {
        player.connected = false;
        room.state.version++;
        this.emitState(room);

        if (room.state.hostId === playerId) {
          if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
          room.hostGraceTimer = setTimeout(() => {
            room.hostGraceTimer = null;
            this.transferHostIfNeeded(room);
            this.emitState(room);
          }, HOST_DISCONNECT_GRACE_MS);
        }
      }
    }
  }

  public updateSettings(
    roomCode: string,
    playerId: string,
    settings: Partial<RoomSettings>
  ): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
    if (room.state.phase !== 'lobby') return { ok: false, error: 'NOT_IN_LOBBY' };

    room.state.settings = this.normalizeSettings(settings, room.state.settings);
    room.state.version++;
    this.emitState(room);
    return { ok: true };
  }

  public addBot(
    roomCode: string,
    playerId: string,
    difficulty: BotDifficulty
  ): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
    if (room.state.phase !== 'lobby') return { ok: false, error: 'NOT_IN_LOBBY' };
    if (room.state.players.length >= MAX_PLAYERS) return { ok: false, error: 'ROOM_FULL' };

    room.state.players.push(this.makeBotPlayer(room, difficulty));
    room.state.version++;
    this.emitState(room);
    return { ok: true };
  }

  public removePlayer(
    roomCode: string,
    playerId: string,
    targetPlayerId: string
  ): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
    if (targetPlayerId === playerId) return { ok: false, error: 'CANNOT_REMOVE_SELF' };

    const idx = room.state.players.findIndex((p) => p.id === targetPlayerId);
    if (idx === -1) return { ok: false, error: 'PLAYER_NOT_FOUND' };

    const targetSocketId = room.socketByPlayerId.get(targetPlayerId);
    if (targetSocketId) {
      const targetSocket = this.io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.emit('room:kicked', { roomCode: room.state.roomCode });
        targetSocket.leave(room.state.roomCode);
      }
      room.playerBySocketId.delete(targetSocketId);
      this.socketToRoom.delete(targetSocketId);
      room.socketByPlayerId.delete(targetPlayerId);
    }

    if (room.state.phase === 'lobby') {
      room.state.players.splice(idx, 1);
      room.state.version++;
      this.emitState(room);
      return { ok: true };
    }

    // Mid-game: if removing would drop below 2 players, return to lobby
    if (room.state.players.length <= MIN_PLAYERS) {
      this.clearActionTimers(room);
      room.state.players.splice(idx, 1);
      room.state.phase = 'lobby';
      room.state.roundNumber = 0;
      room.state.roundHistory = [];
      room.state.winnerIds = [];
      room.state.version++;
      this.emitState(room);
      return { ok: true };
    }

    // Adjust activePlayerIndex and finalTurnRemaining
    const wasActive = room.state.activePlayerIndex === idx;
    const removedId = room.state.players[idx].id;
    room.state.players.splice(idx, 1);
    room.state.finalTurnRemaining = room.state.finalTurnRemaining.filter((id) => id !== removedId);

    if (idx < room.state.activePlayerIndex) {
      room.state.activePlayerIndex--;
    } else if (wasActive) {
      room.state.activePlayerIndex = room.state.activePlayerIndex % room.state.players.length;
      room.state.turnPhase = 'choose_source';
      room.state.drawnCard = null;
    }

    if (room.state.roundCloserId === removedId) {
      room.state.roundCloserId = null;
      room.state.finalTurnRemaining = [];
    }

    room.state.version++;
    this.syncTurnDeadline(room);
    this.emitState(room);
    this.scheduleAutomation(room);
    return { ok: true };
  }

  public replaceWithBot(
    roomCode: string,
    playerId: string,
    targetPlayerId: string
  ): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };

    const target = room.state.players.find((p) => p.id === targetPlayerId);
    if (!target) return { ok: false, error: 'PLAYER_NOT_FOUND' };
    if (target.isBot) return { ok: true };

    const targetSocketId = room.socketByPlayerId.get(targetPlayerId);
    if (targetSocketId) {
      const targetSocket = this.io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.emit('room:kicked', { roomCode: room.state.roomCode });
        targetSocket.leave(room.state.roomCode);
      }
      room.playerBySocketId.delete(targetSocketId);
      this.socketToRoom.delete(targetSocketId);
      room.socketByPlayerId.delete(targetPlayerId);
    }

    target.isBot = true;
    target.botDifficulty = 'casual';
    target.connected = true;
    if (!target.name.startsWith('Bot ')) {
      target.name = `Bot (${target.name.slice(0, 12)})`;
    }

    room.state.version++;
    this.syncTurnDeadline(room);
    this.emitState(room);
    this.scheduleAutomation(room);
    return { ok: true };
  }

  public startGame(roomCode: string, playerId: string): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
    if (room.state.players.length < MIN_PLAYERS) {
      return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };
    }

    this.clearActionTimers(room);
    const resetPlayers = room.state.players.map((p) => ({
      ...p,
      totalScore: 0,
      roundScore: null,
      grid: [],
      lastAction: undefined,
    }));

    room.state = startRound({
      roomCode: room.state.roomCode,
      hostId: room.state.hostId,
      settings: room.state.settings,
      players: resetPlayers,
      roundNumber: 1,
      roundHistory: [],
      version: room.state.version,
    });

    this.syncTurnDeadline(room);
    this.emitState(room);
    this.scheduleAutomation(room);
    return { ok: true };
  }

  public nextRound(roomCode: string, playerId: string): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
    if (room.state.phase !== 'round_end') return { ok: false, error: 'NOT_ROUND_END' };

    this.clearActionTimers(room);
    room.state = startRound({
      roomCode: room.state.roomCode,
      hostId: room.state.hostId,
      settings: room.state.settings,
      players: room.state.players,
      roundNumber: room.state.roundNumber + 1,
      roundHistory: room.state.roundHistory,
      version: room.state.version,
    });

    this.syncTurnDeadline(room);
    this.emitState(room);
    this.scheduleAutomation(room);
    return { ok: true };
  }

  public returnToLobby(roomCode: string, playerId: string): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (room.state.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };

    this.clearActionTimers(room);
    room.state.phase = 'lobby';
    room.state.roundNumber = 0;
    room.state.drawPile = [];
    room.state.discardPile = [];
    room.state.drawnCard = null;
    room.state.roundCloserId = null;
    room.state.finalTurnRemaining = [];
    room.state.turnDeadline = null;
    room.state.roundHistory = [];
    room.state.winnerIds = [];
    room.state.lastClearedColumn = null;
    for (const p of room.state.players) {
      p.grid = [];
      p.totalScore = 0;
      p.roundScore = null;
      p.lastAction = undefined;
    }
    room.state.version++;
    this.emitState(room);
    return { ok: true };
  }

  private applyGameAction(
    roomCode: string,
    fn: (state: GameState) => GameState
  ): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    try {
      const prevPhase = room.state.phase;
      const prevActive = room.state.activePlayerIndex;
      room.state = fn(room.state);

      if (prevPhase !== room.state.phase || prevActive !== room.state.activePlayerIndex) {
        if (room.state.phase === 'playing') {
          room.state.turnDeadline = room.state.settings.turnTimerSeconds
            ? Date.now() + room.state.settings.turnTimerSeconds * 1000
            : null;
        } else {
          this.syncTurnDeadline(room);
        }
      }

      this.emitState(room);
      this.scheduleAutomation(room);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'ACTION_FAILED',
      };
    }
  }

  public flipInitial(roomCode: string, playerId: string, slotIndex: number): AckResult {
    return this.applyGameAction(roomCode, (s) => flipInitialCard(s, playerId, slotIndex));
  }

  public drawDeck(roomCode: string, playerId: string): AckResult {
    return this.applyGameAction(roomCode, (s) => drawFromDeck(s, playerId));
  }

  public drawDiscard(roomCode: string, playerId: string): AckResult {
    return this.applyGameAction(roomCode, (s) => drawFromDiscard(s, playerId));
  }

  public swap(roomCode: string, playerId: string, slotIndex: number): AckResult {
    return this.applyGameAction(roomCode, (s) => swapCard(s, playerId, slotIndex));
  }

  public discardDrawn(roomCode: string, playerId: string): AckResult {
    return this.applyGameAction(roomCode, (s) => discardDrawnCard(s, playerId));
  }

  public flipAfterDiscard(roomCode: string, playerId: string, slotIndex: number): AckResult {
    return this.applyGameAction(roomCode, (s) => flipCardAfterDiscard(s, playerId, slotIndex));
  }

  public sendReaction(roomCode: string, playerId: string, emoji: ReactionEmoji): AckResult {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (!REACTION_EMOJIS.includes(emoji)) return { ok: false, error: 'INVALID_EMOJI' };
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'PLAYER_NOT_FOUND' };

    const event: ReactionEvent = {
      roomCode: room.state.roomCode,
      playerId,
      playerName: player.name,
      emoji,
      timestamp: Date.now(),
    };
    this.io.to(room.state.roomCode).emit('room:reaction', event);
    return { ok: true };
  }

  private cleanupInactiveRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivity > INACTIVE_ROOM_TTL_MS) {
        this.clearTimers(room);
        this.rooms.delete(code);
      }
    }
  }
}
