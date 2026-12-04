import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AVATARS,
  PLAYER_COLORS,
  REACTION_EMOJIS,
  WORD_CATEGORIES,
  type ChatMessage,
  type GameMode,
  type GamePhase,
  type HistoryItem,
  type PlayerState,
  type PublicRoomSummary,
  type ReactionBurst,
  type RoomSettings,
  type RoomState,
  type RoundSummary,
  type WordCategoryId,
} from './shared/types.js';
import { normalizePersian, pickRandomWord } from './shared/wordBank.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_PLAYERS_PER_ROOM = 10;

interface ServerPlayer extends PlayerState {
  ws: WebSocket | null;
  reconnectToken: string;
  disconnectTimer: NodeJS.Timeout | null;
  lastChatAt: number;
  lastReactionAt: number;
  lastTypingAt: number;
}

interface ServerClue {
  authorId: string;
  authorName: string;
  clueText: string;
  underlyingWord: string;
  createdAt: number;
  clueExpiresAt: number | null;
  connectorId: string | null;
  connectorName: string | null;
  submittedBy: Map<string, string>;
}

interface ServerRoom {
  code: string;
  settings: RoomSettings;
  roundNumber: number;
  hostId: string;
  secretWord: string;
  revealedLength: number;
  phase: GamePhase;
  currentClue: ServerClue | null;
  countdownEndsAt: number | null;
  countdownTotalMs: number;
  submitEndsAt: number | null;
  clueTimer: NodeJS.Timeout | null;
  countdownTimer: NodeJS.Timeout | null;
  submitTimer: NodeJS.Timeout | null;
  winnerMessage: string;
  lastRoundSummary: RoundSummary | null;
  history: HistoryItem[];
  historySeq: number;
  chatLog: ChatMessage[];
  chatSeq: number;
  players: ServerPlayer[];
  createdAt: number;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  subscribedLobby: boolean;
  isAlive: boolean;
}

const rooms = new Map<string, ServerRoom>();
const clients = new Map<WebSocket, ClientSession>();

function makeId(bytes = 6): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateRoomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function pickAppearance(
  requestedAvatar: unknown,
  requestedColor: unknown,
  room: ServerRoom | null
): { avatar: string; color: string } {
  const usedAvatars = new Set((room?.players || []).map((p) => p.avatar));
  const usedColors = new Set((room?.players || []).map((p) => p.color));

  const choose = (val: unknown, list: readonly string[], used: Set<string>): string => {
    if (typeof val === 'string' && list.includes(val)) return val;
    const free = list.filter((item) => !used.has(item));
    const pool = free.length > 0 ? free : list;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  return {
    avatar: choose(requestedAvatar, AVATARS, usedAvatars),
    color: choose(requestedColor, PLAYER_COLORS, usedColors),
  };
}

function sanitizeMode(val: unknown): GameMode {
  return val === 'blitz' || val === 'category' ? val : 'classic';
}

function sanitizeCategory(val: unknown): WordCategoryId {
  const valid = WORD_CATEGORIES.some((c) => c.id === val);
  return valid ? (val as WordCategoryId) : 'general';
}

function sendRaw(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient closed-socket errors
  }
}

function sendToPlayer(player: ServerPlayer | undefined, payload: unknown): void {
  if (!player) return;
  sendRaw(player.ws, payload);
}

function broadcastEvent(room: ServerRoom, payload: unknown, exceptPlayerId?: string): void {
  const serialized = JSON.stringify(payload);
  for (const player of room.players) {
    if (exceptPlayerId && player.id === exceptPlayerId) continue;
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      try {
        player.ws.send(serialized);
      } catch {
        // Ignore
      }
    }
  }
}

function buildPublicRooms(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (!room.settings.isPublic) continue;
    const activeCount = room.players.filter((p) => !p.disconnected).length;
    if (activeCount === 0) continue;
    const host = room.players.find((p) => p.id === room.hostId) || room.players[0];
    list.push({
      code: room.code,
      title: room.settings.title,
      hostName: host?.name || 'میزبان',
      mode: room.settings.mode,
      category: room.settings.category,
      phase: room.phase,
      playerCount: activeCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      roundNumber: room.roundNumber,
    });
  }
  return list.sort((a, b) => b.playerCount - a.playerCount);
}

function broadcastLobbyRooms(): void {
  const summary = buildPublicRooms();
  const payload = JSON.stringify({ type: 'lobby:rooms', rooms: summary });
  for (const client of clients.values()) {
    if (client.subscribedLobby && !client.roomCode && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(payload);
      } catch {
        // Ignore
      }
    }
  }
}

