import type { DailyMissionProgress, PlayerProgressionState, RoundSummary } from './types.ts';

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    id: 'first_win',
    title: 'اولین پیروزی کافه',
    description: 'برنده شدن در اولین راند بازی کانتکت',
    icon: '☕',
  },
  {
    id: 'combo_master',
    title: 'استاد کمبو',
    description: 'رسیدن به کمبوی ×۲ تله‌پاتی روی میز',
    icon: '🔥',
  },
  {
    id: 'speed_demon',
    title: 'واکنش برق‌آسا',
    description: 'کسب جایزه سرعتی در کانتکت یا دیس‌کانکت',
    icon: '⚡',
  },
  {
    id: 'disconnect_hunter',
    title: 'شکارچی دیس‌کانکت',
    description: 'انجام حداقل ۲ دیس‌کانکت موفق در یک راند',
    icon: '🎯',
  },
  {
    id: 'tactician',
    title: 'تاکتیسین کافه',
    description: 'استفاده هوشمندانه از کارت‌های قدرت در بازی',
    icon: '🛡️',
  },
  {
    id: 'cup_champion',
    title: 'قهرمان کاپ',
    description: 'کسب مقام اول در یک مینی‌مسابقه کاپ ۳ یا ۵ راندی',
    icon: '🏆',
  },
  {
    id: 'team_mvp',
    title: 'ستاره تیمی',
    description: 'پیروزی در یک رقابت تیمی دوگروهه کافه',
    icon: '🤝',
  },
  {
    id: 'deck_creator',
    title: 'خالق واژه‌نامه',
    description: 'ساخت یا بازی با یک بسته کلمات سفارشی',
    icon: '📜',
  },
];

const RANK_TITLES = [
  { minLevel: 1, title: 'مهمان تازه‌وارد' },
  { minLevel: 3, title: 'هم‌نشین کافه' },
  { minLevel: 5, title: 'باریستای واژه‌ها' },
  { minLevel: 8, title: 'ذهن‌خوان شبانه' },
  { minLevel: 12, title: 'استاد تله‌پاتی' },
  { minLevel: 17, title: 'شکارچی دیس‌کانکت' },
  { minLevel: 25, title: 'افسانه کافه کانتکت' },
];

export function getTodayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateLevelFromXp(xp: number): {
  level: number;
  rankTitle: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  // Smooth curve: Level 1 -> 0, Level 2 -> 120, Level 3 -> 280, Level 4 -> 480...
  let level = 1;
  let threshold = 0;
  let step = 120;
  while (safeXp >= threshold + step && level < 99) {
    threshold += step;
    level += 1;
    step = Math.round(step + 40);
  }
  const currentLevelXp = safeXp - threshold;
  const nextLevelXp = step;
  const progressPct = Math.min(100, Math.round((currentLevelXp / nextLevelXp) * 100));

  let rankTitle = RANK_TITLES[0].title;
  for (const r of RANK_TITLES) {
    if (level >= r.minLevel) rankTitle = r.title;
  }

  return { level, rankTitle, currentLevelXp, nextLevelXp, progressPct };
}

export function createDefaultProgression(today = getTodayKey()): PlayerProgressionState {
  return {
    xp: 0,
    level: 1,
    currentWinStreak: 0,
    badges: [],
    dailyDate: today,
    dailyCounts: { rounds: 0, contacts: 0, powerups: 0, wins: 0 },
    claimedMissionIds: [],
  };
}

export function normalizeProgressionForToday(
  state: PlayerProgressionState,
  today = getTodayKey()
): PlayerProgressionState {
  if (state.dailyDate === today) {
    return {
      ...state,
      level: calculateLevelFromXp(state.xp).level,
      badges: Array.from(new Set(state.badges || [])).slice(0, 16),
      claimedMissionIds: Array.from(new Set(state.claimedMissionIds || [])).slice(0, 6),
    };
  }
  return {
    ...state,
    level: calculateLevelFromXp(state.xp).level,
    badges: Array.from(new Set(state.badges || [])).slice(0, 16),
    dailyDate: today,
    dailyCounts: { rounds: 0, contacts: 0, powerups: 0, wins: 0 },
    claimedMissionIds: [],
  };
}

