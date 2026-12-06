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
  type PowerUpCharges,
  type PowerUpEvent,
  type PowerUpType,
  type PublicRoomSummary,
  type ReactionBurst,
  type RoomSettings,
  type RoomState,
  type RoundSummary,
  type SpectatorState,
  type TeamId,
  type TournamentChampion,
  type WordCategoryId,
} from './shared/types.ts';
import {
  advanceRevealedLength,
  countVisibleLetters,
  findBotClueByPrefix,
  findCandidateWordsByPrefix,
  normalizePersian,
  pickRandomWord,
  sanitizeSecretWord,
} from './shared/wordBank.ts';

const DEFAULT_PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_PLAYERS_PER_ROOM = 10;
const MAX_BOTS_PER_ROOM = 3;
const MAX_CUSTOM_WORDS = 40;
const MAX_FREEZES_PER_CLUE = 2;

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
  powerUpsUsed: number;
  speedBonusEarned: boolean;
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
  shielded: boolean;
  freezeCount: number;
  hintNote: string | null;
  submittedBy: Map<string, string>;
}

interface ServerRoom {
  code: string;
  settings: RoomSettings;
  customWords: string[];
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
  maxTableCombo: number;
  teamScores: { amber: number; emerald: number };
  usedClueWords: Set<string>;
  usedSecretWords: Set<string>;
  suggestedWords: Set<string>;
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

export interface CreateServerOptions {
  port?: number;
  attachVite?: boolean;
}

export interface ContactServerHandle {
  server: http.Server;
  wss: WebSocketServer;
  port: number;
  close: () => Promise<void>;
}

function freshPowerUps(): PowerUpCharges {
  return { freeze: 1, shield: 1, hint: 1 };
}

function makeId(bytes = 6): string {
  return crypto.randomBytes(bytes).toString('hex');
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

function sanitizeCustomWords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    const word = sanitizeSecretWord(String(item ?? ''));
    const norm = normalizePersian(word);
    if (norm.length >= 2 && !seen.has(norm)) {
      seen.add(norm);
      cleaned.push(word);
      if (cleaned.length >= MAX_CUSTOM_WORDS) break;
    }
  }
  return cleaned;
}

