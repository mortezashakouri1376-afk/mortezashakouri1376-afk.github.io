import React, { useState } from 'react';
import {
  ArrowLeft,
  Coffee,
  DoorOpen,
  Globe,
  Lock,
  Plus,
  RotateCw,
  Timer,
  Users,
} from 'lucide-react';
import {
  AVATARS,
  PLAYER_COLORS,
  WORD_CATEGORIES,
  type GameMode,
  type PublicRoomSummary,
  type WordCategoryId,
} from '../../shared/types';
import type { PublicPlayerProfile } from '../lib/firebase';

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
  onCreateRoom: (opts: {
    title: string;
    isPublic: boolean;
    mode: GameMode;
    category: WordCategoryId;
    autoRotateHost: boolean;
  }) => void;
  onJoinRoom: (code: string) => void;
}

const MODE_OPTIONS: { id: GameMode; title: string; subtitle: string }[] = [
  { id: 'classic', title: 'کلاسیک', subtitle: '۵ ثانیه فرصت میزبان' },
  { id: 'blitz', title: 'سرعتی بلیتز', subtitle: '۳ ثانیه + تایمر سرنخ' },
  { id: 'category', title: 'موضوعی', subtitle: 'پیشنهاد کلمه از دسته' },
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
  onCreateRoom,
  onJoinRoom,
}) => {
  const [roomTitle, setRoomTitle] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [mode, setMode] = useState<GameMode>('classic');
  const [category, setCategory] = useState<WordCategoryId>('general');
  const [autoRotateHost, setAutoRotateHost] = useState(true);
  const [joinCode, setJoinCode] = useState(initialJoinCode);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected || !playerName.trim()) return;
    onCreateRoom({
      title: roomTitle.trim(),
      isPublic,
      mode,
      category,
      autoRotateHost,
    });
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!connected || !playerName.trim() || cleaned.length !== 4) return;
    onJoinRoom(cleaned);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      {/* Hero Headline */}
      <div className="mx-auto max-w-3xl text-center">
        <h1 className="font-display text-4xl tracking-tight text-[#F5EDE3] sm:text-5xl text-balance">
          دورهمی کافه شبانه کانتکت
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#D6C7B5] sm:text-base">
          پشت میز چوبی سه‌بعدی بنشینید، سرنخ‌های هوشمندانه بدهید و قبل از دیس‌کانکت میزبان، با دوستانتان تله‌پاتی کنید.
        </p>
      </div>

      {/* Identity Strip (Name + Avatar + Color + Profile Summary) */}
      <section className="mt-7 rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/92 p-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-4">
            <label htmlFor="playerNameInput" className="block text-xs font-semibold text-[#D6C7B5]">
              نام نمایشی شما پشت میز
            </label>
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
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AVATARS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setAvatar(item)}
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
            <div className="mt-2 flex flex-wrap gap-2">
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

      {/* Main 2-Column Split: Create Room vs Public Rooms & Join Code */}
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

            <div className="mt-5">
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
            <div className="mt-5">
              <span className="block text-xs font-semibold text-[#D6C7B5]">حالت بازی</span>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`rounded-xl border px-3 py-2.5 text-right transition-colors ${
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

            {/* Category Selector */}
            <div className="mt-5">
              <label htmlFor="categorySelect" className="block text-xs font-semibold text-[#D6C7B5]">
                دسته‌بندی کلمات
              </label>
              <select
                id="categorySelect"
                value={category}
                onChange={(e) => setCategory(e.target.value as WordCategoryId)}
                className="mt-1.5 w-full rounded-xl border border-[#D98A36]/20 bg-[#120E0C] px-4 py-2.5 text-sm text-[#F5EDE3] outline-none focus:border-[#D98A36]"
              >
                {WORD_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.description}
                  </option>
                ))}
              </select>
            </div>

            {/* Auto Rotate Host toggle */}
            <label className="mt-4 flex cursor-pointer items-center justify-between rounded-xl border border-[#F5EDE3]/8 bg-[#140F0D] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <RotateCw className="h-4 w-4 text-[#D98A36]" />
                <div>
                  <div className="text-xs font-bold text-[#F5EDE3]">چرخش خودکار میزبان</div>
                  <div className="text-[11px] text-[#A3917E]">
                    در پایان هر راند، نوبت میزبانی به بازیکن بعدی می‌رسد
                  </div>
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

          <button
            type="submit"
            disabled={!connected || !playerName.trim()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D98A36] px-5 py-3 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            <span>ساخت میز و شروع میزبانی</span>
          </button>
        </form>

        {/* Right Column: Join Private Code + Public Online Rooms */}
        <div className="flex flex-col gap-6 lg:col-span-6">
          {/* Quick Private Code Join */}
          <form
            onSubmit={handleJoinByCode}
            className="rounded-2xl border border-[#D98A36]/20 bg-[#1B1410]/94 p-6"
          >
            <h2 className="font-display text-2xl text-[#F5EDE3]">ورود سریع با کد اتاق</h2>
            <p className="mt-1 text-xs text-[#A3917E]">
              کد ۴ حرفی میز دوستانتان را وارد کنید یا از لینک دعوت مستقیم وارد شوید.
            </p>
            <div className="mt-4 flex items-center gap-2.5">
              <input
                type="text"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABCD"
                dir="ltr"
                className="w-36 rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-4 py-2.5 text-center font-mono text-base font-bold tracking-[0.25em] text-[#F0A94F] placeholder-[#A3917E]/50 outline-none focus:border-[#D98A36]"
              />
              <button
                type="submit"
                disabled={!connected || !playerName.trim() || joinCode.trim().length !== 4}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2EA87E] px-5 py-2.5 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#38C091] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <DoorOpen className="h-4 w-4" />
                <span>ورود به میز</span>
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

            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto max-h-[260px]">
              {publicRooms.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                  <p className="text-sm font-semibold text-[#D6C7B5]">
                    در حال حاضر میز عمومی فعالی باز نیست
                  </p>
                  <p className="mt-1 text-xs text-[#A3917E]">
                    از بخش سمت راست اولین میز عمومی کافه را بسازید تا دیگران ملحق شوند.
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
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#F5EDE3]/8 bg-[#140F0D] px-4 py-3 transition-colors hover:border-[#D98A36]/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#F5EDE3]">{room.title}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#A3917E] tabular-nums">
                          <span>میزبان: {room.hostName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Timer className="h-3 w-3" />
                            {modeName}
                          </span>
                          <span>·</span>
                          <span>{catName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[#F0A94F]">
                            <Users className="h-3 w-3" />
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!connected || !playerName.trim()}
                        onClick={() => onJoinRoom(room.code)}
                        className="flex items-center gap-1.5 rounded-lg bg-[#D98A36] px-3.5 py-2 text-xs font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:opacity-45 whitespace-nowrap shrink-0"
                      >
                        <span>نشستن</span>
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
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