function buildRoomState(room: ServerRoom): RoomState {
  return {
    code: room.code,
    settings: room.settings,
    roundNumber: room.roundNumber,
    hostId: room.hostId,
    phase: room.phase,
    hasSecret: Boolean(room.secretWord),
    wordLength: room.secretWord ? room.secretWord.length : 0,
    revealedPrefix: room.secretWord ? room.secretWord.slice(0, room.revealedLength) : '',
    revealedWord: room.phase === 'ended' ? room.secretWord : null,
    currentClue: room.currentClue
      ? {
          playerId: room.currentClue.authorId,
          playerName: room.currentClue.authorName,
          clueText: room.currentClue.clueText,
          createdAt: room.currentClue.createdAt,
          clueExpiresAt: room.currentClue.clueExpiresAt,
        }
      : null,
    connectedPlayerId: room.currentClue?.connectorId || null,
    countdownEndsAt: room.countdownEndsAt,
    countdownTotalMs: room.countdownTotalMs,
    submitEndsAt: room.submitEndsAt,
    submittedPlayerIds: room.currentClue ? Array.from(room.currentClue.submittedBy.keys()) : [],
    winnerMessage: room.winnerMessage,
    lastRoundSummary: room.lastRoundSummary,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      photoURL: p.photoURL,
      uid: p.uid,
      score: p.score,
      roundScore: p.roundScore,
      contactsCount: p.contactsCount,
      disconnectsCount: p.disconnectsCount,
      disconnected: p.disconnected,
      inVoice: p.inVoice,
      muted: p.muted,
    })),
    history: room.history,
    serverNow: Date.now(),
  };
}

function broadcastRoomState(room: ServerRoom): void {
  const payload = { type: 'room:state', state: buildRoomState(room) };
  broadcastEvent(room, payload);
}

function addHistory(
  room: ServerRoom,
  author: string,
  text: string,
  kind: HistoryItem['kind'] = 'system'
): void {
  room.history.push({
    id: ++room.historySeq,
    author: String(author).slice(0, 28),
    text: String(text).slice(0, 220),
    kind,
    at: Date.now(),
  });
  if (room.history.length > 70) room.history.shift();
}

function clearRoomTimers(room: ServerRoom): void {
  if (room.clueTimer) {
    clearTimeout(room.clueTimer);
    room.clueTimer = null;
  }
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.submitTimer) {
    clearTimeout(room.submitTimer);
    room.submitTimer = null;
  }
}

function pickNextHostId(room: ServerRoom): string | null {
  const onlinePlayers = room.players.filter((p) => !p.disconnected);
  if (onlinePlayers.length === 0) return null;
  if (!room.settings.autoRotateHost || onlinePlayers.length === 1) {
    return onlinePlayers.some((p) => p.id === room.hostId) ? room.hostId : onlinePlayers[0].id;
  }
  const currentIdx = onlinePlayers.findIndex((p) => p.id === room.hostId);
  const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % onlinePlayers.length : 0;
  return onlinePlayers[nextIdx].id;
}

function finalizeRound(
  room: ServerRoom,
  winnerSide: 'players' | 'host' | 'aborted',
  winnerMessage: string,
  decisivePairIds: string[] = []
): void {
  clearRoomTimers(room);
  room.phase = 'ended';
  room.countdownEndsAt = null;
  room.submitEndsAt = null;
  room.currentClue = null;
  room.revealedLength = room.secretWord ? room.secretWord.length : 0;
  room.winnerMessage = winnerMessage;

  if (winnerSide === 'players') {
    for (const p of room.players) {
      if (p.id === room.hostId) continue;
      const bonus = decisivePairIds.includes(p.id) ? 50 : 20;
      p.score += bonus;
      p.roundScore += bonus;
    }
  } else if (winnerSide === 'host') {
    const host = room.players.find((p) => p.id === room.hostId);
    if (host) {
      host.score += 40;
      host.roundScore += 40;
    }
  }

  const playerStats: RoundSummary['playerStats'] = {};
  for (const p of room.players) {
    const isHost = p.id === room.hostId;
    const won =
      winnerSide === 'aborted'
        ? false
        : (winnerSide === 'host' && isHost) || (winnerSide === 'players' && !isHost);
    playerStats[p.id] = {
      role: isHost ? 'host' : 'player',
      won,
      scoreEarned: Math.min(500, Math.max(0, p.roundScore)),
      contactsCount: p.contactsCount,
      disconnectsCount: p.disconnectsCount,
    };
  }

  const summary: RoundSummary = {
    roundId: `${room.code}_${room.roundNumber}_${Date.now().toString(36)}`,
    roundNumber: room.roundNumber,
    roomCode: room.code,
    mode: room.settings.mode,
    category: room.settings.category,
    secretWord: room.secretWord || '---',
    winnerSide,
    winnerMessage,
    nextHostId: pickNextHostId(room),
    playerStats,
  };

  room.lastRoundSummary = summary;
  addHistory(room, 'میزبان کافه', winnerMessage, 'win');
  broadcastRoomState(room);
  broadcastEvent(room, { type: 'round:summary', summary });
  broadcastLobbyRooms();
}

