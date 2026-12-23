import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  AckResult,
  AddBotPayload,
  CreateRoomPayload,
  JoinRoomPayload,
  RoomActionPayload,
  SendReactionPayload,
  SlotActionPayload,
  TargetPlayerPayload,
  UpdateSettingsPayload,
} from '@skyjo/shared';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? true;

const app = express();
if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'skyjo-server', timestamp: Date.now() });
});

// Serve built web app in production (single-service deploy)
const webDistPath = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(webDistPath)) {
  app.use(express.static(webDistPath));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      next();
      return;
    }
    res.sendFile(path.join(webDistPath, 'index.html'));
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

const roomManager = new RoomManager(io);

function reply<T>(ack: ((res: AckResult<T>) => void) | undefined, res: AckResult<T>): void {
  if (typeof ack === 'function') {
    ack(res);
  }
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload: CreateRoomPayload, ack) => {
    reply(
      ack,
      roomManager.createRoom(
        socket,
        payload.playerId,
        payload.name,
        payload.settings,
        payload.initialBots
      )
    );
  });

  socket.on('room:join', (payload: JoinRoomPayload, ack) => {
    reply(ack, roomManager.joinRoom(socket, payload.roomCode, payload.playerId, payload.name));
  });

  socket.on('room:leave', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.leaveRoom(socket, payload.roomCode, payload.playerId));
  });

  socket.on('room:updateSettings', (payload: UpdateSettingsPayload, ack) => {
    reply(ack, roomManager.updateSettings(payload.roomCode, payload.playerId, payload.settings));
  });

  socket.on('room:addBot', (payload: AddBotPayload, ack) => {
    reply(ack, roomManager.addBot(payload.roomCode, payload.playerId, payload.difficulty));
  });

  socket.on('room:removePlayer', (payload: TargetPlayerPayload, ack) => {
    reply(
      ack,
      roomManager.removePlayer(payload.roomCode, payload.playerId, payload.targetPlayerId)
    );
  });

  socket.on('room:replaceWithBot', (payload: TargetPlayerPayload, ack) => {
    reply(
      ack,
      roomManager.replaceWithBot(payload.roomCode, payload.playerId, payload.targetPlayerId)
    );
  });

  socket.on('room:startGame', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.startGame(payload.roomCode, payload.playerId));
  });

  socket.on('room:nextRound', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.nextRound(payload.roomCode, payload.playerId));
  });

  socket.on('room:playAgain', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.startGame(payload.roomCode, payload.playerId));
  });

  socket.on('room:returnToLobby', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.returnToLobby(payload.roomCode, payload.playerId));
  });

  socket.on('game:flipInitial', (payload: SlotActionPayload, ack) => {
    reply(ack, roomManager.flipInitial(payload.roomCode, payload.playerId, payload.slotIndex));
  });

  socket.on('game:drawDeck', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.drawDeck(payload.roomCode, payload.playerId));
  });

  socket.on('game:drawDiscard', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.drawDiscard(payload.roomCode, payload.playerId));
  });

  socket.on('game:swapCard', (payload: SlotActionPayload, ack) => {
    reply(ack, roomManager.swap(payload.roomCode, payload.playerId, payload.slotIndex));
  });

  socket.on('game:discardDrawn', (payload: RoomActionPayload, ack) => {
    reply(ack, roomManager.discardDrawn(payload.roomCode, payload.playerId));
  });

  socket.on('game:flipCard', (payload: SlotActionPayload, ack) => {
    reply(ack, roomManager.flipAfterDiscard(payload.roomCode, payload.playerId, payload.slotIndex));
  });

  socket.on('room:reaction', (payload: SendReactionPayload, ack) => {
    reply(ack, roomManager.sendReaction(payload.roomCode, payload.playerId, payload.emoji));
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket);
  });
});

server.listen(PORT, () => {
  console.log(`SkyJo server listening on http://localhost:${PORT}`);
});

const shutdown = () => {
  roomManager.dispose();
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
