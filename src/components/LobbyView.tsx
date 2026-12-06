import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Bot,
  Check,
  Coffee,
  DoorOpen,
  Eye,
  FolderPlus,
  Globe,
  Lock,
  Palette,
  Plus,
  RotateCw,
  Sliders,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  AVATARS,
  CAFE_THEMES,
  PLAYER_COLORS,
  WORD_CATEGORIES,
  type CafeThemeId,
  type CustomWordPack,
  type GameMode,
  type GraphicsPreference,
  type PlayerProgressionState,
  type PublicRoomSummary,
  type WordCategoryId,
} from '../../shared/types';
import {
  BADGE_DEFINITIONS,
  calculateLevelFromXp,
  getDailyMissions,
} from '../../shared/progression';
import type { PublicPlayerProfile } from '../lib/firebase';

const RANDOM_GUEST_NAMES = ['آرش کافه', 'باران شب', 'کیان', 'مهسا', 'سپهر', 'نگار', 'پارسا', 'تارا'];

interface LobbyViewProps {
  connected: boolean;
  playerName: string;
  setPlayerName: (v: string) => void;
  avatar: string;
  setAvatar: (v: string) => void;
  color: string;
  setColor: (v: string) => void;
  initialJoinCode: string;
  publicRooms: PublicRoomSummary[];
  userProfile: PublicPlayerProfile | null;
  progression: PlayerProgressionState;
  onClaimMission: (missionId: string) => void;
  cafeTheme: CafeThemeId;
  onChangeCafeTheme: (theme: CafeThemeId) => void;
  customPacks: CustomWordPack[];
  onSaveCustomPack: (pack: { id?: string; title: string; words: string[] }) => CustomWordPack | null;
  onDeleteCustomPack: (packId: string) => void;
  graphicsPreference: GraphicsPreference;
  onToggleGraphics: () => void;
  onOpenTutorial: () => void;
  onOpenAudioMixer: () => void;
  onCreateRoom: (opts: {
    title: string;
    isPublic: boolean;
    mode: GameMode;
    category: WordCategoryId;
    autoRotateHost: boolean;
    tournamentRounds: 0 | 3 | 5;
    teamMode: boolean;
    customWords?: string[];
    customPackTitle?: string | null;
  }) => void;
  onStartSoloPractice: (category: WordCategoryId) => void;
  onJoinRoom: (code: string) => void;
  onSpectateRoom: (code: string) => void;
}

const MODE_OPTIONS: { id: GameMode; title: string; subtitle: string }[] = [
  { id: 'classic', title: 'کلاسیک', subtitle: '۵ ثانیه فرصت میزبان' },
  { id: 'blitz', title: 'سرعتی بلیتز', subtitle: '۳.۴ ثانیه + تایمر سرنخ' },
  { id: 'category', title: 'موضوعی', subtitle: 'پیشنهاد کلمه از دسته' },
];

const CUP_OPTIONS: { value: 0 | 3 | 5; label: string }[] = [
  { value: 0, label: 'بازی آزاد' },
  { value: 3, label: 'کاپ ۳ راندی' },
  { value: 5, label: 'کاپ ۵ راندی' },
];