function startCountdown(room: ServerRoom): void {
  clearRoomTimers(room);
  const totalMs = room.settings.mode === 'blitz' ? 3000 : 5000;
  room.phase = 'countdown';
  room.countdownTotalMs = totalMs;
  room.countdownEndsAt = Date.now() + totalMs;

  const connName = room.currentClue?.connectorName || 'بازیکن';
  addHistory(
    room,
    'کانتکت',
    `${connName} کانتکت زد! ${Math.round(totalMs / 1000)} ثانیه فرصت میزبان برای دیس‌کانکت.`,
    'contact'
  );
  broadcastRoomState(room);

  room.countdownTimer = setTimeout(() => {
    if (room.phase !== 'countdown' || !room.currentClue) return;
    room.phase = 'submit';
    room.countdownEndsAt = null;
    room.submitEndsAt = Date.now() + 25000;
    room.currentClue.submittedBy = new Map();
    addHistory(room, 'تله‌پاتی', 'مهلت تمام شد! دو بازیکن کلمه ذهنشان را همزمان ثبت کنند.', 'system');
    broadcastRoomState(room);

    room.submitTimer = setTimeout(() => {
      if (room.phase === 'submit' && room.currentClue) {
        addHistory(room, 'سیستم', 'مهلت ثبت کلمه تمام شد و این سرنخ لغو گردید.', 'fail');
        room.currentClue = null;
        room.phase = 'clue';
        room.submitEndsAt = null;
        room.submitTimer = null;
        broadcastRoomState(room);
      }
    }, 25000);
  }, totalMs);
}

function removePlayerPermanently(room: ServerRoom, playerId: string, reasonText: string): void {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return;

  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }

  if (room.currentClue) {
    if (room.currentClue.authorId === playerId || room.currentClue.connectorId === playerId) {
      clearRoomTimers(room);
      room.currentClue = null;
      room.countdownEndsAt = null;
      room.submitEndsAt = null;
      if (room.phase !== 'setup' && room.phase !== 'ended') {
        room.phase = 'clue';
      }
      addHistory(room, 'سیستم', 'یکی از طرفین سرنخ اتاق را ترک کرد؛ سرنخ لغو شد.', 'fail');
    }
  }

  const wasHost = room.hostId === playerId;
  room.players = room.players.filter((p) => p.id !== playerId);

  if (room.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    broadcastLobbyRooms();
    return;
  }

  addHistory(room, 'سیستم', `${player.name} ${reasonText}`, 'system');

  if (wasHost) {
    const onlineNext = room.players.find((p) => !p.disconnected) || room.players[0];
    room.hostId = onlineNext.id;
    clearRoomTimers(room);
    room.currentClue = null;
    room.countdownEndsAt = null;
    room.submitEndsAt = null;
    room.secretWord = '';
    room.revealedLength = 0;
    room.phase = 'setup';
    addHistory(room, 'میزبان جدید', `${onlineNext.name} میزبان جدید اتاق شد.`, 'system');
  }

  broadcastRoomState(room);
  broadcastLobbyRooms();
}

function handleClientLeave(client: ClientSession, connectionLost: boolean): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  const player = room.players.find((p) => p.id === client.id);
  if (!player) return;

  // Guard against stale socket closing after fast reconnect
  if (player.ws && player.ws !== client.ws) return;

  if (!connectionLost) {
    removePlayerPermanently(room, player.id, 'میز را ترک کرد.');
    return;
  }

  // Graceful seat preservation on network drop (45s for host, 35s for players)
  player.disconnected = true;
  player.ws = null;
  player.inVoice = false;

  const graceMs = room.hostId === player.id ? 45000 : 35000;
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);

  addHistory(room, 'اتصال', `${player.name} موقتاً قطع شد؛ در انتظار بازگشت...`, 'system');
  broadcastRoomState(room);
  broadcastLobbyRooms();

  player.disconnectTimer = setTimeout(() => {
    if (player.disconnected) {
      removePlayerPermanently(room, player.id, 'به دلیل قطعی طولانی از میز خارج شد.');
    }
  }, graceMs);
}

