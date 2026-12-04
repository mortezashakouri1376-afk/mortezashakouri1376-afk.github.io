export type GameMode = 'classic' | 'blitz' | 'category';

export type GamePhase = 'setup' | 'clue' | 'countdown' | 'submit' | 'ended';

export type GraphicsPreference = 'auto' | 'turbo';
export type ActiveGraphicsTier = 'high' | 'balanced' | 'turbo';

export type WordCategoryId =
  | 'general'
  | 'cinema'
  | 'geography'
  | 'food'
  | 'science'
  | 'sports';

export interface WordCategoryMeta {
  id: WordCategoryId;
  label: string;
  description: string;
}

export interface PlayerState {
  id: string;
  name: string;
  avatar: string;
  color: string;
  photoURL?: string;
  uid?: string | null;
  score: number;
  roundScore: number;
  contactsCount: number;
  disconnectsCount: number;
  streak: number;
  isBot?: boolean;
  disconnected: boolean;
  inVoice: boolean;
  muted: boolean;
}

export interface SpectatorState {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export interface ActiveClueState {
  playerId: string;
  playerName: string;
  clueText: string;
  createdAt: number;
  clueExpiresAt: number | null;
}

export interface HistoryItem {
  id: number;
  author: string;
  text: string;
  kind: 'system' | 'clue' | 'contact' | 'disconnect' | 'success' | 'fail' | 'win';
  at: number;
}

export interface ChatReplyRef {
  id: number;
  name: string;
  text: string;
}

export interface ChatMessage {
  id: number;
  playerId: string;
  name: string;
  avatar: string;
  color: string;
  text: string;
  at: number;
  replyTo?: ChatReplyRef | null;
}

export interface ReactionBurst {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  color: string;
  targetPlayerId?: string | null;
  at: number;
}

export interface ComboEvent {
  id: string;
  title: string;
  subtitle: string;
  multiplier: number;
  bonusPoints: number;
  kind: 'combo' | 'speed' | 'disconnect' | 'champion';
  at: number;
}

export interface RoundSummary {
  roundId: string;
  roundNumber: number;
  roomCode: string;
  mode: GameMode;
  category: WordCategoryId;
  secretWord: string;
  winnerSide: 'players' | 'host' | 'aborted';
  winnerMessage: string;
  nextHostId: string | null;
  playerStats: Record<
    string,
    {
      role: 'host' | 'player';
      won: boolean;
      scoreEarned: number;
      contactsCount: number;
      disconnectsCount: number;
    }
  >;
}

export interface RoomSettings {
  title: string;
  isPublic: boolean;
  mode: GameMode;
  category: WordCategoryId;
  autoRotateHost: boolean;
  tournamentRounds: 0 | 3 | 5;
}

export interface TournamentChampion {
  id: string;
  name: string;
  avatar: string;
  score: number;
}

export interface RoomState {
  code: string;
  settings: RoomSettings;
  roundNumber: number;
  hostId: string;
  phase: GamePhase;
  hasSecret: boolean;
  wordLength: number;
  revealedPrefix: string;
  revealedWord: string | null;
  currentClue: ActiveClueState | null;
  connectedPlayerId: string | null;
  countdownEndsAt: number | null;
  countdownTotalMs: number;
  submitEndsAt: number | null;
  submittedPlayerIds: string[];
  winnerMessage: string;
  lastRoundSummary: RoundSummary | null;
  tableCombo: number;
  dynamicPressureLevel: number;
  tournamentFinished: boolean;
  tournamentChampion: TournamentChampion | null;
  players: PlayerState[];
  spectators: SpectatorState[];
  history: HistoryItem[];
  serverNow: number;
}

export interface PublicRoomSummary {
  code: string;
  title: string;
  hostName: string;
  mode: GameMode;
  category: WordCategoryId;
  phase: GamePhase;
  playerCount: number;
  spectatorCount: number;
  maxPlayers: number;
  roundNumber: number;
  tournamentRounds: 0 | 3 | 5;
}

export const AVATARS = ['☕', '🦊', '🦉', '🎩', '🌙', '🎭', '🎻', '🕯️', '🐈‍⬛', '🦁', '♟️', '🌿'] as const;

export const PLAYER_COLORS = [
  '#D98A36', // Warm Amber
  '#2EA87E', // Emerald Leaf
  '#E06D53', // Terracotta Ember
  '#5B9BD5', // Midnight Blue
  '#C879A6', // Dusty Rose
  '#C9A227', // Brass Gold
  '#4EA8A3', // Deep Teal
  '#9A7FD1', // Velvet Plum
] as const;

export const REACTION_EMOJIS = ['☕', '⚡', '🔥', '👏', '😂', '🧠'] as const;

export const QUICK_CHAT_PHRASES = [
  'کانتکت آماده است!',
  'سرنخ فوق‌العاده بود 👏',
  'یه کم واضح‌تر بگو!',
  'نزدیک بود دیس‌کانکت شه 😅',
  'آفرین میزبان!',
  'دست بعدی بریم ☕',
] as const;

export const WORD_CATEGORIES: WordCategoryMeta[] = [
  { id: 'general', label: 'عمومی و آزاد', description: 'همه کلمات روزمره و خلاقانه فارسی' },
  { id: 'cinema', label: 'فیلم و هنر', description: 'سینما، موسیقی، تئاتر و ادبیات' },
  { id: 'geography', label: 'جغرافیا و سفر', description: 'شهرها، کشورها و طبیعت' },
  { id: 'food', label: 'خوراکی و کافه', description: 'غذاها، نوشیدنی‌ها و دسرها' },
  { id: 'science', label: 'علم و فناوری', description: 'نجوم، دیجیتال و اختراعات' },
  { id: 'sports', label: 'ورزش و سرگرمی', description: 'رشته‌های ورزشی و بازی‌ها' },
];
