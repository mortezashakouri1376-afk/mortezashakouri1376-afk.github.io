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
  type ComboEvent,
  type GameMode,
  type GamePhase,
  type HistoryItem,
  type PlayerState,
  type PublicRoomSummary,
  type ReactionBurst,
  type RoomSettings,
  type RoomState,
  type RoundSummary,
  type SpectatorState,
  type TournamentChampion,
  type WordCategoryId,
} from './shared/types.js';
import {
  findBotClueByPrefix,
  findCandidateWordsByPrefix,
  normalizePersian,
  pickRandomWord,
} from './shared/wordBank.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_PLAYERS_PER_ROOM = 10;
const MAX_BOTS_PER_ROOM = 3;

const BOT_PERSONAS = [
  { name: 'آوا (ربات)', avatar: '🦉', color: '#2EA87E' },
  { name: 'سروش (ربات)', avatar: '🦊', color: '#5B9BD5' },
  { name: 'نیما (ربات)', avatar: '🎭', color: '#9A7FD1' },
] as const;

interface ServerPlayer extends PlayerState {
  ws: WebSocket | null;
  reconnectToken: string;
  disconnectTimer: NodeJS.Timeout | null;
  lastChatAt: number;
  lastReactionAt: number;
  lastTypingAt: number;
}

interface ServerSpectator extends SpectatorState {
  ws: WebSocket;
  lastChatAt: number;
  lastReactionAt: number;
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
  connectedAt: number | null;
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
  botTimer: NodeJS.Timeout | null;
  winnerMessage: string;
  lastRoundSummary: RoundSummary | null;
  tableCombo: number;
  usedClueWords: Set<string>;
  tournamentFinished: boolean;
  tournamentChampion: TournamentChampion | null;
  history: HistoryItem[];
  historySeq: number;
  chatLog: ChatMessage[];
  chatSeq: number;
  players: ServerPlayer[];
  spectators: ServerSpectator[];
  createdAt: number;
  lastActivityAt: number;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  isSpectator: boolean;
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

function sanitizeTournamentRounds(val: unknown): 0 | 3 | 5 {
  return val === 3 || val === 5 ? val : 0;
}

function computeCountdownMs(room: ServerRoom): number {
  const base = room.settings.mode === 'blitz' ? 3400 : 5000;
  if (room.settings.tournamentRounds === 0) return base;
  const pressure = Math.max(0, room.roundNumber - 1);
  const reduction = pressure * 450;
  return Math.max(2400, base - reduction);
}

function computeClueTimeoutMs(room: ServerRoom): number | null {
  if (room.settings.mode === 'blitz') {
    const pressure = room.settings.tournamentRounds > 0 ? (room.roundNumber - 1) * 3500 : 0;
    return Math.max(18000, 35000 - pressure);
  }
  if (room.settings.tournamentRounds > 0) {
    const pressure = (room.roundNumber - 1) * 5000;
    return Math.max(25000, 45000 - pressure);
  }
  return null;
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
  if (!player || player.isBot) return;
  sendRaw(player.ws, payload);
}

function broadcastEvent(room: ServerRoom, payload: unknown, exceptId?: string): void {
  const serialized = JSON.stringify(payload);
  for (const player of room.players) {
    if (player.isBot || (exceptId && player.id === exceptId)) continue;
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      try {
        player.ws.send(serialized);
      } catch {
        // Ignore
      }
    }
  }
  for (const spec of room.spectators) {
    if (exceptId && spec.id === exceptId) continue;
    if (spec.ws && spec.ws.readyState === WebSocket.OPEN) {
      try {
        spec.ws.send(serialized);
      } catch {
        // Ignore
      }
    }
  }
}

function emitComboEvent(
  room: ServerRoom,
  title: string,
  subtitle: string,
  multiplier: number,
  bonusPoints: number,
  kind: ComboEvent['kind']
): void {
  const event: ComboEvent = {
    id: makeId(4),
    title,
    subtitle,
    multiplier,
    bonusPoints,
    kind,
    at: Date.now(),
  };
  broadcastEvent(room, { type: 'combo:event', event });
}

function buildPublicRooms(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (!room.settings.isPublic) continue;
    const activeHumans = room.players.filter((p) => !p.isBot && !p.disconnected).length;
    if (activeHumans === 0 && room.spectators.length === 0) continue;
    const host = room.players.find((p) => p.id === room.hostId) || room.players[0];
    list.push({
      code: room.code,
      title: room.settings.title,
      hostName: host?.name || 'میزبان',
      mode: room.settings.mode,
      category: room.settings.category,
      phase: room.phase,
      playerCount: room.players.filter((p) => !p.disconnected).length,
      spectatorCount: room.spectators.length,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      roundNumber: room.roundNumber,
      tournamentRounds: room.settings.tournamentRounds,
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
    tableCombo: room.tableCombo,
    dynamicPressureLevel: room.settings.tournamentRounds > 0 ? Math.max(0, room.roundNumber - 1) : 0,
    tournamentFinished: room.tournamentFinished,
    tournamentChampion: room.tournamentChampion,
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
      streak: p.streak,
      isBot: Boolean(p.isBot),
      disconnected: p.disconnected,
      inVoice: p.inVoice,
      muted: p.muted,
    })),
    spectators: room.spectators.map((s) => ({
      id: s.id,
      name: s.name,
      avatar: s.avatar,
      color: s.color,
    })),
    history: room.history,
    serverNow: Date.now(),
  };
}