function handleMessage(client: ClientSession, msg: Record<string, unknown>): void {
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    return sendRaw(client.ws, { type: 'error', message: 'پیام نامعتبر است.' });
  }

  // Ultra-fast RTT ping/pong
  if (msg.type === 'ping') {
    return sendRaw(client.ws, {
      type: 'pong',
      clientTime: typeof msg.clientTime === 'number' ? msg.clientTime : Date.now(),
      serverNow: Date.now(),
    });
  }

  // Lobby public rooms subscription
  if (msg.type === 'lobby:subscribe') {
    client.subscribedLobby = true;
    return sendRaw(client.ws, { type: 'lobby:rooms', rooms: buildPublicRooms() });
  }

  // Create room
  if (msg.type === 'room:create') {
    if (client.roomCode) handleClientLeave(client, false);

    const name = String(msg.name ?? '').trim().slice(0, 18) || 'میزبان';
    const mode = sanitizeMode(msg.mode);
    const category = sanitizeCategory(msg.category);
    const isPublic = msg.isPublic !== false;
    const autoRotateHost = msg.autoRotateHost !== false;
    const rawTitle = String(msg.title ?? '').trim().slice(0, 32);
    const title = rawTitle || `میز ${name}`;
    const photoURL = typeof msg.photoURL === 'string' ? msg.photoURL.slice(0, 512) : '';
    const uid = typeof msg.uid === 'string' ? msg.uid.slice(0, 128) : null;

    const code = generateRoomCode();
    const { avatar, color } = pickAppearance(msg.avatar, msg.color, null);
    const reconnectToken = makeId(12);

    const hostPlayer: ServerPlayer = {
      id: client.id,
      name,
      avatar,
      color,
      photoURL,
      uid,
      score: 0,
      roundScore: 0,
      contactsCount: 0,
      disconnectsCount: 0,
      disconnected: false,
      inVoice: false,
      muted: false,
      ws: client.ws,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
      lastReactionAt: 0,
      lastTypingAt: 0,
    };

    const room: ServerRoom = {
      code,
      settings: { title, isPublic, mode, category, autoRotateHost },
      roundNumber: 1,
      hostId: hostPlayer.id,
      secretWord: '',
      revealedLength: 0,
      phase: 'setup',
      currentClue: null,
      countdownEndsAt: null,
      countdownTotalMs: mode === 'blitz' ? 3000 : 5000,
      submitEndsAt: null,
      clueTimer: null,
      countdownTimer: null,
      submitTimer: null,
      winnerMessage: '',
      lastRoundSummary: null,
      history: [],
      historySeq: 0,
      chatLog: [],
      chatSeq: 0,
      players: [hostPlayer],
      createdAt: Date.now(),
    };

    rooms.set(code, room);
    client.roomCode = code;
    addHistory(room, 'میزبان کافه', `اتاق «${title}» ساخته شد.`, 'system');

    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: hostPlayer.id,
      roomCode: code,
      reconnectToken,
      chatLog: room.chatLog,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Join room
  if (msg.type === 'room:join') {
    const code = String(msg.roomCode ?? '').trim().toUpperCase().slice(0, 4);
    const room = rooms.get(code);
    if (!room) {
      return sendRaw(client.ws, { type: 'error', message: 'اتاقی با این کد پیدا نشد.' });
    }
    if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
      return sendRaw(client.ws, { type: 'error', message: 'ظرفیت این میز تکمیل شده است.' });
    }

    if (client.roomCode) handleClientLeave(client, false);

    const name = String(msg.name ?? '').trim().slice(0, 18) || 'مهمان';
    const photoURL = typeof msg.photoURL === 'string' ? msg.photoURL.slice(0, 512) : '';
    const uid = typeof msg.uid === 'string' ? msg.uid.slice(0, 128) : null;
    const { avatar, color } = pickAppearance(msg.avatar, msg.color, room);
    const reconnectToken = makeId(12);

    const player: ServerPlayer = {
      id: client.id,
      name,
      avatar,
      color,
      photoURL,
      uid,
      score: 0,
      roundScore: 0,
      contactsCount: 0,
      disconnectsCount: 0,
      disconnected: false,
      inVoice: false,
      muted: false,
      ws: client.ws,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: 0,
      lastReactionAt: 0,
      lastTypingAt: 0,
    };

    room.players.push(player);
    client.roomCode = code;
    addHistory(room, 'ورود', `${player.name} پشت میز نشست.`, 'system');

    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: player.id,
      roomCode: code,
      reconnectToken,
      chatLog: room.chatLog,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Seamless Rejoin with Reconnect Token
  if (msg.type === 'room:rejoin') {
    const code = String(msg.roomCode ?? '').trim().toUpperCase().slice(0, 4);
    const token = String(msg.reconnectToken ?? '');
    const room = rooms.get(code);
    if (!room) {
      return sendRaw(client.ws, { type: 'room:rejoin_failed', message: 'اتاق منقضی شده است.' });
    }

    const existingPlayer = room.players.find((p) => p.reconnectToken === token && token.length > 0);
    if (!existingPlayer) {
      return sendRaw(client.ws, { type: 'room:rejoin_failed', message: 'نشست قبلی پیدا نشد.' });
    }

    if (existingPlayer.disconnectTimer) {
      clearTimeout(existingPlayer.disconnectTimer);
      existingPlayer.disconnectTimer = null;
    }

    existingPlayer.ws = client.ws;
    existingPlayer.disconnected = false;
    client.id = existingPlayer.id;
    client.roomCode = code;

    addHistory(room, 'اتصال', `${existingPlayer.name} دوباره وصل شد.`, 'system');
    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: existingPlayer.id,
      roomCode: code,
      reconnectToken: existingPlayer.reconnectToken,
      chatLog: room.chatLog,
      rejoined: true,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  if (msg.type === 'room:leave') {
    handleClientLeave(client, false);
    sendRaw(client.ws, { type: 'room:left' });
    return;
  }

  // All following actions require being inside an active room
  if (!client.roomCode) {
    return sendRaw(client.ws, { type: 'error', message: 'در هیچ اتاقی حضور ندارید.' });
  }
  const room = rooms.get(client.roomCode);
  if (!room) {
    client.roomCode = null;
    return sendRaw(client.ws, { type: 'error', message: 'اتاق پیدا نشد.' });
  }

  const me = room.players.find((p) => p.id === client.id);
  if (!me) {
    return sendRaw(client.ws, { type: 'error', message: 'بازیکن در اتاق یافت نشد.' });
  }

  const isHost = room.hostId === me.id;

  // Lightweight Delta Chat Message
  if (msg.type === 'chat:send') {
    const text = String(msg.text ?? '').trim();
    if (!text) return;
    if (text.length > 240) {
      return sendToPlayer(me, { type: 'error', message: 'پیام حداکثر ۲۴۰ کاراکتر است.' });
    }
    const now = Date.now();
    if (now - me.lastChatAt < 500) {
      return sendToPlayer(me, { type: 'error', message: 'کمی آهسته‌تر پیام بفرستید.' });
    }
    me.lastChatAt = now;

    let replyTo: ChatMessage['replyTo'] = null;
    if (typeof msg.replyToId === 'number') {
      const target = room.chatLog.find((c) => c.id === msg.replyToId);
      if (target) {
        replyTo = {
          id: target.id,
          name: target.name,
          text: target.text.slice(0, 70),
        };
      }
    }

    const message: ChatMessage = {
      id: ++room.chatSeq,
      playerId: me.id,
      name: me.name,
      avatar: me.avatar,
      color: me.color,
      text,
      at: now,
      replyTo,
    };

    room.chatLog.push(message);
    if (room.chatLog.length > 180) room.chatLog.shift();

    // Delta event: send ONLY the new chat message!
    broadcastEvent(room, { type: 'chat:new', message });
    return;
  }

  // Typing indicator (lightweight ephemeral broadcast)
  if (msg.type === 'chat:typing') {
    const now = Date.now();
    if (msg.isTyping && now - me.lastTypingAt < 1200) return;
    me.lastTypingAt = now;
    broadcastEvent(
      room,
      { type: 'chat:typing', playerId: me.id, name: me.name, isTyping: Boolean(msg.isTyping) },
      me.id
    );
    return;
  }

  // 3D Floating Table Reaction
  if (msg.type === 'reaction:send') {
    const emoji = String(msg.emoji ?? '');
    if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
    const now = Date.now();
    if (now - me.lastReactionAt < 700) return;
    me.lastReactionAt = now;

    const burst: ReactionBurst = {
      id: makeId(4),
      playerId: me.id,
      playerName: me.name,
      emoji,
      color: me.color,
      at: now,
    };
    broadcastEvent(room, { type: 'reaction:burst', reaction: burst });
    return;
  }

  // Voice Chat state & WebRTC Signaling
  if (msg.type === 'voice:state') {
    me.inVoice = Boolean(msg.inVoice);
    me.muted = Boolean(msg.muted);
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'voice:signal') {
    const targetId = String(msg.to ?? '');
    const target = room.players.find((p) => p.id === targetId);
    if (!target) return;
    sendToPlayer(target, { type: 'voice:signal', from: me.id, signal: msg.signal });
    return;
  }

  // Host requests a random Persian word suggestion from selected category
  if (msg.type === 'room:suggest_word') {
    if (!isHost) return;
    const suggestion = pickRandomWord(room.settings.category);
    sendToPlayer(me, { type: 'room:word_suggestion', word: suggestion });
    return;
  }

  // Host updates room settings during setup
  if (msg.type === 'room:update_settings') {
    if (!isHost || room.phase !== 'setup') return;
    room.settings = {
      ...room.settings,
      mode: sanitizeMode(msg.mode ?? room.settings.mode),
      category: sanitizeCategory(msg.category ?? room.settings.category),
      autoRotateHost:
        typeof msg.autoRotateHost === 'boolean' ? msg.autoRotateHost : room.settings.autoRotateHost,
      isPublic: typeof msg.isPublic === 'boolean' ? msg.isPublic : room.settings.isPublic,
    };
    room.countdownTotalMs = room.settings.mode === 'blitz' ? 3000 : 5000;
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Host sets secret word
  if (msg.type === 'room:set_secret') {
    if (!isHost) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند کلمه مخفی ثبت کند.' });
    }
    if (room.phase !== 'setup') {
      return sendToPlayer(me, { type: 'error', message: 'کلمه فقط در مرحله آماده‌سازی ثبت می‌شود.' });
    }
    const word = String(msg.secret ?? '').trim().slice(0, 40);
    if (normalizePersian(word).length < 2) {
      return sendToPlayer(me, { type: 'error', message: 'کلمه مخفی باید حداقل ۲ حرف باشد.' });
    }
    room.secretWord = word;
    room.revealedLength = 1;
    broadcastRoomState(room);
    return;
  }

  // Host starts the round
  if (msg.type === 'room:start') {
    if (!isHost) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند مسابقه را شروع کند.' });
    }
    if (!room.secretWord) {
      return sendToPlayer(me, { type: 'error', message: 'ابتدا کلمه مخفی را ثبت کنید.' });
    }
    room.phase = 'clue';
    room.currentClue = null;
    room.lastRoundSummary = null;
    for (const p of room.players) {
      p.roundScore = 0;
      p.contactsCount = 0;
      p.disconnectsCount = 0;
    }
    addHistory(room, 'شروع راند', `راند ${room.roundNumber} آغاز شد! حرف اول: «${room.secretWord[0]}»`, 'system');
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Player posts a clue
  if (msg.type === 'room:post_clue') {
    if (isHost) {
      return sendToPlayer(me, { type: 'error', message: 'میزبان نمی‌تواند سرنخ ارسال کند.' });
    }
    if (room.phase !== 'clue') {
      return sendToPlayer(me, { type: 'error', message: 'الان زمان ارسال سرنخ نیست.' });
    }
    if (room.currentClue) {
      return sendToPlayer(me, { type: 'error', message: 'یک سرنخ فعال روی میز وجود دارد.' });
    }

    const clueText = String(msg.clue ?? '').trim().slice(0, 180);
    const underlyingWord = String(msg.word ?? '').trim().slice(0, 40);
    if (!clueText || !underlyingWord) {
      return sendToPlayer(me, { type: 'error', message: 'هم راهنمایی و هم کلمه ذهنی الزامی است.' });
    }

    const revealedPrefix = room.secretWord.slice(0, room.revealedLength);
    if (!normalizePersian(underlyingWord).startsWith(normalizePersian(revealedPrefix))) {
      return sendToPlayer(me, {
        type: 'error',
        message: `کلمه ذهنی شما باید با «${revealedPrefix}» شروع شود.`,
      });
    }

    clearRoomTimers(room);
    const now = Date.now();
    const blitzClueMs = room.settings.mode === 'blitz' ? 35000 : null;
    room.currentClue = {
      authorId: me.id,
      authorName: me.name,
      clueText,
      underlyingWord,
      createdAt: now,
      clueExpiresAt: blitzClueMs ? now + blitzClueMs : null,
      connectorId: null,
      connectorName: null,
      submittedBy: new Map(),
    };

    if (blitzClueMs) {
      room.clueTimer = setTimeout(() => {
        if (room.phase === 'clue' && room.currentClue && !room.currentClue.connectorId) {
          addHistory(room, 'زمان بلیتز', 'مهلت کانتکت این سرنخ تمام شد و سرنخ سوخت.', 'fail');
          room.currentClue = null;
          broadcastRoomState(room);
        }
      }, blitzClueMs);
    }

    addHistory(room, me.name, `سرنخ: «${clueText}»`, 'clue');
    broadcastRoomState(room);
    return;
  }

  // Player hits Contact!
  if (msg.type === 'room:connect') {
    if (isHost) {
      return sendToPlayer(me, { type: 'error', message: 'میزبان نمی‌تواند کانتکت بزند.' });
    }
    if (room.phase !== 'clue' || !room.currentClue) {
      return sendToPlayer(me, { type: 'error', message: 'سرنخ فعالی برای کانتکت وجود ندارد.' });
    }
    if (room.currentClue.authorId === me.id) {
      return sendToPlayer(me, { type: 'error', message: 'طراح سرنخ نمی‌تواند روی سرنخ خودش کانتکت بزند.' });
    }

    room.currentClue.connectorId = me.id;
    room.currentClue.connectorName = me.name;
    startCountdown(room);
    return;
  }

  // Host attempts Disconnect guess
  if (msg.type === 'room:disconnect_guess') {
    if (!isHost) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند دیس‌کانکت کند.' });
    }
    if (!['clue', 'countdown'].includes(room.phase) || !room.currentClue) {
      return sendToPlayer(me, { type: 'error', message: 'در این لحظه امکان دیس‌کانکت نیست.' });
    }

    const guess = String(msg.guess ?? '').trim().slice(0, 40);
    if (!guess) return;

    const normGuess = normalizePersian(guess);
    const normTarget = normalizePersian(room.currentClue.underlyingWord);
    const normSecret = normalizePersian(room.secretWord);

    if (normGuess === normSecret && normTarget === normSecret) {
      me.score += 15;
      me.roundScore += 15;
      me.disconnectsCount += 1;
      finalizeRound(room, 'host', `میزبان کلمه «${room.secretWord}» را دیس‌کانکت کرد و برنده راند شد!`);
      return;
    }

    if (normGuess === normTarget) {
      clearRoomTimers(room);
      room.countdownEndsAt = null;
      me.score += 15;
      me.roundScore += 15;
      me.disconnectsCount += 1;
      addHistory(room, 'دیس‌کانکت', `میزبان «${guess}» را درست حدس زد (+۱۵ امتیاز) — سرنخ سوخت!`, 'disconnect');
      room.currentClue = null;
      room.phase = 'clue';
      broadcastRoomState(room);
      return;
    }

    addHistory(room, 'تلاش میزبان', `حدس «${guess}» اشتباه بود!`, 'fail');
    broadcastRoomState(room);
    return;
  }

  // Blind simultaneous submission by author & connector
  if (msg.type === 'room:submit_word') {
    if (room.phase !== 'submit' || !room.currentClue) {
      return sendToPlayer(me, { type: 'error', message: 'الان زمان ثبت کلمه نهایی نیست.' });
    }

    const clue = room.currentClue;
    if (me.id !== clue.authorId && me.id !== clue.connectorId) {
      return sendToPlayer(me, { type: 'error', message: 'فقط طراح سرنخ و کانتکت‌زننده کلمه را ثبت می‌کنند.' });
    }

    const word = String(msg.word ?? '').trim().slice(0, 40);
    if (!word) {
      return sendToPlayer(me, { type: 'error', message: 'کلمه خود را وارد کنید.' });
    }

    const prefix = normalizePersian(room.secretWord.slice(0, room.revealedLength));
    if (!normalizePersian(word).startsWith(prefix)) {
      return sendToPlayer(me, {
        type: 'error',
        message: `کلمه باید با «${room.secretWord.slice(0, room.revealedLength)}» شروع شود.`,
      });
    }

    if (me.id === clue.authorId && normalizePersian(word) !== normalizePersian(clue.underlyingWord)) {
      return sendToPlayer(me, {
        type: 'error',
        message: 'باید همان کلمه‌ای که هنگام ارسال سرنخ نوشتید را ثبت کنید.',
      });
    }

    clue.submittedBy.set(me.id, word);
    const authorWord = clue.submittedBy.get(clue.authorId);
    const connectorWord = clue.connectorId ? clue.submittedBy.get(clue.connectorId) : undefined;

    if (authorWord && connectorWord) {
      clearRoomTimers(room);
      room.submitEndsAt = null;
      const authorPlayer = room.players.find((p) => p.id === clue.authorId);
      const connectorPlayer = room.players.find((p) => p.id === clue.connectorId);

      if (normalizePersian(authorWord) === normalizePersian(connectorWord)) {
        if (authorPlayer) {
          authorPlayer.score += 20;
          authorPlayer.roundScore += 20;
          authorPlayer.contactsCount += 1;
        }
        if (connectorPlayer) {
          connectorPlayer.score += 20;
          connectorPlayer.roundScore += 20;
          connectorPlayer.contactsCount += 1;
        }

        const exactSecret = normalizePersian(authorWord) === normalizePersian(room.secretWord);
        if (exactSecret) {
          room.revealedLength = room.secretWord.length;
        } else {
          room.revealedLength = Math.min(room.revealedLength + 1, room.secretWord.length);
        }

        const allRevealed = exactSecret || room.revealedLength >= room.secretWord.length;
        addHistory(
          room,
          'تله‌پاتی موفق',
          `هر دو گفتند «${authorWord}» (+۲۰ امتیاز)! حروف فاش‌شده: «${room.secretWord.slice(0, room.revealedLength)}»`,
          'success'
        );

        if (allRevealed) {
          finalizeRound(
            room,
            'players',
            `کلمه مخفی «${room.secretWord}» کشف شد! بازیکنان پیروز راند ${room.roundNumber} شدند.`,
            [clue.authorId, clue.connectorId || '']
          );
          return;
        }

        room.currentClue = null;
        room.phase = 'clue';
        broadcastRoomState(room);
      } else {
        addHistory(
          room,
          'عدم تطابق',
          `کلمات متفاوت بود (${clue.authorName}: «${authorWord}» | ${clue.connectorName}: «${connectorWord}»)`,
          'fail'
        );
        room.currentClue = null;
        room.phase = 'clue';
        broadcastRoomState(room);
      }
    } else {
      // Broadcast updated submittedPlayerIds so partner knows waiting status
      broadcastRoomState(room);
    }
    return;
  }

  // Next round (with automatic host rotation!)
  if (msg.type === 'room:next_round') {
    const canAdvance = isHost || (room.phase === 'ended' && room.lastRoundSummary?.nextHostId === me.id);
    if (!canAdvance) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند راند جدید را شروع کند.' });
    }

    clearRoomTimers(room);
    const nextHost = pickNextHostId(room);
    if (nextHost && nextHost !== room.hostId) {
      room.hostId = nextHost;
      const newHostName = room.players.find((p) => p.id === nextHost)?.name || 'بازیکن';
      addHistory(room, 'چرخش میزبان', `نوبت میزبانی به ${newHostName} رسید.`, 'system');
    }

    room.roundNumber += 1;
    room.phase = 'setup';
    room.secretWord = '';
    room.revealedLength = 0;
    room.currentClue = null;
    room.countdownEndsAt = null;
    room.submitEndsAt = null;
    room.winnerMessage = '';
    room.lastRoundSummary = null;
    for (const p of room.players) {
      p.roundScore = 0;
      p.contactsCount = 0;
      p.disconnectsCount = 0;
    }

    addHistory(room, 'راند جدید', `آماده‌سازی راند ${room.roundNumber}...`, 'system');
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Host ends round early
  if (msg.type === 'room:end_game') {
    if (!isHost) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند راند را پایان دهد.' });
    }
    finalizeRound(room, 'aborted', 'این راند توسط میزبان به پایان رسید.');
    return;
  }

  sendToPlayer(me, { type: 'error', message: 'دستور ناشناخته.' });
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      players: clients.size,
      serverNow: Date.now(),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: buildPublicRooms() });
  });

  const server = http.createServer(app);

  // Attach WebSocket server on same port 3000 with low-latency config
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024,
    perMessageDeflate: false,
  });

  wss.on('connection', (ws) => {
    const client: ClientSession = {
      id: makeId(6),
      ws,
      roomCode: null,
      subscribedLobby: false,
      isAlive: true,
    };
    clients.set(ws, client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    sendRaw(ws, { type: 'welcome', clientId: client.id, serverNow: Date.now() });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw));
        handleMessage(client, parsed);
      } catch {
        sendRaw(ws, { type: 'error', message: 'فرمت پیام نامعتبر است.' });
      }
    });

    ws.on('close', () => {
      handleClientLeave(client, true);
      clients.delete(ws);
    });

    ws.on('error', () => {
      // Handled on close
    });
  });

  // Fast 25s heartbeat to prune dead TCP sockets swiftly
  const heartbeat = setInterval(() => {
    for (const [ws, client] of clients.entries()) {
      if (!client.isAlive) {
        handleClientLeave(client, true);
        clients.delete(ws);
        ws.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');

    // Auto-build once if Render used legacy Build Command (`npm install` without `npm run build`)
    if (!fs.existsSync(indexHtml)) {
      console.log('dist/index.html not found in production mode — running Vite build automatically...');
      const { build } = await import('vite');
      await build();
    }

    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path === '/ws') {
        return next();
      }
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send('Build not found');
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Contact 3D server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