export const LobbyView: React.FC<LobbyViewProps> = ({
  connected,
  playerName,
  setPlayerName,
  avatar,
  setAvatar,
  color,
  setColor,
  initialJoinCode,
  publicRooms,
  userProfile,
  progression,
  onClaimMission,
  cafeTheme,
  onChangeCafeTheme,
  customPacks,
  onSaveCustomPack,
  onDeleteCustomPack,
  graphicsPreference,
  onToggleGraphics,
  onOpenTutorial,
  onOpenAudioMixer,
  onCreateRoom,
  onStartSoloPractice,
  onJoinRoom,
  onSpectateRoom,
}) => {
  const [roomTitle, setRoomTitle] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [mode, setMode] = useState<GameMode>('classic');
  const [category, setCategory] = useState<WordCategoryId>('general');
  const [autoRotateHost, setAutoRotateHost] = useState(true);
  const [tournamentRounds, setTournamentRounds] = useState<0 | 3 | 5>(0);
  const [teamMode, setTeamMode] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState<string>('');
  const [showPackBuilder, setShowPackBuilder] = useState(false);
  const [newPackTitle, setNewPackTitle] = useState('');
  const [newPackWordsText, setNewPackWordsText] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode);

  const levelInfo = useMemo(() => calculateLevelFromXp(progression.xp), [progression.xp]);
  const dailyMissions = useMemo(() => getDailyMissions(progression), [progression]);
  const unlockedBadgesSet = useMemo(() => new Set(progression.badges), [progression.badges]);

  const parsedNewWords = useMemo(
    () =>
      newPackWordsText
        .split(/[\n,،؛]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2)
        .slice(0, 40),
    [newPackWordsText]
  );

  const selectedPack = useMemo(
    () => customPacks.find((p) => p.id === selectedPackId) || null,
    [customPacks, selectedPackId]
  );

  const pickRandomGuestName = () => {
    const candidate = RANDOM_GUEST_NAMES[Math.floor(Math.random() * RANDOM_GUEST_NAMES.length)];
    setPlayerName(candidate);
  };

  const handleSaveNewPack = () => {
    if (parsedNewWords.length < 3) return;
    const saved = onSaveCustomPack({
      title: newPackTitle.trim() || 'بسته کلمات من',
      words: parsedNewWords,
    });
    if (saved) {
      setSelectedPackId(saved.id);
      setNewPackTitle('');
      setNewPackWordsText('');
      setShowPackBuilder(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected || !playerName.trim()) return;
    onCreateRoom({
      title: roomTitle.trim(),
      isPublic,
      mode,
      category,
      autoRotateHost,
      tournamentRounds,
      teamMode,
      customWords: selectedPack ? selectedPack.words : undefined,
      customPackTitle: selectedPack ? selectedPack.title : null,
    });
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!connected || !playerName.trim() || cleaned.length !== 4) return;
    onJoinRoom(cleaned);
  };

  const handleSpectateByCode = () => {
    const cleaned = joinCode.trim().toUpperCase();
    if (!connected || cleaned.length !== 4) return;
    onSpectateRoom(cleaned);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      {/* Hero Headline + Quick Action Bar */}
      <div className="mx-auto max-w-4xl text-center">
        <h1 className="font-display text-4xl tracking-tight text-[#F5EDE3] sm:text-5xl text-balance">
          دورهمی کافه شبانه کانتکت
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#D6C7B5] sm:text-base">
          پشت میز چوبی سه‌بعدی بنشینید، با کارت‌های قدرت کافه و حالت تیمی رقابت کنید یا با ربات‌های هوشمند تمرین نمایید.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            data-start="true"
            disabled={!connected}
            onClick={() => onStartSoloPractice(category)}
            className="flex items-center gap-2 rounded-xl bg-[#2EA87E] px-5 py-2.5 text-xs font-bold text-[#120E0C] transition-colors hover:bg-[#38C091] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <Bot className="h-4 w-4" />
            <span>تمرین فوری تک‌نفره با ربات‌های کافه</span>
          </button>

          <button
            type="button"
            onClick={onOpenTutorial}
            className="flex items-center gap-1.5 rounded-xl border border-[#D98A36]/35 bg-[#231914] px-4 py-2.5 text-xs font-bold text-[#F0A94F] transition-colors hover:bg-[#2F2119] whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>راهنمای تعاملی (۴۰ ثانیه)</span>
          </button>

          <button
            type="button"
            onClick={onOpenAudioMixer}
            className="flex items-center gap-1.5 rounded-xl border border-[#D98A36]/25 bg-[#1B1410] px-3.5 py-2.5 text-xs font-semibold text-[#D6C7B5] transition-colors hover:text-[#F5EDE3] whitespace-nowrap"
          >
            <Sliders className="h-3.5 w-3.5 text-[#D98A36]" />
            <span>میکسر صدا</span>
          </button>

          <button
            type="button"
            onClick={onToggleGraphics}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              graphicsPreference === 'turbo'
                ? 'border-[#F0A94F] bg-[#332419] text-[#F0A94F]'
                : 'border-[#D98A36]/25 bg-[#1B1410] text-[#D6C7B5] hover:text-[#F5EDE3]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>
              {graphicsPreference === 'turbo' ? 'گرافیک: حالت سریع' : 'گرافیک: هوشمند'}
            </span>
          </button>
        </div>

        {/* 4 Café Lighting Theme Selector */}
        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#D98A36]/20 bg-[#18120E]/92 p-1.5">
          <span className="flex items-center gap-1 px-2 text-[11px] font-semibold text-[#A3917E]">
            <Palette className="h-3.5 w-3.5 text-[#D98A36]" />
            فضای سه‌بعدی کافه:
          </span>
          {CAFE_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              onClick={() => onChangeCafeTheme(theme.id)}
              title={theme.description}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                cafeTheme === theme.id
                  ? 'bg-[#D98A36] text-[#120E0C]'
                  : 'text-[#D6C7B5] hover:bg-[#261C16] hover:text-[#F5EDE3]'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-black/30"
                style={{ backgroundColor: theme.accent }}
              />
              <span>{theme.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Bug #13 fix: Clear invite prompt when arriving via ?room=XXXX without a player name */}
      {initialJoinCode && !playerName.trim() && (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F0A94F]/45 bg-[#2A1E13] px-5 py-3.5 text-sm"
        >
          <div className="text-[#F5EDE3]">
            برای ورود به اتاق <strong className="font-mono text-[#F0A94F]" dir="ltr">{initialJoinCode}</strong> ابتدا نام نمایشی خود را وارد کنید یا یک نام مهمان بسازید.
          </div>
          <button
            type="button"
            onClick={pickRandomGuestName}
            className="flex items-center gap-1.5 rounded-xl bg-[#D98A36] px-4 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>انتخاب نام مهمان تصادفی</span>
          </button>
        </div>
      )}

      {/* Identity Strip */}
      <section className="mt-5 rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="playerNameInput" className="block text-xs font-semibold text-[#D6C7B5]">
                نام نمایشی شما پشت میز
              </label>
              {!playerName.trim() && (
                <button
                  type="button"
                  onClick={pickRandomGuestName}
                  className="text-[11px] font-semibold text-[#F0A94F] hover:underline"
                >
                  نام تصادفی
                </button>
              )}
            </div>
            <input
              id="playerNameInput"
              type="text"
              maxLength={18}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="مثلاً: آرش یا سارا"
              className="mt-1.5 w-full rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-4 py-2.5 text-sm font-semibold text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
            />
            {userProfile && (
              <div className="mt-2 text-xs text-[#A3917E] tabular-nums">
                امتیاز کل: <strong className="text-[#F0A94F]">{userProfile.score}</strong> · بردها:{' '}
                <strong className="text-[#2EA87E]">{userProfile.wins}</strong> · بازی‌ها:{' '}
                {userProfile.gamesPlayed}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <span className="block text-xs font-semibold text-[#D6C7B5]">آواتار میز</span>
            <div className="mt-2 grid w-fit grid-cols-6 gap-1.5">
              {AVATARS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setAvatar(item)}
                  aria-label={`انتخاب آواتار ${item}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border text-lg transition-transform ${
                    avatar === item
                      ? 'scale-105 border-[#F0A94F] bg-[#332419]'
                      : 'border-[#F5EDE3]/10 bg-[#120E0C] hover:border-[#D98A36]/40'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3">
            <span className="block text-xs font-semibold text-[#D6C7B5]">رنگ فنجان و هاله</span>
            <div className="mt-2 grid w-fit grid-cols-4 gap-2.5">
              {PLAYER_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`انتخاب رنگ ${swatch}`}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color === swatch ? 'scale-110 border-[#F5EDE3]' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Player Progression, Badges & Daily Missions */}
      <section className="mt-5 rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Level + XP Bar + Badges */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F0A94F]/40 bg-[#2C1F15] font-display text-lg font-bold text-[#F0A94F] tabular-nums">
                    {levelInfo.level}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#F5EDE3]">{levelInfo.rankTitle}</div>
                    <div className="text-xs text-[#A3917E] tabular-nums">
                      سطح {levelInfo.level} · مجموع {progression.xp} XP
                      {progression.currentWinStreak >= 2 && (
                        <span className="text-[#F0A94F]"> · استریک برد {progression.currentWinStreak}</span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#F0A94F] tabular-nums">
                  {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP
                </span>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#120E0C]">
                <div
                  className="h-full rounded-full bg-[#D98A36] transition-all duration-300"
                  style={{ width: `${Math.max(4, levelInfo.progressPct)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-[#D6C7B5]">
                  <Award className="h-3.5 w-3.5 text-[#F0A94F]" />
                  <span>مدال‌های کافه</span>
                </span>
                <span className="text-[#A3917E] tabular-nums">
                  {progression.badges.length} از {BADGE_DEFINITIONS.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-2">
                {BADGE_DEFINITIONS.map((b) => {
                  const unlocked = unlockedBadgesSet.has(b.id);
                  return (
                    <div
                      key={b.id}
                      title={`${b.title} — ${b.description}`}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
                        unlocked
                          ? 'border-[#D98A36]/45 bg-[#2A1E15] text-[#F5EDE3]'
                          : 'border-[#F5EDE3]/8 bg-[#130E0C] text-[#8E7D6C] opacity-65'
                      }`}
                    >
                      <span className="text-sm leading-none">{b.icon}</span>
                      <span className="truncate font-semibold">{b.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3 Daily Missions */}
          <div className="border-t border-[#D98A36]/12 pt-4 lg:col-span-7 lg:border-r lg:border-t-0 lg:pr-5 lg:pt-0">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-bold text-[#F0A94F]">ماموریت‌های روزانه کافه</h2>
              <span className="text-[11px] text-[#A3917E]">تمدید خودکار روزانه</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {dailyMissions.map((m) => {
                const isDone = m.progress >= m.target;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col justify-between rounded-xl border p-3 ${
                      m.claimed
                        ? 'border-[#2EA87E]/30 bg-[#14221C]'
                        : isDone
                          ? 'border-[#F0A94F]/55 bg-[#2B1F15]'
                          : 'border-[#F5EDE3]/8 bg-[#140F0D]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[#F5EDE3]">{m.title}</span>
                        <span className="text-[11px] font-bold text-[#F0A94F] tabular-nums">
                          +{m.xpReward} XP
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#A3917E]">{m.description}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#D6C7B5] tabular-nums">
                        {m.progress} / {m.target}
                      </span>
                      {m.claimed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#56DFAD]">
                          <Check className="h-3.5 w-3.5" />
                          دریافت شد
                        </span>
                      ) : isDone ? (
                        <button
                          type="button"
                          onClick={() => onClaimMission(m.id)}
                          className="rounded-lg bg-[#D98A36] px-2.5 py-1 text-[11px] font-bold text-[#120E0C] hover:bg-[#F0A94F]"
                        >
                          دریافت جایزه
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#8E7D6C]">در جریان</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Split */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Create New Room */}
        <form
          onSubmit={handleCreate}
          className="flex flex-col justify-between rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6 lg:col-span-6"
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-[#F5EDE3]">ساخت میز جدید</h2>
              <div className="flex items-center gap-1 rounded-lg bg-[#120E0C] p-1">
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isPublic ? 'bg-[#D98A36] text-[#120E0C]' : 'text-[#A3917E] hover:text-[#F5EDE3]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>عمومی</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    !isPublic ? 'bg-[#D98A36] text-[#120E0C]' : 'text-[#A3917E] hover:text-[#F5EDE3]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>خصوصی</span>
                </button>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="roomTitleInput" className="block text-xs font-semibold text-[#D6C7B5]">
                نام میز (اختیاری)
              </label>
              <input
                id="roomTitleInput"
                type="text"
                maxLength={32}
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder="مثلاً: کافه شبانه بچه‌های دانشگاه"
                className="mt-1.5 w-full rounded-xl border border-[#D98A36]/20 bg-[#120E0C] px-4 py-2.5 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
              />
            </div>

            {/* Game Mode Selector */}
            <div className="mt-4">
              <span className="block text-xs font-semibold text-[#D6C7B5]">حالت بازی</span>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-right transition-colors ${
                      mode === opt.id
                        ? 'border-[#D98A36] bg-[#2D2016] text-[#F5EDE3]'
                        : 'border-[#F5EDE3]/10 bg-[#120E0C] text-[#D6C7B5] hover:border-[#D98A36]/35'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#A3917E]">{opt.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Mini-Tournament Cup Selector */}
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#D6C7B5]">قالب رقابت (مینی‌مسابقه با تایمر پویا)</span>
                {tournamentRounds > 0 && (
                  <span className="text-[11px] text-[#F0A94F]">تایمر در هر راند سریع‌تر می‌شود</span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {CUP_OPTIONS.map((cup) => (
                  <button
                    key={cup.value}
                    type="button"
                    onClick={() => setTournamentRounds(cup.value)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                      tournamentRounds === cup.value
                        ? 'border-[#F0A94F] bg-[#2D2016] text-[#F0A94F]'
                        : 'border-[#F5EDE3]/10 bg-[#120E0C] text-[#D6C7B5] hover:border-[#D98A36]/35'
                    }`}
                  >
                    {cup.value > 0 && <Trophy className="h-3.5 w-3.5" />}
                    <span>{cup.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Category + Custom Word Pack Selector */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="categorySelect" className="block text-xs font-semibold text-[#D6C7B5]">
                  دسته‌بندی کلمات
                </label>
                <select
                  id="categorySelect"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as WordCategoryId)}
                  className="mt-1.5 w-full rounded-xl border border-[#D98A36]/20 bg-[#120E0C] px-3 py-2.5 text-xs text-[#F5EDE3] outline-none focus:border-[#D98A36]"
                >
                  {WORD_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} — {c.description}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="customPackSelect" className="block text-xs font-semibold text-[#D6C7B5]">
                    بسته کلمات سفارشی
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPackBuilder((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F0A94F] hover:underline"
                  >
                    <FolderPlus className="h-3 w-3" />
                    <span>{showPackBuilder ? 'بستن سازنده' : 'ساخت بسته جدید'}</span>
                  </button>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <select
                    id="customPackSelect"
                    value={selectedPackId}
                    onChange={(e) => setSelectedPackId(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-[#D98A36]/20 bg-[#120E0C] px-3 py-2.5 text-xs text-[#F5EDE3] outline-none focus:border-[#D98A36]"
                  >
                    <option value="">بدون بسته سفارشی</option>
                    {customPacks.map((pack) => (
                      <option key={pack.id} value={pack.id}>
                        {pack.title} ({pack.words.length} کلمه)
                      </option>
                    ))}
                  </select>
                  {selectedPack && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCustomPack(selectedPack.id);
                        setSelectedPackId('');
                      }}
                      aria-label={`حذف بسته ${selectedPack.title}`}
                      className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E06D53]/35 bg-[#2A1715] text-[#F59A86] hover:bg-[#D9534F] hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Inline Custom Word Pack Builder */}
            {showPackBuilder && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[#D98A36]/30 bg-[#140F0D] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#F0A94F]">سازنده بسته کلمات سفارشی (۳ تا ۴۰ کلمه)</span>
                  <span className="text-[#A3917E] tabular-nums">{parsedNewWords.length} کلمه معتبر</span>
                </div>
                <input
                  type="text"
                  maxLength={28}
                  value={newPackTitle}
                  onChange={(e) => setNewPackTitle(e.target.value)}
                  placeholder="نام بسته (مثلاً: اصطلاحات رفقا یا فیلم‌های ایرانی)"
                  className="w-full rounded-lg border border-[#F5EDE3]/12 bg-[#120E0C] px-3 py-2 text-xs text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
                />
                <textarea
                  rows={3}
                  value={newPackWordsText}
                  onChange={(e) => setNewPackWordsText(e.target.value)}
                  placeholder="کلمات فارسی را با ویرگول یا خط جدید جدا کنید:&#10;فانوس، قرمه‌سبزی، سینما، گیتار، کهکشان"
                  className="w-full rounded-lg border border-[#F5EDE3]/12 bg-[#120E0C] px-3 py-2 text-xs text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
                />
                <button
                  type="button"
                  disabled={parsedNewWords.length < 3}
                  onClick={handleSaveNewPack}
                  className="w-full rounded-lg bg-[#2EA87E] py-2 text-xs font-bold text-[#120E0C] hover:bg-[#38C091] disabled:opacity-40"
                >
                  ذخیره و اتصال بسته به این میز
                </button>
              </div>
            )}

            {/* 2-Team Mode + Auto Rotate Host toggles */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#F5EDE3]/8 bg-[#140F0D] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Swords className="h-4 w-4 shrink-0 text-[#F0A94F]" />
                  <div>
                    <div className="text-xs font-bold text-[#F5EDE3]">حالت تیمی دوگروهه</div>
                    <div className="text-[11px] text-[#A3917E]">کهربا مقابل زمرد (+۱۰ همکاری)</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={teamMode}
                  onChange={(e) => setTeamMode(e.target.checked)}
                  className="h-4 w-4 accent-[#D98A36]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#F5EDE3]/8 bg-[#140F0D] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <RotateCw className="h-4 w-4 shrink-0 text-[#D98A36]" />
                  <div>
                    <div className="text-xs font-bold text-[#F5EDE3]">چرخش خودکار میزبان</div>
                    <div className="text-[11px] text-[#A3917E]">نوبت میزبانی بین بازیکنان می‌چرخد</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoRotateHost}
                  onChange={(e) => setAutoRotateHost(e.target.checked)}
                  className="h-4 w-4 accent-[#D98A36]"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={!connected || !playerName.trim()}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D98A36] px-5 py-3 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            <span>
              {teamMode
                ? 'ساخت میز رقابت تیمی'
                : tournamentRounds > 0
                  ? `ساخت کاپ ${tournamentRounds} راندی`
                  : 'ساخت میز و شروع میزبانی'}
            </span>
          </button>
        </form>

        {/* Right Column: Join Private Code + Public Online Rooms */}
        <div className="flex flex-col gap-6 lg:col-span-6">
          {/* Quick Private Code Join / Spectate */}
          <form
            onSubmit={handleJoinByCode}
            className="rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6"
          >
            <h2 className="font-display text-2xl text-[#F5EDE3]">ورود یا تماشای زنده با کد</h2>
            <p className="mt-1 text-xs text-[#A3917E]">
              کد ۴ حرفی میز دوستانتان را وارد کنید تا پشت میز بنشینید یا بازی را زنده تماشا کنید.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                type="text"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABCD"
                dir="ltr"
                aria-label="کد چهارحرفی اتاق"
                className="w-32 rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-3.5 py-2.5 text-center font-mono text-base font-bold tracking-[0.25em] text-[#F0A94F] placeholder-[#A3917E]/50 outline-none focus:border-[#D98A36]"
              />
              <button
                type="submit"
                disabled={!connected || !playerName.trim() || joinCode.trim().length !== 4}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2EA87E] px-4 py-2.5 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#38C091] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <DoorOpen className="h-4 w-4" />
                <span>ورود به میز</span>
              </button>
              <button
                type="button"
                disabled={!connected || joinCode.trim().length !== 4}
                onClick={handleSpectateByCode}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#D98A36]/30 bg-[#261C16] px-4 py-2.5 text-xs font-bold text-[#F0A94F] transition-colors hover:bg-[#332419] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <Eye className="h-4 w-4" />
                <span>تماشا</span>
              </button>
            </div>
          </form>

          {/* Public Online Rooms Lobby */}
          <div className="flex flex-1 flex-col rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6">
            <div className="flex items-center justify-between border-b border-[#D98A36]/15 pb-3">
              <div className="flex items-center gap-2">
                <Coffee className="h-5 w-5 text-[#D98A36]" />
                <h2 className="font-display text-2xl text-[#F5EDE3]">میزهای عمومی آنلاین</h2>
              </div>
              <span className="text-xs text-[#A3917E] tabular-nums">
                {publicRooms.length} میز فعال
              </span>
            </div>

            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto max-h-[340px]">
              {publicRooms.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                  <p className="text-sm font-semibold text-[#D6C7B5]">
                    در حال حاضر میز عمومی فعالی باز نیست
                  </p>
                  <p className="mt-1 text-xs text-[#A3917E]">
                    می‌توانید میز جدید بسازید یا از دکمه سبز بالا تمرین تک‌نفره با ربات را شروع کنید.
                  </p>
                </div>
              ) : (
                publicRooms.map((room) => {
                  const catName =
                    WORD_CATEGORIES.find((c) => c.id === room.category)?.label || 'عمومی';
                  const modeName =
                    room.mode === 'blitz'
                      ? 'سرعتی'
                      : room.mode === 'category'
                        ? 'موضوعی'
                        : 'کلاسیک';
                  return (
                    <div
                      key={room.code}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F5EDE3]/8 bg-[#140F0D] px-4 py-3 transition-colors hover:border-[#D98A36]/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#F5EDE3]">{room.title}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#A3917E] tabular-nums">
                          <span>میزبان: {room.hostName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Timer className="h-3 w-3" />
                            {modeName}
                          </span>
                          {room.teamMode && (
                            <>
                              <span>·</span>
                              <span className="text-[#56DFAD]">تیمی</span>
                            </>
                          )}
                          {room.hasCustomPack && (
                            <>
                              <span>·</span>
                              <span className="text-[#F0A94F]">بسته سفارشی</span>
                            </>
                          )}
                          {room.tournamentRounds > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-[#F0A94F]">کاپ {room.tournamentRounds} راندی</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{catName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[#F0A94F]">
                            <Users className="h-3 w-3" />
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                          {room.spectatorCount > 0 && (
                            <>
                              <span>·</span>
                              <span>{room.spectatorCount} تماشاگر</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!connected}
                          onClick={() => onSpectateRoom(room.code)}
                          title="تماشای زنده این میز"
                          className="flex items-center gap-1 rounded-lg border border-[#D98A36]/25 bg-[#221914] px-2.5 py-2 text-xs font-semibold text-[#D6C7B5] transition-colors hover:border-[#D98A36] hover:text-[#F5EDE3] disabled:opacity-45 whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>تماشا</span>
                        </button>
                        <button
                          type="button"
                          disabled={!connected || !playerName.trim()}
                          onClick={() => onJoinRoom(room.code)}
                          className="flex items-center gap-1 rounded-lg bg-[#D98A36] px-3 py-2 text-xs font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:opacity-45 whitespace-nowrap"
                        >
                          <span>نشستن</span>
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
