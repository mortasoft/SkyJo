import { io, type Socket } from 'socket.io-client';

const PLAYER_ID_KEY = 'skyjo_player_id';
const NICKNAME_KEY = 'skyjo_nickname';
const ROOM_CODE_KEY = 'skyjo_last_room';

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function getOrCreatePlayerId(): string {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = createUuid();
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return createUuid();
  }
}

export function getSavedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(name: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // ignore
  }
}

export function getSavedRoomCode(): string | null {
  try {
    return localStorage.getItem(ROOM_CODE_KEY);
  } catch {
    return null;
  }
}

export function saveRoomCode(code: string | null): void {
  try {
    if (code) {
      localStorage.setItem(ROOM_CODE_KEY, code.toUpperCase());
    } else {
      localStorage.removeItem(ROOM_CODE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getRoomCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    return code ? code.trim().toUpperCase().slice(0, 4) : null;
  } catch {
    return null;
  }
}

export function setRoomCodeInUrl(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code.toUpperCase());
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
    });
  }
  return socketInstance;
}