function broadcastRoomState(room: ServerRoom): void {
  room.lastActivityAt = Date.now();
  broadcastEvent(room, { type: 'room:state', state: buildRoomState(room) });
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

function clearBotTimer(room: ServerRoom): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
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
  clearBotTimer(room);
}

function hasAnyHumans(room: ServerRoom): boolean {
  const hasHumanPlayer = room.players.some((p) => !p.isBot && !p.disconnected);
  return hasHumanPlayer || room.spectators.length > 0;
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

function spawnBotInRoom(room: ServerRoom): ServerPlayer | null {
  const existingBots = room.players.filter((p) => p.isBot);
  if (existingBots.length >= MAX_BOTS_PER_ROOM || room.players.length >= MAX_PLAYERS_PER_ROOM) {
    return null;
  }
  const usedNames = new Set(room.players.map((p) => p.name));
  const persona = BOT_PERSONAS.find((b) => !usedNames.has(b.name)) || BOT_PERSONAS[existingBots.length % BOT_PERSONAS.length];
  const bot: ServerPlayer = {
    id: `bot_${makeId(4)}`,
    name: persona.name,
    avatar: persona.avatar,
    color: persona.color,
    photoURL: '',
    uid: null,
    score: 0,
    roundScore: 0,
    contactsCount: 0,
    disconnectsCount: 0,
    streak: 0,
    isBot: true,
    disconnected: false,
    inVoice: false,
    muted: false,
    ws: null,
    reconnectToken: '',
    disconnectTimer: null,
    lastChatAt: 0,
    lastReactionAt: 0,
    lastTypingAt: 0,
  };
  room.players.push(bot);
  return bot;
}

// ── Shared Gameplay Action Helpers (used by both Humans & Smart Cafe Bots) ──

function performPostClue(room: ServerRoom, author: ServerPlayer, clueText: string, underlyingWord: string): void {
  clearRoomTimers(room);
  const now = Date.now();
  const timeoutMs = computeClueTimeoutMs(room);
  room.usedClueWords.add(normalizePersian(underlyingWord));
  room.currentClue = {
    authorId: author.id,
    authorName: author.name,
    clueText,
    underlyingWord,
    createdAt: now,
    clueExpiresAt: timeoutMs ? now + timeoutMs : null,
    connectorId: null,
    connectorName: null,
    connectedAt: null,
    submittedBy: new Map(),
  };

  if (timeoutMs) {
    room.clueTimer = setTimeout(() => {
      if (room.phase === 'clue' && room.currentClue && !room.currentClue.connectorId) {
        room.tableCombo = 0;
        addHistory(room, 'زمان سرنخ', 'مهلت کانتکت این سرنخ تمام شد و سرنخ سوخت.', 'fail');
        room.currentClue = null;
        broadcastRoomState(room);
        scheduleBotActions(room);
      }
    }, timeoutMs);
  }

  addHistory(room, author.name, `سرنخ: «${clueText}»`, 'clue');
  broadcastRoomState(room);
  scheduleBotActions(room);
}

function performDisconnectGuess(room: ServerRoom, host: ServerPlayer, guess: string): void {
  if (!room.currentClue) return;
  const normGuess = normalizePersian(guess);
  const normTarget = normalizePersian(room.currentClue.underlyingWord);
  const normSecret = normalizePersian(room.secretWord);

  const elapsedSinceTrigger = Date.now() - (room.currentClue.connectedAt || room.currentClue.createdAt);
  const fastDisconnectBonus = elapsedSinceTrigger <= 2800 ? 10 : 0;

  if (normGuess === normSecret && normTarget === normSecret) {
    const pts = 15 + fastDisconnectBonus;
    host.score += pts;
    host.roundScore += pts;
    host.disconnectsCount += 1;
    host.streak += 1;
    room.tableCombo = 0;
    emitComboEvent(
      room,
      'دیس‌کانکت طلایی!',
      `${host.name} کلمه مخفی را شکار کرد (+${pts} امتیاز)`,
      1,
      pts,
      'disconnect'
    );
    finalizeRound(room, 'host', `میزبان کلمه «${room.secretWord}» را دیس‌کانکت کرد و برنده راند شد!`);
    return;
  }

  if (normGuess === normTarget) {
    clearRoomTimers(room);
    room.countdownEndsAt = null;
    host.streak += 1;
    const streakBonus = host.streak >= 2 ? 5 : 0;
    const pts = 15 + fastDisconnectBonus + streakBonus;
    host.score += pts;
    host.roundScore += pts;
    host.disconnectsCount += 1;
    room.tableCombo = 0;
    for (const p of room.players) {
      if (p.id !== host.id) p.streak = 0;
    }
    const bonusNote = fastDisconnectBonus > 0 ? ' (شامل جایزه سرعتی!)' : '';
    addHistory(room, 'دیس‌کانکت', `میزبان «${guess}» را درست حدس زد (+${pts} امتیاز)${bonusNote} — سرنخ سوخت!`, 'disconnect');
    emitComboEvent(
      room,
      fastDisconnectBonus > 0 ? 'دیس‌کانکت برق‌آسا!' : 'دیس‌کانکت موفق!',
      `${host.name} ارتباط را قطع کرد (+${pts} امتیاز)`,
      host.streak >= 2 ? 1.5 : 1,
      pts,
      'disconnect'
    );
    room.currentClue = null;
    room.phase = 'clue';
    broadcastRoomState(room);
    scheduleBotActions(room);
    return;
  }

  addHistory(room, 'تلاش میزبان', `حدس «${guess}» اشتباه بود!`, 'fail');
  broadcastRoomState(room);
}

function performSubmitWord(room: ServerRoom, player: ServerPlayer, word: string): void {
  const clue = room.currentClue;
  if (!clue) return;
  clue.submittedBy.set(player.id, word);
  const authorWord = clue.submittedBy.get(clue.authorId);
  const connectorWord = clue.connectorId ? clue.submittedBy.get(clue.connectorId) : undefined;

  if (authorWord && connectorWord) {
    clearRoomTimers(room);
    room.submitEndsAt = null;
    const authorPlayer = room.players.find((p) => p.id === clue.authorId);
    const connectorPlayer = room.players.find((p) => p.id === clue.connectorId);

    if (normalizePersian(authorWord) === normalizePersian(connectorWord)) {
      room.tableCombo += 1;
      const multiplier = room.tableCombo >= 3 ? 2 : room.tableCombo === 2 ? 1.5 : 1;
      const speedBonus =
        clue.connectedAt && clue.connectedAt - clue.createdAt <= 8000 ? 10 : 0;
      const baseEarned = Math.round(20 * multiplier) + speedBonus;

      if (authorPlayer) {
        authorPlayer.streak += 1;
        authorPlayer.score += baseEarned;
        authorPlayer.roundScore += baseEarned;
        authorPlayer.contactsCount += 1;
      }
      if (connectorPlayer) {
        connectorPlayer.streak += 1;
        connectorPlayer.score += baseEarned;
        connectorPlayer.roundScore += baseEarned;
        connectorPlayer.contactsCount += 1;
      }
      const hostPlayer = room.players.find((p) => p.id === room.hostId);
      if (hostPlayer) hostPlayer.streak = 0;

      const exactSecret = normalizePersian(authorWord) === normalizePersian(room.secretWord);
      if (exactSecret) {
        room.revealedLength = room.secretWord.length;
      } else {
        room.revealedLength = Math.min(room.revealedLength + 1, room.secretWord.length);
      }

      if (room.tableCombo >= 2 || speedBonus > 0) {
        emitComboEvent(
          room,
          room.tableCombo >= 2 ? `کمبو ×${multiplier} تله‌پاتی!` : 'جایزه کانتکت سرعتی!',
          `${clue.authorName} و ${clue.connectorName} همزمان گفتند «${authorWord}» (+${baseEarned})`,
          multiplier,
          baseEarned,
          room.tableCombo >= 2 ? 'combo' : 'speed'
        );
      }

      const allRevealed = exactSecret || room.revealedLength >= room.secretWord.length;
      addHistory(
        room,
        'تله‌پاتی موفق',
        `هر دو گفتند «${authorWord}» (+${baseEarned} امتیاز${room.tableCombo >= 2 ? ` · کمبو ×${multiplier}` : ''})! حروف فاش‌شده: «${room.secretWord.slice(0, room.revealedLength)}»`,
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
      scheduleBotActions(room);
    } else {
      room.tableCombo = 0;
      if (authorPlayer) authorPlayer.streak = 0;
      if (connectorPlayer) connectorPlayer.streak = 0;
      addHistory(
        room,
        'عدم تطابق',
        `کلمات متفاوت بود (${clue.authorName}: «${authorWord}» | ${clue.connectorName}: «${connectorWord}»)`,
        'fail'
      );
      room.currentClue = null;
      room.phase = 'clue';
      broadcastRoomState(room);
      scheduleBotActions(room);
    }
  } else {
    broadcastRoomState(room);
    scheduleBotActions(room);
  }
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

  // Mini-Tournament Cup Championship check
  if (
    room.settings.tournamentRounds > 0 &&
    winnerSide !== 'aborted' &&
    room.roundNumber >= room.settings.tournamentRounds
  ) {
    room.tournamentFinished = true;
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    const champ = sorted[0];
    if (champ) {
      room.tournamentChampion = {
        id: champ.id,
        name: champ.name,
        avatar: champ.avatar,
        score: champ.score,
      };
      emitComboEvent(
        room,
        `قهرمان کاپ کافه: ${champ.name}!`,
        `پایان مینی‌مسابقه ${room.settings.tournamentRounds} راندی با ${champ.score} امتیاز`,
        3,
        champ.score,
        'champion'
      );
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
  const totalMs = computeCountdownMs(room);
  room.phase = 'countdown';
  room.countdownTotalMs = totalMs;
  room.countdownEndsAt = Date.now() + totalMs;

  const connName = room.currentClue?.connectorName || 'بازیکن';
  addHistory(
    room,
    'کانتکت',
    `${connName} کانتکت زد! ${(totalMs / 1000).toFixed(1).replace('.0', '')} ثانیه فرصت میزبان برای دیس‌کانکت.`,
    'contact'
  );
  broadcastRoomState(room);
  scheduleBotActions(room);

  room.countdownTimer = setTimeout(() => {
    if (room.phase !== 'countdown' || !room.currentClue) return;
    room.phase = 'submit';
    room.countdownEndsAt = null;
    room.submitEndsAt = Date.now() + 25000;
    room.currentClue.submittedBy = new Map();
    addHistory(room, 'تله‌پاتی', 'مهلت تمام شد! دو بازیکن کلمه ذهنشان را همزمان ثبت کنند.', 'system');
    broadcastRoomState(room);
    scheduleBotActions(room);

    room.submitTimer = setTimeout(() => {
      if (room.phase === 'submit' && room.currentClue) {
        room.tableCombo = 0;
        addHistory(room, 'سیستم', 'مهلت ثبت کلمه تمام شد و این سرنخ لغو گردید.', 'fail');
        room.currentClue = null;
        room.phase = 'clue';
        room.submitEndsAt = null;
        room.submitTimer = null;
        broadcastRoomState(room);
        scheduleBotActions(room);
      }
    }, 25000);
  }, totalMs);
}

// ── Smart Persian Cafe Bot Engine (Server-Authoritative, Zero Latency) ──

function scheduleBotActions(room: ServerRoom): void {
  clearBotTimer(room);
  if (!rooms.has(room.code)) return;

  const bots = room.players.filter((p) => p.isBot);
  if (bots.length === 0) return;

  const host = room.players.find((p) => p.id === room.hostId);

  // 1. Bot is Host in Setup -> pick word & start round automatically
  if (room.phase === 'setup' && host?.isBot) {
    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'setup' || room.hostId !== host.id) return;
      const picked = pickRandomWord(room.settings.category);
      room.secretWord = picked;
      room.revealedLength = 1;
      room.phase = 'clue';
      room.currentClue = null;
      room.lastRoundSummary = null;
      room.usedClueWords.clear();
      room.tournamentFinished = false;
      room.tournamentChampion = null;
      for (const p of room.players) {
        p.roundScore = 0;
        p.contactsCount = 0;
        p.disconnectsCount = 0;
      }
      addHistory(room, host.name, `کلمه مخفی انتخاب شد! راند ${room.roundNumber} با حرف «${picked[0]}» شروع شد.`, 'system');
      broadcastRoomState(room);
      broadcastLobbyRooms();
      scheduleBotActions(room);
    }, 1500);
    return;
  }

  // 2. Phase Clue & No Active Clue -> a non-host bot thinks & posts a real Persian clue
  if (room.phase === 'clue' && !room.currentClue) {
    const guesserBots = bots.filter((b) => b.id !== room.hostId);
    if (guesserBots.length === 0) return;
    const prefix = room.secretWord.slice(0, room.revealedLength);

    // Give human guessers a brief window (4.5s) to post first if humans are guessing; faster (2.2s) if only bots are guessing
    const humanGuessers = room.players.filter((p) => !p.isBot && !p.disconnected && p.id !== room.hostId);
    const delayMs = humanGuessers.length > 0 ? 5200 : 2100;

    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'clue' || room.currentClue) return;
      const bot = guesserBots[Math.floor(Math.random() * guesserBots.length)];
      const found = findBotClueByPrefix(room.settings.category, prefix, room.usedClueWords);
      if (found) {
        performPostClue(room, bot, found.clue, found.word);
      } else {
        // Fallback: guess the secret word itself with a subtle riddle if prefix is long
        const fallbackClue = `کلمه‌ای که با «${prefix}» شروع می‌شود و الان روی میز است!`;
        performPostClue(room, bot, fallbackClue, room.secretWord);
      }
    }, delayMs);
    return;
  }

  // 3. Phase Clue & Active Clue exists -> another bot may hit Contact (enables 2-player & solo play!)
  if (room.phase === 'clue' && room.currentClue && !room.currentClue.connectorId) {
    const eligibleBots = bots.filter(
      (b) => b.id !== room.hostId && b.id !== room.currentClue?.authorId
    );
    if (eligibleBots.length === 0) return;

    const authorIsHuman = !room.players.find((p) => p.id === room.currentClue?.authorId)?.isBot;
    const delayMs = authorIsHuman ? 2400 + Math.random() * 1400 : 3800 + Math.random() * 1800;

    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'clue' || !room.currentClue || room.currentClue.connectorId) {
        return;
      }
      const connectorBot = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
      room.currentClue.connectorId = connectorBot.id;
      room.currentClue.connectorName = connectorBot.name;
      room.currentClue.connectedAt = Date.now();
      // Occasional fun table reaction from bot
      if (Math.random() < 0.45) {
        broadcastEvent(room, {
          type: 'reaction:burst',
          reaction: {
            id: makeId(4),
            playerId: connectorBot.id,
            playerName: connectorBot.name,
            emoji: '⚡',
            color: connectorBot.color,
            at: Date.now(),
          },
        });
      }
      startCountdown(room);
    }, delayMs);
    return;
  }

  // 4. Phase Countdown & Bot is Host -> fair timed Disconnect attempt
  if (room.phase === 'countdown' && host?.isBot && room.currentClue) {
    const waitMs = Math.max(900, Math.min(room.countdownTotalMs - 700, 1400 + Math.random() * 1200));
    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'countdown' || !room.currentClue || room.hostId !== host.id) {
        return;
      }
      const prefix = room.secretWord.slice(0, room.revealedLength);
      const candidates = findCandidateWordsByPrefix(prefix);
      // Fair 26% exact disconnect chance so bot host feels smart yet very beatable
      if (Math.random() < 0.26) {
        performDisconnectGuess(room, host, room.currentClue.underlyingWord);
      } else if (candidates.length > 0) {
        const wrongChoices = candidates.filter(
          (w) => normalizePersian(w) !== normalizePersian(room.currentClue!.underlyingWord)
        );
        if (wrongChoices.length > 0) {
          const guess = wrongChoices[Math.floor(Math.random() * wrongChoices.length)];
          performDisconnectGuess(room, host, guess);
        }
      }
    }, waitMs);
    return;
  }

  // 5. Phase Submit -> any bot involved in author/connector submits smoothly
  if (room.phase === 'submit' && room.currentClue) {
    const clue = room.currentClue;
    const pendingBotIds = [clue.authorId, clue.connectorId].filter((id): id is string => {
      if (!id) return false;
      const p = room.players.find((pl) => pl.id === id);
      return Boolean(p?.isBot && !clue.submittedBy.has(id));
    });
    if (pendingBotIds.length === 0) return;

    room.botTimer = setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'submit' || !room.currentClue) return;
      const botId = pendingBotIds[0];
      const bot = room.players.find((p) => p.id === botId);
      if (!bot || room.currentClue.submittedBy.has(bot.id)) return;

      if (bot.id === room.currentClue.authorId) {
        performSubmitWord(room, bot, room.currentClue.underlyingWord);
      } else {
        // Bot connector has a fun ~78% telepathy accuracy to keep solo/practice rounds lively
        const prefix = room.secretWord.slice(0, room.revealedLength);
        if (Math.random() < 0.78) {
          performSubmitWord(room, bot, room.currentClue.underlyingWord);
        } else {
          const alts = findCandidateWordsByPrefix(prefix).filter(
            (w) => normalizePersian(w) !== normalizePersian(room.currentClue!.underlyingWord)
          );
          const pick = alts.length > 0 ? alts[Math.floor(Math.random() * alts.length)] : room.currentClue.underlyingWord;
          performSubmitWord(room, bot, pick);
        }
      }
    }, 1050 + Math.random() * 650);
  }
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

  // Destroy room if no humans remain (prevents bot-only ghost rooms!)
  if (!hasAnyHumans(room)) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    broadcastLobbyRooms();
    return;
  }

  addHistory(room, 'سیستم', `${player.name} ${reasonText}`, 'system');

  if (wasHost && room.players.length > 0) {
    const onlineHuman = room.players.find((p) => !p.isBot && !p.disconnected);
    const onlineNext = onlineHuman || room.players.find((p) => !p.disconnected) || room.players[0];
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
  scheduleBotActions(room);
}