export function getDailyMissions(state: PlayerProgressionState): DailyMissionProgress[] {
  const normalized = normalizeProgressionForToday(state);
  const c = normalized.dailyCounts;
  const claimed = new Set(normalized.claimedMissionIds);

  return [
    {
      id: 'daily_rounds',
      title: 'گرم کردن میز کافه',
      description: '۲ راند کامل را تا پایان بازی کنید',
      target: 2,
      progress: Math.min(2, c.rounds),
      xpReward: 60,
      claimed: claimed.has('daily_rounds'),
    },
    {
      id: 'daily_contacts',
      title: 'تله‌پاتی هماهنگ',
      description: '۳ کانتکت موفق در بازی‌های امروز ثبت کنید',
      target: 3,
      progress: Math.min(3, c.contacts),
      xpReward: 80,
      claimed: claimed.has('daily_contacts'),
    },
    {
      id: 'daily_powerups',
      title: 'بازی تاکتیکی',
      description: 'حداقل ۱ بار از کارت‌های قدرت کافه استفاده کنید',
      target: 1,
      progress: Math.min(1, c.powerups),
      xpReward: 55,
      claimed: claimed.has('daily_powerups'),
    },
  ];
}

export function applyRoundToProgression(
  prev: PlayerProgressionState,
  summary: RoundSummary,
  myPlayerId: string
): {
  next: PlayerProgressionState;
  xpEarned: number;
  newlyUnlockedBadges: BadgeDefinition[];
} {
  const base = normalizeProgressionForToday(prev);
  const stat = summary.playerStats[myPlayerId];
  if (!stat) {
    return { next: base, xpEarned: 0, newlyUnlockedBadges: [] };
  }

  const xpEarned =
    25 +
    Math.min(150, Math.round(stat.scoreEarned * 0.6)) +
    (stat.won ? 40 : 0) +
    stat.contactsCount * 10 +
    stat.disconnectsCount * 10;

  const badgeSet = new Set(base.badges);
  const newlyUnlocked: BadgeDefinition[] = [];
  const grant = (id: string) => {
    if (!badgeSet.has(id) && badgeSet.size < 16) {
      badgeSet.add(id);
      const def = BADGE_DEFINITIONS.find((b) => b.id === id);
      if (def) newlyUnlocked.push(def);
    }
  };

  if (stat.won) grant('first_win');
  if (summary.maxTableCombo >= 3) grant('combo_master');
  if (stat.speedBonusEarned) grant('speed_demon');
  if (stat.disconnectsCount >= 2) grant('disconnect_hunter');
  if (stat.powerUpsUsed >= 1) grant('tactician');
  if (summary.tournamentFinished && summary.tournamentChampion?.id === myPlayerId) {
    grant('cup_champion');
  }
  if (summary.teamMode && stat.won) grant('team_mvp');
  if (summary.usedCustomPack) grant('deck_creator');

  const nextXp = Math.min(200000, base.xp + xpEarned);
  const next: PlayerProgressionState = {
    xp: nextXp,
    level: calculateLevelFromXp(nextXp).level,
    currentWinStreak: stat.won ? base.currentWinStreak + 1 : 0,
    badges: Array.from(badgeSet),
    dailyDate: base.dailyDate,
    dailyCounts: {
      rounds: base.dailyCounts.rounds + (summary.winnerSide === 'aborted' ? 0 : 1),
      contacts: base.dailyCounts.contacts + stat.contactsCount,
      powerups: base.dailyCounts.powerups + stat.powerUpsUsed,
      wins: base.dailyCounts.wins + (stat.won ? 1 : 0),
    },
    claimedMissionIds: [...base.claimedMissionIds],
  };

  return { next, xpEarned, newlyUnlockedBadges: newlyUnlocked };
}

export function claimDailyMission(
  prev: PlayerProgressionState,
  missionId: string
): { next: PlayerProgressionState; xpGranted: number } {
  const base = normalizeProgressionForToday(prev);
  const missions = getDailyMissions(base);
  const target = missions.find((m) => m.id === missionId);
  if (!target || target.claimed || target.progress < target.target) {
    return { next: base, xpGranted: 0 };
  }
  const nextXp = Math.min(200000, base.xp + target.xpReward);
  return {
    xpGranted: target.xpReward,
    next: {
      ...base,
      xp: nextXp,
      level: calculateLevelFromXp(nextXp).level,
      claimedMissionIds: [...base.claimedMissionIds, missionId],
    },
  };
}