export async function createContactServer(
  options: CreateServerOptions = {}
): Promise<ContactServerHandle> {
  const targetPort = options.port ?? DEFAULT_PORT;
  const attachVite = options.attachVite ?? !IS_PROD;

  const rooms = new Map<string, ServerRoom>();
  const clients = new Map<WebSocket, ClientSession>();

  function generateRoomCode(): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return makeId(2).toUpperCase();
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

  function assignBalancedTeam(room: ServerRoom): TeamId {
    const amberCount = room.players.filter((p) => p.team === 'amber').length;
    const emeraldCount = room.players.filter((p) => p.team === 'emerald').length;
    return amberCount <= emeraldCount ? 'amber' : 'emerald';
  }

  function ensureTeamsAssigned(room: ServerRoom): void {
    if (!room.settings.teamMode) {
      for (const p of room.players) p.team = null;
      return;
    }
    let amber = room.players.filter((p) => p.team === 'amber').length;
    let emerald = room.players.filter((p) => p.team === 'emerald').length;
    for (const p of room.players) {
      if (p.team !== 'amber' && p.team !== 'emerald') {
        if (amber <= emerald) {
          p.team = 'amber';
          amber += 1;
        } else {
          p.team = 'emerald';
          emerald += 1;
        }
      }
    }
  }

  function addTeamPoints(room: ServerRoom, player: ServerPlayer | undefined, pts: number): void {
    if (!room.settings.teamMode || !player?.team || pts <= 0) return;
    room.teamScores[player.team] += pts;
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

  function emitPowerUpEvent(
    room: ServerRoom,
    powerType: PowerUpType,
    actor: ServerPlayer,
    title: string,
    message: string
  ): void {
    const event: PowerUpEvent = {
      id: makeId(4),
      powerType,
      playerId: actor.id,
      playerName: actor.name,
      title,
      message,
      at: Date.now(),
    };
    broadcastEvent(room, { type: 'powerup:event', event });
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
        teamMode: room.settings.teamMode,
        hasCustomPack: room.customWords.length > 0,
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

  function buildRoomState(room: ServerRoom, forHost = false): RoomState {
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
      hostPrivateSecret: forHost && room.secretWord ? room.secretWord : null,
      currentClue: room.currentClue
        ? {
            playerId: room.currentClue.authorId,
            playerName: room.currentClue.authorName,
            clueText: room.currentClue.clueText,
            createdAt: room.currentClue.createdAt,
            clueExpiresAt: room.currentClue.clueExpiresAt,
            shielded: room.currentClue.shielded,
            freezeCount: room.currentClue.freezeCount,
            hintNote: room.currentClue.hintNote,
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
      teamScores: { ...room.teamScores },
      tournamentFinished: room.tournamentFinished,
      tournamentChampion: room.tournamentChampion,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        photoURL: p.photoURL,
        uid: p.uid,
        team: p.team ?? null,
        score: p.score,
        roundScore: p.roundScore,
        contactsCount: p.contactsCount,
        disconnectsCount: p.disconnectsCount,
        powerUpsUsedCount: p.powerUpsUsed,
        streak: p.streak,
        powerUps: { ...p.powerUps },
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
    const publicPayload = JSON.stringify({ type: 'room:state', state: buildRoomState(room, false) });
    const hostPayload = JSON.stringify({ type: 'room:state', state: buildRoomState(room, true) });

    for (const player of room.players) {
      if (player.isBot || !player.ws || player.ws.readyState !== WebSocket.OPEN) continue;
      try {
        player.ws.send(player.id === room.hostId ? hostPayload : publicPayload);
      } catch {
        // Ignore
      }
    }
    for (const spec of room.spectators) {
      if (!spec.ws || spec.ws.readyState !== WebSocket.OPEN) continue;
      try {
        spec.ws.send(publicPayload);
      } catch {
        // Ignore
      }
    }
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
    const persona =
      BOT_PERSONAS.find((b) => !usedNames.has(b.name)) ||
      BOT_PERSONAS[existingBots.length % BOT_PERSONAS.length];
    const bot: ServerPlayer = {
      id: `bot_${makeId(4)}`,
      name: persona.name,
      avatar: persona.avatar,
      color: persona.color,
      photoURL: '',
      uid: null,
      team: room.settings.teamMode ? assignBalancedTeam(room) : null,
      score: 0,
      roundScore: 0,
      contactsCount: 0,
      disconnectsCount: 0,
      powerUpsUsed: 0,
      speedBonusEarned: false,
      streak: 0,
      powerUps: freshPowerUps(),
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

  function scheduleClueExpiryTimer(room: ServerRoom, durationMs: number): void {
    if (room.clueTimer) {
      clearTimeout(room.clueTimer);
      room.clueTimer = null;
    }
    room.clueTimer = setTimeout(() => {
      if (room.phase === 'clue' && room.currentClue && !room.currentClue.connectorId) {
        room.tableCombo = 0;
        addHistory(room, 'زمان سرنخ', 'مهلت کانتکت این سرنخ تمام شد و سرنخ سوخت.', 'fail');
        room.currentClue = null;
        room.clueTimer = null;
        broadcastRoomState(room);
        scheduleBotActions(room);
      }
    }, Math.max(500, durationMs));
  }

  function scheduleCountdownFinishTimer(room: ServerRoom, durationMs: number): void {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    room.countdownTimer = setTimeout(() => {
      if (room.phase !== 'countdown' || !room.currentClue) return;
      room.phase = 'submit';
      room.countdownEndsAt = null;
      room.countdownTimer = null;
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
    }, Math.max(400, durationMs));
  }

  // ── Shared Gameplay Action Helpers ──

  function performPostClue(
    room: ServerRoom,
    author: ServerPlayer,
    clueText: string,
    underlyingWord: string
  ): void {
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
      shielded: false,
      freezeCount: 0,
      hintNote: null,
      submittedBy: new Map(),
    };

    if (timeoutMs) {
      scheduleClueExpiryTimer(room, timeoutMs);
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

    const elapsedSinceTrigger =
      Date.now() - (room.currentClue.connectedAt || room.currentClue.createdAt);
    const fastDisconnectBonus = elapsedSinceTrigger <= 2800 ? 10 : 0;

    // Check if Disconnect Shield protects this clue!
    if ((normGuess === normTarget || (normGuess === normSecret && normTarget === normSecret)) && room.currentClue.shielded) {
      room.currentClue.shielded = false;
      addHistory(
        room,
        'سپر کانتکت',
        `میزبان «${guess}» را درست حدس زد، اما سپر کانتکت ضربه را دفع کرد و شکست!`,
        'powerup'
      );
      emitPowerUpEvent(
        room,
        'shield',
        host,
        'سپر کانتکت شکست!',
        `حدس «${guess}» توسط سپر طلایی دفع شد؛ سرنخ همچنان زنده است!`
      );
      // Give host a tiny fair window if countdown is almost over
      if (room.phase === 'countdown' && room.countdownEndsAt) {
        const remaining = room.countdownEndsAt - Date.now();
        if (remaining < 1600) {
          room.countdownEndsAt = Date.now() + 1800;
          scheduleCountdownFinishTimer(room, 1800);
        }
      }
      broadcastRoomState(room);
      return;
    }

    if (normGuess === normSecret && normTarget === normSecret) {
      const pts = 15 + fastDisconnectBonus;
      host.score += pts;
      host.roundScore += pts;
      host.disconnectsCount += 1;
      host.streak += 1;
      if (fastDisconnectBonus > 0) host.speedBonusEarned = true;
      addTeamPoints(room, host, pts);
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
      if (fastDisconnectBonus > 0) host.speedBonusEarned = true;
      addTeamPoints(room, host, pts);
      room.tableCombo = 0;
      for (const p of room.players) {
        if (p.id !== host.id) p.streak = 0;
      }
      const bonusNote = fastDisconnectBonus > 0 ? ' (شامل جایزه سرعتی!)' : '';
      addHistory(
        room,
        'دیس‌کانکت',
        `میزبان «${guess}» را درست حدس زد (+${pts} امتیاز)${bonusNote} — سرنخ سوخت!`,
        'disconnect'
      );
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
        if (room.tableCombo > room.maxTableCombo) room.maxTableCombo = room.tableCombo;
        const multiplier = room.tableCombo >= 3 ? 2 : room.tableCombo === 2 ? 1.5 : 1;
        const speedBonus =
          clue.connectedAt && clue.connectedAt - clue.createdAt <= 8000 ? 10 : 0;
        const sameTeamSynergy =
          room.settings.teamMode &&
          authorPlayer?.team &&
          connectorPlayer?.team &&
          authorPlayer.team === connectorPlayer.team
            ? 10
            : 0;
        const baseEarned = Math.round(20 * multiplier) + speedBonus + sameTeamSynergy;

        if (authorPlayer) {
          authorPlayer.streak += 1;
          authorPlayer.score += baseEarned;
          authorPlayer.roundScore += baseEarned;
          authorPlayer.contactsCount += 1;
          if (speedBonus > 0) authorPlayer.speedBonusEarned = true;
          addTeamPoints(room, authorPlayer, baseEarned);
        }
        if (connectorPlayer) {
          connectorPlayer.streak += 1;
          connectorPlayer.score += baseEarned;
          connectorPlayer.roundScore += baseEarned;
          connectorPlayer.contactsCount += 1;
          if (speedBonus > 0) connectorPlayer.speedBonusEarned = true;
          addTeamPoints(room, connectorPlayer, baseEarned);
        }
        const hostPlayer = room.players.find((p) => p.id === room.hostId);
        if (hostPlayer) hostPlayer.streak = 0;

        const exactSecret = normalizePersian(authorWord) === normalizePersian(room.secretWord);
        if (exactSecret) {
          room.revealedLength = room.secretWord.length;
        } else {
          // Bug #2 fix: skip spaces & ZWNJ so every Contact reveals a real visible Persian letter
          room.revealedLength = advanceRevealedLength(room.secretWord, room.revealedLength);
        }

        if (room.tableCombo >= 2 || speedBonus > 0 || sameTeamSynergy > 0) {
          const title =
            room.tableCombo >= 2
              ? `کمبو ×${multiplier} تله‌پاتی!`
              : sameTeamSynergy > 0
                ? 'هماهنگی تیمی فوق‌العاده!'
                : 'جایزه کانتکت سرعتی!';
          emitComboEvent(
            room,
            title,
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
          `هر دو گفتند «${authorWord}» (+${baseEarned} امتیاز${room.tableCombo >= 2 ? ` · کمبو ×${multiplier}` : ''}${sameTeamSynergy > 0 ? ' · +۱۰ هماهنگی تیمی' : ''})! حروف فاش‌شده: «${room.secretWord.slice(0, room.revealedLength)}»`,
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
        addTeamPoints(room, p, bonus);
      }
    } else if (winnerSide === 'host') {
      const host = room.players.find((p) => p.id === room.hostId);
      if (host) {
        host.score += 40;
        host.roundScore += 40;
        addTeamPoints(room, host, 40);
      }
    }

    const winningTeam: TeamId | null =
      room.settings.teamMode && winnerSide !== 'aborted'
        ? room.teamScores.amber === room.teamScores.emerald
          ? null
          : room.teamScores.amber > room.teamScores.emerald
            ? 'amber'
            : 'emerald'
        : null;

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
          team: champ.team ?? null,
        };
        const teamNote = winningTeam
          ? ` · تیم برتر: ${winningTeam === 'amber' ? 'تیم کهربا' : 'تیم زمرد'}`
          : '';
        emitComboEvent(
          room,
          `قهرمان کاپ کافه: ${champ.name}!`,
          `پایان مینی‌مسابقه ${room.settings.tournamentRounds} راندی با ${champ.score} امتیاز${teamNote}`,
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
          : room.settings.teamMode && winningTeam
            ? p.team === winningTeam
            : (winnerSide === 'host' && isHost) || (winnerSide === 'players' && !isHost);
      playerStats[p.id] = {
        name: p.name,
        avatar: p.avatar,
        team: p.team ?? null,
        role: isHost ? 'host' : 'player',
        won,
        scoreEarned: Math.min(500, Math.max(0, p.roundScore)),
        totalScore: p.score,
        contactsCount: p.contactsCount,
        disconnectsCount: p.disconnectsCount,
        powerUpsUsed: p.powerUpsUsed,
        speedBonusEarned: p.speedBonusEarned,
      };
    }

    const summary: RoundSummary = {
      roundId: `${room.code}_${room.roundNumber}_${Date.now().toString(36)}`,
      roundNumber: room.roundNumber,
      roomCode: room.code,
      mode: room.settings.mode,
      category: room.settings.category,
      teamMode: room.settings.teamMode,
      winningTeam,
      teamScores: { ...room.teamScores },
      secretWord: room.secretWord || '---',
      winnerSide,
      winnerMessage,
      nextHostId: pickNextHostId(room),
      tournamentFinished: room.tournamentFinished,
      tournamentChampion: room.tournamentChampion,
      usedCustomPack: room.customWords.length > 0,
      maxTableCombo: room.maxTableCombo,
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
    scheduleCountdownFinishTimer(room, totalMs);
  }

  // ── Smart Persian Cafe Bot Engine ──

  function scheduleBotActions(room: ServerRoom): void {
    clearBotTimer(room);
    if (!rooms.has(room.code)) return;

    const bots = room.players.filter((p) => p.isBot);
    if (bots.length === 0) return;

    const host = room.players.find((p) => p.id === room.hostId);

    // 1. Bot is Host in Setup -> pick non-repeating word (from custom pack if active!) & start
    if (room.phase === 'setup' && host?.isBot) {
      room.botTimer = setTimeout(() => {
        if (!rooms.has(room.code) || room.phase !== 'setup' || room.hostId !== host.id) return;
        const picked = sanitizeSecretWord(
          pickRandomWord(room.settings.category, room.usedSecretWords, room.customWords)
        );
        room.secretWord = picked;
        room.usedSecretWords.add(normalizePersian(picked));
        room.revealedLength = advanceRevealedLength(picked, 0);
        room.phase = 'clue';
        room.currentClue = null;
        room.lastRoundSummary = null;
        room.usedClueWords.clear();
        room.maxTableCombo = room.tableCombo;
        room.tournamentFinished = false;
        room.tournamentChampion = null;
        for (const p of room.players) {
          p.roundScore = 0;
          p.contactsCount = 0;
          p.disconnectsCount = 0;
          p.powerUpsUsed = 0;
          p.speedBonusEarned = false;
          p.powerUps = freshPowerUps();
        }
        addHistory(
          room,
          host.name,
          `کلمه مخفی انتخاب شد! راند ${room.roundNumber} با حرف «${picked.slice(0, room.revealedLength)}» شروع شد.`,
          'system'
        );
        broadcastRoomState(room);
        broadcastLobbyRooms();
        scheduleBotActions(room);
      }, 1400);
      return;
    }

    // 2. Phase Clue & No Active Clue -> a non-host bot thinks & posts a real Persian clue
    if (room.phase === 'clue' && !room.currentClue) {
      const guesserBots = bots.filter((b) => b.id !== room.hostId);
      if (guesserBots.length === 0) return;
      const prefix = room.secretWord.slice(0, room.revealedLength);

      const humanGuessers = room.players.filter(
        (p) => !p.isBot && !p.disconnected && p.id !== room.hostId
      );
      const delayMs = humanGuessers.length > 0 ? 5200 : 2100;

      room.botTimer = setTimeout(() => {
        if (!rooms.has(room.code) || room.phase !== 'clue' || room.currentClue) return;
        const bot = guesserBots[Math.floor(Math.random() * guesserBots.length)];
        const found = findBotClueByPrefix(room.settings.category, prefix, room.usedClueWords);
        if (found) {
          performPostClue(room, bot, found.clue, found.word);
        } else if (!room.usedClueWords.has(normalizePersian(room.secretWord))) {
          const fallbackClue = `کلمه‌ای که با «${prefix}» شروع می‌شود و الان روی میز است!`;
          performPostClue(room, bot, fallbackClue, room.secretWord);
        }
      }, delayMs);
      return;
    }

    // 3. Phase Clue & Active Clue exists -> another bot may hit Contact
    if (room.phase === 'clue' && room.currentClue && !room.currentClue.connectorId) {
      const eligibleBots = bots.filter(
        (b) => b.id !== room.hostId && b.id !== room.currentClue?.authorId
      );
      if (eligibleBots.length === 0) return;

      const authorIsHuman = !room.players.find((p) => p.id === room.currentClue?.authorId)?.isBot;
      const delayMs = authorIsHuman ? 2400 + Math.random() * 1400 : 3800 + Math.random() * 1800;

      room.botTimer = setTimeout(() => {
        if (
          !rooms.has(room.code) ||
          room.phase !== 'clue' ||
          !room.currentClue ||
          room.currentClue.connectorId
        ) {
          return;
        }
        const connectorBot = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
        room.currentClue.connectorId = connectorBot.id;
        room.currentClue.connectorName = connectorBot.name;
        room.currentClue.connectedAt = Date.now();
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
        if (
          !rooms.has(room.code) ||
          room.phase !== 'countdown' ||
          !room.currentClue ||
          room.hostId !== host.id
        ) {
          return;
        }
        const prefix = room.secretWord.slice(0, room.revealedLength);
        const candidates = findCandidateWordsByPrefix(prefix);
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

    // 5. Phase Submit -> any bot involved submits smoothly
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
          const prefix = room.secretWord.slice(0, room.revealedLength);
          if (Math.random() < 0.78) {
            performSubmitWord(room, bot, room.currentClue.underlyingWord);
          } else {
            const alts = findCandidateWordsByPrefix(prefix).filter(
              (w) => normalizePersian(w) !== normalizePersian(room.currentClue!.underlyingWord)
            );
            const pick =
              alts.length > 0 ? alts[Math.floor(Math.random() * alts.length)] : room.currentClue.underlyingWord;
            performSubmitWord(room, bot, pick);
          }
        }
      }, 1000 + Math.random() * 600);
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

    if (!hasAnyHumans(room)) {
      clearRoomTimers(room);
      for (const p of room.players) {
        if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
      }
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

    player.disconnected = true;
    player.ws = null;
    player.inVoice = false;

    // If all humans are disconnected right now, use a shorter 25s grace window so abandoned rooms clear swiftly
    const graceMs = room.hostId === player.id ? 35000 : 28000;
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
      const teamMode = isSolo ? false : Boolean(msg.teamMode);
      const customWords = isSolo ? [] : sanitizeCustomWords(msg.customWords);
      const customPackTitle =
        customWords.length > 0
          ? String(msg.customPackTitle ?? '').trim().slice(0, 28) || 'بسته سفارشی میزبان'
          : null;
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
        team: teamMode ? 'amber' : null,
        score: 0,
        roundScore: 0,
        contactsCount: 0,
        disconnectsCount: 0,
        powerUpsUsed: 0,
        speedBonusEarned: false,
        streak: 0,
        powerUps: freshPowerUps(),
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
        settings: {
          title,
          isPublic,
          mode,
          category,
          autoRotateHost,
          tournamentRounds,
          teamMode,
          customPackTitle,
          customPackCount: customWords.length,
        },
        customWords,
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
        maxTableCombo: 0,
        teamScores: { amber: 0, emerald: 0 },
        usedClueWords: new Set(),
        usedSecretWords: new Set(),
        suggestedWords: new Set(),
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
        if (bot1) {
          room.hostId = bot1.id;
          addHistory(
            room,
            'کافه هوشمند',
            `${bot1.name} و ${bot2?.name || 'ربات'} پشت میز نشستند. بازی تمرینی ۳ راندی آماده است!`,
            'system'
          );
        }
      } else {
        const extra = [
          teamMode ? 'رقابت تیمی' : '',
          customPackTitle ? `بسته «${customPackTitle}» (${customWords.length} کلمه)` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        addHistory(room, 'میزبان کافه', `اتاق «${title}» ساخته شد.${extra ? ` (${extra})` : ''}`, 'system');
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
        return sendRaw(client.ws, {
          type: 'error',
          message: 'ظرفیت میز تکمیل است؛ می‌توانید به‌عنوان تماشاگر وارد شوید.',
        });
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
        team: room.settings.teamMode ? assignBalancedTeam(room) : null,
        score: 0,
        roundScore: 0,
        contactsCount: 0,
        disconnectsCount: 0,
        powerUpsUsed: 0,
        speedBonusEarned: false,
        streak: 0,
        powerUps: freshPowerUps(),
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
      const teamLabel = player.team
        ? ` (${player.team === 'amber' ? 'تیم کهربا' : 'تیم زمرد'})`
        : '';
      addHistory(room, 'ورود', `${player.name}${teamLabel} پشت میز نشست.`, 'system');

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

      const existingPlayer = room.players.find(
        (p) => !p.isBot && p.reconnectToken === token && token.length > 0
      );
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

    // Spectator upgrades to a Player seat
    if (msg.type === 'room:take_seat') {
      if (!client.isSpectator) return;
      if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
        return sendRaw(client.ws, {
          type: 'error',
          message: 'در حال حاضر صندلی خالی پشت میز وجود ندارد.',
        });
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
        team: room.settings.teamMode ? assignBalancedTeam(room) : null,
        score: 0,
        roundScore: 0,
        contactsCount: 0,
        disconnectsCount: 0,
        powerUpsUsed: 0,
        speedBonusEarned: false,
        streak: 0,
        powerUps: freshPowerUps(),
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
      if (now - actor.lastChatAt < 450) {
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

    // 3D Floating Table Reaction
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

    // Typing indicator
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

    // Switch Team (allowed in setup or ended when teamMode is enabled)
    if (msg.type === 'room:switch_team') {
      if (!room.settings.teamMode) {
        return sendToPlayer(me, { type: 'error', message: 'حالت تیمی در این میز فعال نیست.' });
      }
      if (room.phase !== 'setup' && room.phase !== 'ended') {
        return sendToPlayer(me, { type: 'error', message: 'تغییر تیم فقط بین راندها ممکن است.' });
      }
      const requested: TeamId =
        msg.team === 'amber' || msg.team === 'emerald'
          ? msg.team
          : me.team === 'amber'
            ? 'emerald'
            : 'amber';
      me.team = requested;
      addHistory(
        room,
        'تغییر تیم',
        `${me.name} به ${requested === 'amber' ? 'تیم کهربا' : 'تیم زمرد'} پیوست.`,
        'system'
      );
      broadcastRoomState(room);
      return;
    }

    // ── Cafe Tactical Power Cards (Server-Authoritative!) ──
    if (msg.type === 'powerup:use') {
      const powerType = msg.powerType as PowerUpType;
      if (powerType !== 'freeze' && powerType !== 'shield' && powerType !== 'hint') {
        return sendToPlayer(me, { type: 'error', message: 'کارت قدرت نامعتبر است.' });
      }
      if (me.powerUps[powerType] <= 0) {
        return sendToPlayer(me, { type: 'error', message: 'شارژ این کارت قدرت در راند فعلی تمام شده است.' });
      }

      if (powerType === 'freeze') {
        if (room.phase === 'countdown' && room.currentClue && room.countdownEndsAt) {
          if (room.currentClue.freezeCount >= MAX_FREEZES_PER_CLUE) {
            return sendToPlayer(me, { type: 'error', message: 'حداکثر ۲ بار توقف زمان روی هر سرنخ مجاز است.' });
          }
          me.powerUps.freeze -= 1;
          me.powerUpsUsed += 1;
          room.currentClue.freezeCount += 1;
          const extraMs = 4000;
          room.countdownTotalMs += extraMs;
          room.countdownEndsAt += extraMs;
          scheduleCountdownFinishTimer(room, Math.max(500, room.countdownEndsAt - Date.now()));
          addHistory(room, 'توقف زمان', `${me.name} کارت «توقف زمان» زد (+۴ ثانیه به شمارش معکوس)!`, 'powerup');
          emitPowerUpEvent(
            room,
            'freeze',
            me,
            'توقف زمان فعال شد!',
            `${me.name} ساعت میز را +۴ ثانیه متوقف کرد`
          );
          broadcastRoomState(room);
          return;
        }
        if (room.phase === 'clue' && room.currentClue && room.currentClue.clueExpiresAt) {
          if (room.currentClue.freezeCount >= MAX_FREEZES_PER_CLUE) {
            return sendToPlayer(me, { type: 'error', message: 'حداکثر ۲ بار توقف زمان روی هر سرنخ مجاز است.' });
          }
          me.powerUps.freeze -= 1;
          me.powerUpsUsed += 1;
          room.currentClue.freezeCount += 1;
          const extraMs = 6000;
          room.currentClue.clueExpiresAt += extraMs;
          scheduleClueExpiryTimer(room, Math.max(500, room.currentClue.clueExpiresAt - Date.now()));
          addHistory(room, 'توقف زمان', `${me.name} مهلت سرنخ را +۶ ثانیه تمدید کرد!`, 'powerup');
          emitPowerUpEvent(
            room,
            'freeze',
            me,
            'تمدید زمان سرنخ!',
            `${me.name} +۶ ثانیه به مهلت سرنخ اضافه کرد`
          );
          broadcastRoomState(room);
          return;
        }
        return sendToPlayer(me, {
          type: 'error',
          message: 'کارت «توقف زمان» هنگام شمارش معکوس یا سرنخ تایمردار قابل استفاده است.',
        });
      }

      if (powerType === 'shield') {
        if (isHost) {
          return sendToPlayer(me, { type: 'error', message: 'کارت «سپر کانتکت» مخصوص حدس‌زنندگان میز است.' });
        }
        if ((room.phase !== 'clue' && room.phase !== 'countdown') || !room.currentClue) {
          return sendToPlayer(me, { type: 'error', message: 'برای نصب سپر باید سرنخ فعالی روی میز باشد.' });
        }
        if (room.currentClue.shielded) {
          return sendToPlayer(me, { type: 'error', message: 'این سرنخ از قبل دارای سپر فعال است.' });
        }
        me.powerUps.shield -= 1;
        me.powerUpsUsed += 1;
        room.currentClue.shielded = true;
        addHistory(
          room,
          'سپر کانتکت',
          `${me.name} گنبد «سپر کانتکت» را روی سرنخ فعال نصب کرد (دفع ۱ دیس‌کانکت)!`,
          'powerup'
        );
        emitPowerUpEvent(
          room,
          'shield',
          me,
          'سپر طلایی کانتکت نصب شد!',
          `${me.name} یک دیس‌کانکت میزبان را خنثی خواهد کرد`
        );
        broadcastRoomState(room);
        return;
      }

      if (powerType === 'hint') {
        if (room.phase !== 'clue' && room.phase !== 'countdown') {
          return sendToPlayer(me, { type: 'error', message: 'کارت «الهام کافه» در حین راند فعال قابل استفاده است.' });
        }
        if (isHost) {
          if (!room.currentClue) {
            return sendToPlayer(me, { type: 'error', message: 'میزبان هنگام وجود سرنخ فعال می‌تواند از الهام استفاده کند.' });
          }
          me.powerUps.hint -= 1;
          me.powerUpsUsed += 1;
          const target = room.currentClue.underlyingWord;
          const visibleCount = countVisibleLetters(target);
          const lastChar = target.trim().slice(-1);
          const privateTip = `الهام میزبان: کلمه سرنخ ${visibleCount} حرف دارد و با «${lastChar}» تمام می‌شود!`;
          sendToPlayer(me, { type: 'host:hint_reveal', message: privateTip });
          addHistory(room, 'الهام کافه', `${me.name} (میزبان) از کارت الهام برای ردیابی سرنخ استفاده کرد!`, 'powerup');
          emitPowerUpEvent(room, 'hint', me, 'چشم عقاب میزبان!', `${me.name} یک نشانه مخفی از کلمه سرنخ دریافت کرد`);
          broadcastRoomState(room);
          return;
        }
        if (!room.secretWord) return;
        me.powerUps.hint -= 1;
        me.powerUpsUsed += 1;
        const visibleCount = countVisibleLetters(room.secretWord);
        const lastChar = room.secretWord.trim().slice(-1);
        const hintSummary = `کلمه مخفی ${visibleCount} حرفی است و با حرف «${lastChar}» تمام می‌شود`;
        if (room.currentClue) {
          room.currentClue.hintNote = hintSummary;
        }
        addHistory(room, 'الهام کافه', `${me.name} کارت الهام زد: ${hintSummary}!`, 'powerup');
        emitPowerUpEvent(room, 'hint', me, 'الهام کافه روشن شد!', hintSummary);
        broadcastRoomState(room);
        return;
      }
    }

    // ── Host Controls (Live Settings, Custom Pack, Transfer Host, Kick) ──

    if (msg.type === 'room:update_settings') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند تنظیمات اتاق را تغییر دهد.' });
      }
      if (typeof msg.title === 'string' && msg.title.trim()) {
        room.settings.title = msg.title.trim().slice(0, 32);
      }
      if (typeof msg.isPublic === 'boolean') {
        room.settings.isPublic = msg.isPublic;
      }
      if (msg.mode !== undefined) {
        room.settings.mode = sanitizeMode(msg.mode);
        room.countdownTotalMs = computeCountdownMs(room);
      }
      if (msg.category !== undefined) {
        room.settings.category = sanitizeCategory(msg.category);
      }
      if (typeof msg.autoRotateHost === 'boolean') {
        room.settings.autoRotateHost = msg.autoRotateHost;
      }
      if (msg.tournamentRounds !== undefined) {
        room.settings.tournamentRounds = sanitizeTournamentRounds(msg.tournamentRounds);
      }
      if (typeof msg.teamMode === 'boolean' && msg.teamMode !== room.settings.teamMode) {
        room.settings.teamMode = msg.teamMode;
        ensureTeamsAssigned(room);
        if (!msg.teamMode) {
          room.teamScores = { amber: 0, emerald: 0 };
        }
      }
      addHistory(room, 'تنظیمات اتاق', `${me.name} تنظیمات میز را به‌روزرسانی کرد.`, 'system');
      broadcastRoomState(room);
      broadcastLobbyRooms();
      return;
    }

    if (msg.type === 'room:set_custom_pack') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند بسته کلمات سفارشی را تغییر دهد.' });
      }
      const cleaned = sanitizeCustomWords(msg.words);
      if (cleaned.length === 0) {
        room.customWords = [];
        room.settings.customPackTitle = null;
        room.settings.customPackCount = 0;
        addHistory(room, 'واژه‌نامه میز', 'بسته کلمات سفارشی برداشته شد و واژه‌نامه استاندارد فعال است.', 'system');
      } else {
        const packTitle = String(msg.title ?? '').trim().slice(0, 28) || 'بسته سفارشی میزبان';
        room.customWords = cleaned;
        room.settings.customPackTitle = packTitle;
        room.settings.customPackCount = cleaned.length;
        addHistory(room, 'واژه‌نامه میز', `بسته سفارشی «${packTitle}» (${cleaned.length} کلمه) روی میز فعال شد!`, 'system');
      }
      broadcastRoomState(room);
      broadcastLobbyRooms();
      return;
    }

    if (msg.type === 'room:transfer_host') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند میزبانی را منتقل کند.' });
      }
      const targetId = String(msg.targetPlayerId ?? '');
      const target = room.players.find((p) => p.id === targetId && !p.disconnected);
      if (!target || target.id === me.id) {
        return sendToPlayer(me, { type: 'error', message: 'بازیکن هدف برای انتقال میزبانی معتبر نیست.' });
      }
      room.hostId = target.id;
      if (room.phase !== 'setup' && room.phase !== 'ended') {
        clearRoomTimers(room);
        room.currentClue = null;
        room.countdownEndsAt = null;
        room.submitEndsAt = null;
        room.secretWord = '';
        room.revealedLength = 0;
        room.phase = 'setup';
      }
      addHistory(room, 'انتقال میزبانی', `${me.name} تاج میزبانی را به ${target.name} واگذار کرد.`, 'system');
      broadcastRoomState(room);
      broadcastLobbyRooms();
      scheduleBotActions(room);
      return;
    }

    if (msg.type === 'room:kick_player') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند بازیکنی را اخراج کند.' });
      }
      const targetId = String(msg.targetPlayerId ?? '');
      if (targetId === me.id) {
        return sendToPlayer(me, { type: 'error', message: 'نمی‌توانید خودتان را اخراج کنید.' });
      }
      const target = room.players.find((p) => p.id === targetId);
      if (!target) {
        return sendToPlayer(me, { type: 'error', message: 'بازیکن مورد نظر روی میز نیست.' });
      }
      if (!target.isBot && target.ws) {
        const targetClient = clients.get(target.ws);
        if (targetClient) {
          targetClient.roomCode = null;
          targetClient.isSpectator = false;
        }
        sendRaw(target.ws, {
          type: 'room:kicked',
          message: `میزبان (${me.name}) شما را از اتاق خارج کرد.`,
        });
      }
      removePlayerPermanently(room, target.id, 'توسط میزبان از میز خارج شد.');
      return;
    }

    // Add / Remove Smart Cafe Bot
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
      const nonHostBots = room.players.filter((p) => p.isBot && p.id !== room.hostId);
      const bots = nonHostBots.length > 0 ? nonHostBots : room.players.filter((p) => p.isBot);
      if (bots.length === 0) return;
      const targetBot = bots[bots.length - 1];
      removePlayerPermanently(room, targetBot.id, 'توسط میزبان از میز برداشته شد.');
      return;
    }

    // Host requests a random Persian word suggestion (non-repeating & custom-pack aware!)
    if (msg.type === 'room:suggest_word') {
      if (!isHost) return;
      const exclude = new Set<string>([...room.usedSecretWords, ...room.suggestedWords]);
      let suggestion = pickRandomWord(room.settings.category, exclude, room.customWords);
      const normSug = normalizePersian(suggestion);
      if (exclude.has(normSug) && room.suggestedWords.size > 0) {
        room.suggestedWords.clear();
        suggestion = pickRandomWord(room.settings.category, room.usedSecretWords, room.customWords);
      }
      room.suggestedWords.add(normalizePersian(suggestion));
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
      const word = sanitizeSecretWord(String(msg.secret ?? ''));
      if (normalizePersian(word).length < 2) {
        return sendToPlayer(me, { type: 'error', message: 'کلمه مخفی باید حداقل ۲ حرف فارسی باشد.' });
      }
      room.secretWord = word;
      room.revealedLength = advanceRevealedLength(word, 0);
      broadcastRoomState(room);
      return;
    }

    // Host starts the round (Bug #5 fix: strict setup-only phase guard + timer reset)
    if (msg.type === 'room:start') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند مسابقه را شروع کند.' });
      }
      if (room.phase !== 'setup') {
        return sendToPlayer(me, { type: 'error', message: 'راند در حال حاضر شروع شده است.' });
      }
      if (!room.secretWord) {
        return sendToPlayer(me, { type: 'error', message: 'ابتدا کلمه مخفی را ثبت کنید.' });
      }
      clearRoomTimers(room);
      room.usedSecretWords.add(normalizePersian(room.secretWord));
      room.phase = 'clue';
      room.currentClue = null;
      room.lastRoundSummary = null;
      room.usedClueWords.clear();
      room.maxTableCombo = room.tableCombo;
      room.tournamentFinished = false;
      room.tournamentChampion = null;
      for (const p of room.players) {
        p.roundScore = 0;
        p.contactsCount = 0;
        p.disconnectsCount = 0;
        p.powerUpsUsed = 0;
        p.speedBonusEarned = false;
        p.powerUps = freshPowerUps();
      }
      addHistory(
        room,
        'شروع راند',
        `راند ${room.roundNumber} آغاز شد! حرف اول: «${room.secretWord.slice(0, room.revealedLength)}»`,
        'system'
      );
      broadcastRoomState(room);
      broadcastLobbyRooms();
      scheduleBotActions(room);
      return;
    }

    // Player posts a clue (Bug #3 fix: block duplicates, prefix-only words, and verbatim spoilers)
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
      const underlyingWord = sanitizeSecretWord(String(msg.word ?? ''));
      if (!clueText || !underlyingWord) {
        return sendToPlayer(me, { type: 'error', message: 'هم راهنمایی و هم کلمه ذهنی الزامی است.' });
      }

      const revealedPrefix = room.secretWord.slice(0, room.revealedLength);
      const normUnderlying = normalizePersian(underlyingWord);
      const normPrefix = normalizePersian(revealedPrefix);
      const normSecret = normalizePersian(room.secretWord);

      if (!normUnderlying.startsWith(normPrefix)) {
        return sendToPlayer(me, {
          type: 'error',
          message: `کلمه ذهنی شما باید با «${revealedPrefix}» شروع شود.`,
        });
      }
      if (normUnderlying.length <= normPrefix.length && normUnderlying !== normSecret) {
        return sendToPlayer(me, {
          type: 'error',
          message: 'کلمه ذهنی باید طولانی‌تر از حروف فاش‌شده فعلی باشد.',
        });
      }
      if (room.usedClueWords.has(normUnderlying)) {
        return sendToPlayer(me, {
          type: 'error',
          message: `کلمه «${underlyingWord}» قبلاً در این راند استفاده شده است؛ کلمه جدیدی انتخاب کنید.`,
        });
      }
      if (normUnderlying.length >= 3 && normalizePersian(clueText).includes(normUnderlying)) {
        return sendToPlayer(me, {
          type: 'error',
          message: 'متن راهنمایی نباید شامل خود کلمه ذهنی باشد!',
        });
      }

      performPostClue(room, me, clueText, underlyingWord);
      return;
    }

    // Player hits Contact! (Bug #4 fix: explicit connectorId race guard)
    if (msg.type === 'room:connect') {
      if (isHost) {
        return sendToPlayer(me, { type: 'error', message: 'میزبان نمی‌تواند کانتکت بزند.' });
      }
      if (room.phase !== 'clue' || !room.currentClue || room.currentClue.connectorId) {
        return sendToPlayer(me, { type: 'error', message: 'سرنخ فعالی برای کانتکت وجود ندارد.' });
      }
      if (room.currentClue.authorId === me.id) {
        return sendToPlayer(me, {
          type: 'error',
          message: 'طراح سرنخ نمی‌تواند روی سرنخ خودش کانتکت بزند.',
        });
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
      const guess = sanitizeSecretWord(String(msg.guess ?? ''));
      if (!guess) return;
      performDisconnectGuess(room, me, guess);
      return;
    }

    // Blind simultaneous submission (Bug #4 fix: prevent double submission!)
    if (msg.type === 'room:submit_word') {
      if (room.phase !== 'submit' || !room.currentClue) {
        return sendToPlayer(me, { type: 'error', message: 'الان زمان ثبت کلمه نهایی نیست.' });
      }
      const clue = room.currentClue;
      if (me.id !== clue.authorId && me.id !== clue.connectorId) {
        return sendToPlayer(me, {
          type: 'error',
          message: 'فقط طراح سرنخ و کانتکت‌زننده کلمه را ثبت می‌کنند.',
        });
      }
      if (clue.submittedBy.has(me.id)) {
        return sendToPlayer(me, { type: 'error', message: 'کلمه شما قبلاً ثبت شده است.' });
      }

      const word = sanitizeSecretWord(String(msg.word ?? ''));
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

    // Next round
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
        room.maxTableCombo = 0;
        room.teamScores = { amber: 0, emerald: 0 };
        room.usedSecretWords.clear();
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
        p.powerUpsUsed = 0;
        p.speedBonusEarned = false;
        p.powerUps = freshPowerUps();
      }

      addHistory(room, 'راند جدید', `آماده‌سازی راند ${room.roundNumber}...`, 'system');
      broadcastRoomState(room);
      broadcastLobbyRooms();
      scheduleBotActions(room);
      return;
    }

    // Host ends round early (Bug #6 fix: forbid ending setup or already-ended rounds!)
    if (msg.type === 'room:end_game') {
      if (!isHost) {
        return sendToPlayer(me, { type: 'error', message: 'فقط میزبان می‌تواند راند را پایان دهد.' });
      }
      if (room.phase === 'ended' || room.phase === 'setup') {
        return sendToPlayer(me, { type: 'error', message: 'راند فعالی برای پایان دادن وجود ندارد.' });
      }
      finalizeRound(room, 'aborted', 'این راند توسط میزبان به پایان رسید.');
      return;
    }

    sendToPlayer(me, { type: 'error', message: 'دستور ناشناخته.' });
  }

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
  heartbeat.unref?.();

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
  roomGc.unref?.();

  let viteServer: { close: () => Promise<void> } | null = null;
  if (attachVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else if (IS_PROD) {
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

  await new Promise<void>((resolve) => {
    server.listen(targetPort, '0.0.0.0', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : targetPort;

  const close = async () => {
    clearInterval(heartbeat);
    clearInterval(roomGc);
    for (const room of rooms.values()) {
      clearRoomTimers(room);
      for (const p of room.players) {
        if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
      }
    }
    rooms.clear();
    for (const ws of clients.keys()) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    }
    clients.clear();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (viteServer) await viteServer.close();
  };

  return { server, wss, port: actualPort, close };
}

if (process.env.CONTACT_NO_AUTOSTART !== '1') {
  createContactServer()
    .then((handle) => {
      console.log(`Contact 3D server listening on http://localhost:${handle.port}`);
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