function handleClientLeave(client: ClientSession, connectionLost: boolean): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  const wasSpectator = client.isSpectator;
  client.roomCode = null;
  client.isSpectator = false;
  if (!room) return;

  if (wasSpectator) {
    const before = room.spectators.length;
    room.spectators = room.spectators.filter((s) => s.id !== client.id);
    if (room.spectators.length !== before) {
      if (!hasAnyHumans(room)) {
        clearRoomTimers(room);
        rooms.delete(room.code);
      } else {
        broadcastRoomState(room);
      }
      broadcastLobbyRooms();
    }
    return;
  }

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

  // Create room (or instant solo practice with 2 Smart Cafe Bots)
  if (msg.type === 'room:create' || msg.type === 'room:create_solo') {
    if (client.roomCode) handleClientLeave(client, false);

    const isSolo = msg.type === 'room:create_solo';
    const name = String(msg.name ?? '').trim().slice(0, 18) || 'میزبان';
    const mode = sanitizeMode(isSolo ? 'classic' : msg.mode);
    const category = sanitizeCategory(msg.category);
    const isPublic = isSolo ? false : msg.isPublic !== false;
    const autoRotateHost = msg.autoRotateHost !== false;
    const tournamentRounds = sanitizeTournamentRounds(isSolo ? 3 : msg.tournamentRounds);
    const rawTitle = String(msg.title ?? '').trim().slice(0, 32);
    const title = rawTitle || (isSolo ? `تمرین کافه ${name}` : `میز ${name}`);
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
      streak: 0,
      isBot: false,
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
      settings: { title, isPublic, mode, category, autoRotateHost, tournamentRounds },
      roundNumber: 1,
      hostId: hostPlayer.id,
      secretWord: '',
      revealedLength: 0,
      phase: 'setup',
      currentClue: null,
      countdownEndsAt: null,
      countdownTotalMs: mode === 'blitz' ? 3400 : 5000,
      submitEndsAt: null,
      clueTimer: null,
      countdownTimer: null,
      submitTimer: null,
      botTimer: null,
      winnerMessage: '',
      lastRoundSummary: null,
      tableCombo: 0,
      usedClueWords: new Set(),
      tournamentFinished: false,
      tournamentChampion: null,
      history: [],
      historySeq: 0,
      chatLog: [],
      chatSeq: 0,
      players: [hostPlayer],
      spectators: [],
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };

    if (isSolo) {
      const bot1 = spawnBotInRoom(room);
      const bot2 = spawnBotInRoom(room);
      // Let bot1 host round 1 so the human immediately jumps into guessing action!
      if (bot1) {
        room.hostId = bot1.id;
        addHistory(room, 'کافه هوشمند', `${bot1.name} و ${bot2?.name || 'ربات'} پشت میز نشستند. بازی تمرینی ۳ راندی آماده است!`, 'system');
      }
    } else {
      addHistory(room, 'میزبان کافه', `اتاق «${title}» ساخته شد.`, 'system');
    }

    rooms.set(code, room);
    client.roomCode = code;
    client.isSpectator = false;

    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: hostPlayer.id,
      roomCode: code,
      reconnectToken,
      isSpectator: false,
      chatLog: room.chatLog,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    scheduleBotActions(room);
    return;
  }

  // Join room as Player
  if (msg.type === 'room:join') {
    const code = String(msg.roomCode ?? '').trim().toUpperCase().slice(0, 4);
    const room = rooms.get(code);
    if (!room) {
      return sendRaw(client.ws, { type: 'error', message: 'اتاقی با این کد پیدا نشد.' });
    }
    if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
      return sendRaw(client.ws, { type: 'error', message: 'ظرفیت میز تکمیل است؛ می‌توانید به‌عنوان تماشاگر وارد شوید.' });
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
      streak: 0,
      isBot: false,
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
    client.isSpectator = false;
    addHistory(room, 'ورود', `${player.name} پشت میز نشست.`, 'system');

    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: player.id,
      roomCode: code,
      reconnectToken,
      isSpectator: false,
      chatLog: room.chatLog,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  // Join room as Live Spectator
  if (msg.type === 'room:spectate') {
    const code = String(msg.roomCode ?? '').trim().toUpperCase().slice(0, 4);
    const room = rooms.get(code);
    if (!room) {
      return sendRaw(client.ws, { type: 'error', message: 'اتاقی با این کد پیدا نشد.' });
    }
    if (client.roomCode) handleClientLeave(client, false);

    const name = String(msg.name ?? '').trim().slice(0, 18) || 'تماشاگر';
    const { avatar, color } = pickAppearance(msg.avatar, msg.color, room);

    const spectator: ServerSpectator = {
      id: client.id,
      name,
      avatar,
      color,
      ws: client.ws,
      lastChatAt: 0,
      lastReactionAt: 0,
    };

    room.spectators.push(spectator);
    client.roomCode = code;
    client.isSpectator = true;

    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: spectator.id,
      roomCode: code,
      reconnectToken: '',
      isSpectator: true,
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

    const existingPlayer = room.players.find((p) => !p.isBot && p.reconnectToken === token && token.length > 0);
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
    client.isSpectator = false;

    addHistory(room, 'اتصال', `${existingPlayer.name} دوباره وصل شد.`, 'system');
    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: existingPlayer.id,
      roomCode: code,
      reconnectToken: existingPlayer.reconnectToken,
      isSpectator: false,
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
    client.isSpectator = false;
    return sendRaw(client.ws, { type: 'error', message: 'اتاق پیدا نشد.' });
  }

  // Spectator upgrades to a Player seat!
  if (msg.type === 'room:take_seat') {
    if (!client.isSpectator) return;
    if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
      return sendRaw(client.ws, { type: 'error', message: 'در حال حاضر صندلی خالی پشت میز وجود ندارد.' });
    }
    const spec = room.spectators.find((s) => s.id === client.id);
    if (!spec) return;

    room.spectators = room.spectators.filter((s) => s.id !== client.id);
    const reconnectToken = makeId(12);
    const player: ServerPlayer = {
      id: client.id,
      name: spec.name,
      avatar: spec.avatar,
      color: spec.color,
      photoURL: typeof msg.photoURL === 'string' ? msg.photoURL.slice(0, 512) : '',
      uid: typeof msg.uid === 'string' ? msg.uid.slice(0, 128) : null,
      score: 0,
      roundScore: 0,
      contactsCount: 0,
      disconnectsCount: 0,
      streak: 0,
      isBot: false,
      disconnected: false,
      inVoice: false,
      muted: false,
      ws: client.ws,
      reconnectToken,
      disconnectTimer: null,
      lastChatAt: spec.lastChatAt,
      lastReactionAt: spec.lastReactionAt,
      lastTypingAt: 0,
    };
    room.players.push(player);
    client.isSpectator = false;
    addHistory(room, 'ورود', `${player.name} از جایگاه تماشاگران پشت میز نشست.`, 'system');
    sendRaw(client.ws, {
      type: 'room:joined',
      playerId: player.id,
      roomCode: room.code,
      reconnectToken,
      isSpectator: false,
      chatLog: room.chatLog,
    });
    broadcastRoomState(room);
    broadcastLobbyRooms();
    return;
  }

  const mePlayer = room.players.find((p) => p.id === client.id);
  const meSpec = room.spectators.find((s) => s.id === client.id);
  const actor = mePlayer || meSpec;
  if (!actor) {
    return sendRaw(client.ws, { type: 'error', message: 'حضور شما در اتاق یافت نشد.' });
  }

  // Delta Chat Message (allowed for both Players & Spectators)
  if (msg.type === 'chat:send') {
    const text = String(msg.text ?? '').trim();
    if (!text) return;
    if (text.length > 240) {
      return sendRaw(client.ws, { type: 'error', message: 'پیام حداکثر ۲۴۰ کاراکتر است.' });
    }
    const now = Date.now();
    if (now - actor.lastChatAt < 500) {
      return sendRaw(client.ws, { type: 'error', message: 'کمی آهسته‌تر پیام بفرستید.' });
    }
    actor.lastChatAt = now;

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
      playerId: actor.id,
      name: meSpec ? `${actor.name} (تماشاگر)` : actor.name,
      avatar: actor.avatar,
      color: actor.color,
      text,
      at: now,
      replyTo,
    };

    room.chatLog.push(message);
    if (room.chatLog.length > 180) room.chatLog.shift();
    broadcastEvent(room, { type: 'chat:new', message });
    return;
  }

  // 3D Floating Table Reaction (supports optional targetPlayerId when clicking a player's cup!)
  if (msg.type === 'reaction:send') {
    const emoji = String(msg.emoji ?? '');
    if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
    const now = Date.now();
    if (now - actor.lastReactionAt < 650) return;
    actor.lastReactionAt = now;

    const targetPlayerId =
      typeof msg.targetPlayerId === 'string' && room.players.some((p) => p.id === msg.targetPlayerId)
        ? msg.targetPlayerId
        : null;

    const burst: ReactionBurst = {
      id: makeId(4),
      playerId: actor.id,
      playerName: actor.name,
      emoji,
      color: actor.color,
      targetPlayerId,
      at: now,
    };
    broadcastEvent(room, { type: 'reaction:burst', reaction: burst });
    return;
  }

  // Typing indicator (silent ignore for spectators/after leave)
  if (msg.type === 'chat:typing') {
    if (!mePlayer) return;
    const now = Date.now();
    if (msg.isTyping && now - mePlayer.lastTypingAt < 1200) return;
    mePlayer.lastTypingAt = now;
    broadcastEvent(
      room,
      { type: 'chat:typing', playerId: mePlayer.id, name: mePlayer.name, isTyping: Boolean(msg.isTyping) },
      mePlayer.id
    );
    return;
  }

  // Remaining gameplay actions require seated player
  if (!mePlayer) {
    return sendRaw(client.ws, { type: 'error', message: 'برای انجام این کار ابتدا پشت میز بنشینید.' });
  }
  const me = mePlayer;
  const isHost = room.hostId === me.id;

  // Voice Chat state & WebRTC Signaling
  if (msg.type === 'voice:state') {
    me.inVoice = Boolean(msg.inVoice);
    me.muted = Boolean(msg.muted);
    broadcastRoomState(room);
    return;
  }

  if (msg.type === 'voice:signal') {
    const targetId = String(msg.to ?? '');
    const target = room.players.find((p) => p.id === targetId && !p.isBot);
    if (!target) return;
    sendToPlayer(target, { type: 'voice:signal', from: me.id, signal: msg.signal });
    return;
  }

  // Add / Remove Smart Cafe Bot (available to Host in setup or ended phase)
  if (msg.type === 'room:add_bot') {
    if (!isHost) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند ربات به میز اضافه کند.' });
    }
    const bot = spawnBotInRoom(room);
    if (!bot) {
      return sendToPlayer(me, { type: 'error', message: 'حداکثر ۳ ربات یا ظرفیت کامل میز پر شده است.' });
    }
    addHistory(room, 'کافه هوشمند', `${bot.name} برای بازی پشت میز نشست.`, 'system');
    broadcastRoomState(room);
    broadcastLobbyRooms();
    scheduleBotActions(room);
    return;
  }

  if (msg.type === 'room:remove_bot') {
    if (!isHost) return;
    const bots = room.players.filter((p) => p.isBot);
    if (bots.length === 0) return;
    const targetBot = bots[bots.length - 1];
    removePlayerPermanently(room, targetBot.id, 'توسط میزبان از میز برداشته شد.');
    return;
  }

  // Host requests a random Persian word suggestion
  if (msg.type === 'room:suggest_word') {
    if (!isHost) return;
    const suggestion = pickRandomWord(room.settings.category);
    sendToPlayer(me, { type: 'room:word_suggestion', word: suggestion });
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
    room.usedClueWords.clear();
    room.tournamentFinished = false;
    room.tournamentChampion = null;
    for (const p of room.players) {
      p.roundScore = 0;
      p.contactsCount = 0;
      p.disconnectsCount = 0;
    }
    addHistory(room, 'شروع راند', `راند ${room.roundNumber} آغاز شد! حرف اول: «${room.secretWord[0]}»`, 'system');
    broadcastRoomState(room);
    broadcastLobbyRooms();
    scheduleBotActions(room);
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

    performPostClue(room, me, clueText, underlyingWord);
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
    room.currentClue.connectedAt = Date.now();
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
    performDisconnectGuess(room, me, guess);
    return;
  }

  // Blind simultaneous submission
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

    performSubmitWord(room, me, word);
    return;
  }

  // Next round (also allowed for any human player when current/next host is a bot!)
  if (msg.type === 'room:next_round') {
    const currentHostObj = room.players.find((p) => p.id === room.hostId);
    const nextHostObj = room.players.find((p) => p.id === room.lastRoundSummary?.nextHostId);
    const canAdvance =
      isHost ||
      (room.phase === 'ended' &&
        (room.lastRoundSummary?.nextHostId === me.id || currentHostObj?.isBot || nextHostObj?.isBot));
    if (!canAdvance) {
      return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند راند جدید را شروع کند.' });
    }

    clearRoomTimers(room);
    const restartingCup = room.tournamentFinished;
    if (restartingCup) {
      room.roundNumber = 1;
      room.tournamentFinished = false;
      room.tournamentChampion = null;
      room.tableCombo = 0;
      for (const p of room.players) {
        p.score = 0;
        p.streak = 0;
      }
      addHistory(room, 'کاپ جدید', 'مینی‌مسابقه جدید آغاز شد و امتیازها صفر شدند!', 'system');
    } else {
      room.roundNumber += 1;
    }

    const nextHost = pickNextHostId(room);
    if (nextHost && nextHost !== room.hostId) {
      room.hostId = nextHost;
      const newHostName = room.players.find((p) => p.id === nextHost)?.name || 'بازیکن';
      addHistory(room, 'چرخش میزبان', `نوبت میزبانی به ${newHostName} رسید.`, 'system');
    }

    room.phase = 'setup';
    room.secretWord = '';
    room.revealedLength = 0;
    room.currentClue = null;
    room.countdownEndsAt = null;
    room.submitEndsAt = null;
    room.countdownTotalMs = computeCountdownMs(room);
    room.winnerMessage = '';
    room.lastRoundSummary = null;
    room.usedClueWords.clear();
    for (const p of room.players) {
      p.roundScore = 0;
      p.contactsCount = 0;
      p.disconnectsCount = 0;
    }

    addHistory(room, 'راند جدید', `آماده‌سازی راند ${room.roundNumber}...`, 'system');
    broadcastRoomState(room);
    broadcastLobbyRooms();
    scheduleBotActions(room);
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
      isSpectator: false,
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

  // Idle room garbage collector (cleans abandoned/bot-only rooms every 5 min)
  const roomGc = setInterval(() => {
    const now = Date.now();
    let pruned = false;
    for (const [code, room] of rooms.entries()) {
      const idleMs = now - room.lastActivityAt;
      if (!hasAnyHumans(room) || idleMs > 45 * 60 * 1000) {
        clearRoomTimers(room);
        for (const p of room.players) {
          if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
        }
        rooms.delete(code);
        pruned = true;
      }
    }
    if (pruned) broadcastLobbyRooms();
  }, 5 * 60 * 1000);

  wss.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(roomGc);
  });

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
