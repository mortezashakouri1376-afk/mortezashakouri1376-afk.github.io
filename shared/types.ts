export type GameMode = 'classic' | 'blitz' | 'category';

export type GamePhase = 'setup' | 'clue' | 'countdown' | 'submit' | 'ended';

export type GraphicsPreference = 'auto' | 'turbo';
export type ActiveGraphicsTier = 'high' | 'balanced' | 'turbo';

export type CafeThemeId = 'cozy' | 'rainy' | 'neon' | 'sunset';

export type TeamId = 'amber' | 'emerald';

export type PowerUpType = 'freeze' | 'shield' | 'hint';

export interface PowerUpCharges {
  freeze: number;
  shield: number;
  hint: number;
}

export interface PowerUpEvent {
  id: string;
  powerType: PowerUpType;
  playerId: string;
  playerName: string;
  title: string;
  message: string;
  at: number;
}

export interface CustomWordPack {
  id: string;
  title: string;
  words: string[];
  updatedAt: number;
}

export interface AudioMixerSettings {
  sfx: number;
  ambience: number;
  voice: number;
  muted: boolean;
}

export interface DailyMissionProgress {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  xpReward: number;
  claimed: boolean;
}

export interface PlayerProgressionState {
  xp: number;
  level: number;
  currentWinStreak: number;
  badges: string[];
  dailyDate: string;
  dailyCounts: {
    rounds: number;
    contacts: number;
    powerups: number;
    wins: number;
  };
  claimedMissionIds: string[];
}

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
  team: TeamId | null;
  score: number;
  roundScore: number;
  contactsCount: number;
  disconnectsCount: number;
  powerUpsUsedCount?: number;
  streak: number;
  powerUps: PowerUpCharges;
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
  shielded: boolean;
  freezeCount: number;
  hintNote: string | null;
}

export interface HistoryItem {
  id: number;
  author: string;
  text: string;
  kind: 'system' | 'clue' | 'contact' | 'disconnect' | 'success' | 'fail' | 'win' | 'powerup';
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

export interface TournamentChampion {
  id: string;
  name: string;
  avatar: string;
  score: number;
  team?: TeamId | null;
}

export interface RoundPlayerStat {
  name: string;
  avatar: string;
  team: TeamId | null;
  role: 'host' | 'player';
  won: boolean;
  scoreEarned: number;
  totalScore: number;
  contactsCount: number;
  disconnectsCount: number;
  powerUpsUsed: number;
  speedBonusEarned: boolean;
}

export interface RoundSummary {
  roundId: string;
  roundNumber: number;
  roomCode: string;
  mode: GameMode;
  category: WordCategoryId;
  teamMode: boolean;
  winningTeam: TeamId | 'draw' | null;
  teamScores: { amber: number; emerald: number };
  secretWord: string;
  winnerSide: 'players' | 'host' | 'aborted';
  winnerMessage: string;
  nextHostId: string | null;
  tournamentFinished: boolean;
  tournamentChampion: TournamentChampion | null;
  usedCustomPack: boolean;
  maxTableCombo: number;
  playerStats: Record<string, RoundPlayerStat>;
}

export interface RoomSettings {
  title: string;
  isPublic: boolean;
  mode: GameMode;
  category: WordCategoryId;
  autoRotateHost: boolean;
  tournamentRounds: 0 | 3 | 5;
  teamMode: boolean;
  customPackTitle: string | null;
  customPackCount: number;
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
  hostPrivateSecret: string | null;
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
  teamScores: { amber: number; emerald: number };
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
  teamMode: boolean;
  hasCustomPack: boolean;
}

export interface CafeThemeMeta {
  id: CafeThemeId;
  label: string;
  description: string;
  accent: string;
}

export const CAFE_THEMES: CafeThemeMeta[] = [
  {
    id: 'cozy',
    label: 'کافه کهربایی',
    description: 'نور گرم فانوس، چوب گردو و فضای دنج شبانه',
    accent: '#D98A36',
  },
  {
    id: 'rainy',
    label: 'شب بارانی',
    description: 'نور آبی بارانی و بارش آرام قطرات پشت شیشه کافه',
    accent: '#5CA8E8',
  },
  {
    id: 'neon',
    label: 'لانژ نئون',
    description: 'فضای مدرن نیمه‌شب با نور بنفش و فیروزه‌ای',
    accent: '#A87BFF',
  },
  {
    id: 'sunset',
    label: 'غروب قهوه‌ای',
    description: 'نور نارنجی غروب و گرمای اسپرسو روی میز چوبی',
    accent: '#E2744B',
  },
];

export const POWERUP_META: Record<
  PowerUpType,
  { id: PowerUpType; label: string; icon: string; description: string; color: string }
> = {
  freeze: {
    id: 'freeze',
    label: 'توقف زمان',
    icon: '❄️',
    description: 'افزودن +۴ ثانیه به شمارش معکوس یا +۶ ثانیه به مهلت سرنخ',
    color: '#5CC9F5',
  },
  shield: {
    id: 'shield',
    label: 'سپر کانتکت',
    icon: '🛡️',
    description: 'نصب گنبد طلایی روی سرنخ فعال برای خنثی‌سازی ۱ دیس‌کانکت میزبان',
    color: '#F0A94F',
  },
  hint: {
    id: 'hint',
    label: 'الهام کافه',
    icon: '💡',
    description: 'نمایش تعداد حروف و حرف پایانی کلمه مخفی (یا سرنخ برای میزبان)',
    color: '#2EA87E',
  },
};

export const TEAM_META: Record<TeamId, { id: TeamId; label: string; color: string }> = {
  amber: {
    id: 'amber',
    label: 'تیم کهربا',
    color: '#F0A94F',
  },
  emerald: {
    id: 'emerald',
    label: 'تیم زمرد',
    color: '#2EA87E',
  },
};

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
