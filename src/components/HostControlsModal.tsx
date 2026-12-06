import React, { useState } from 'react';
import { Crown, FolderOpen, Settings2, ShieldAlert, Trash2, UserX, X } from 'lucide-react';
import {
  WORD_CATEGORIES,
  type CustomWordPack,
  type GameMode,
  type RoomState,
  type WordCategoryId,
} from '../../shared/types';

interface HostControlsModalProps {
  roomState: RoomState;
  myPlayerId: string;
  customPacks: CustomWordPack[];
  onUpdateSettings: (settings: {
    title: string;
    isPublic: boolean;
    mode: GameMode;
    category: WordCategoryId;
    autoRotateHost: boolean;
    tournamentRounds: 0 | 3 | 5;
    teamMode: boolean;
  }) => void;
  onSetCustomPack: (title: string | null, words: string[]) => void;
  onTransferHost: (targetPlayerId: string) => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onClose: () => void;
}

export const HostControlsModal: React.FC<HostControlsModalProps> = ({
  roomState,
  myPlayerId,
  customPacks,
  onUpdateSettings,
  onSetCustomPack,
  onTransferHost,
  onKickPlayer,
  onClose,
}) => {
  const [tab, setTab] = useState<'settings' | 'pack' | 'players'>('settings');
  const [title, setTitle] = useState(roomState.settings.title);
  const [isPublic, setIsPublic] = useState(roomState.settings.isPublic);
  const [mode, setMode] = useState<GameMode>(roomState.settings.mode);
  const [category, setCategory] = useState<WordCategoryId>(roomState.settings.category);
  const [autoRotateHost, setAutoRotateHost] = useState(roomState.settings.autoRotateHost);
  const [tournamentRounds, setTournamentRounds] = useState<0 | 3 | 5>(
    roomState.settings.tournamentRounds
  );
  const [teamMode, setTeamMode] = useState(roomState.settings.teamMode);

  const [quickPackTitle, setQuickPackTitle] = useState(roomState.settings.customPackTitle || '');
  const [quickPackText, setQuickPackText] = useState('');
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);

  const otherPlayers = roomState.players.filter((p) => p.id !== myPlayerId);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      title: title.trim() || roomState.settings.title,
      isPublic,
      mode,
      category,
      autoRotateHost,
      tournamentRounds,
      teamMode,
    });
    onClose();
  };

  const handleApplyInlinePack = (e: React.FormEvent) => {
    e.preventDefault();
    const words = quickPackText
      .split(/[\n,،؛]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2)
      .slice(0, 40);
    if (words.length < 3) return;
    onSetCustomPack(quickPackTitle.trim() || 'بسته سفارشی اتاق', words);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090604]/85 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="پنل کنترل میزبان"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#D98A36]/35 bg-[#1B130F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F5E6D3]/10 bg-[#140E0B] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Settings2 className="h-5 w-5 text-[#F0A94F]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FBF2E3]">کنترل میزبان اتاق</h2>
              <p className="text-xs text-[#A99684]">تغییر تنظیمات، بسته کلمات و مدیریت بازیکنان</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنل میزبان"
            className="rounded-xl border border-[#F5E6D3]/15 bg-[#241A15] p-2 text-[#D6C7B5] transition hover:text-[#FBF2E3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-[#F5E6D3]/10 bg-[#17100D] text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`py-3 transition ${
              tab === 'settings'
                ? 'border-b-2 border-[#D98A36] text-[#F0A94F]'
                : 'text-[#A99684] hover:text-[#F5E6D3]'
            }`}
          >
            تنظیمات اتاق
          </button>
          <button
            type="button"
            onClick={() => setTab('pack')}
            className={`py-3 transition ${
              tab === 'pack'
                ? 'border-b-2 border-[#D98A36] text-[#F0A94F]'
                : 'text-[#A99684] hover:text-[#F5E6D3]'
            }`}
          >
            بسته کلمات
          </button>
          <button
            type="button"
            onClick={() => setTab('players')}
            className={`py-3 transition ${
              tab === 'players'
                ? 'border-b-2 border-[#D98A36] text-[#F0A94F]'
                : 'text-[#A99684] hover:text-[#F5E6D3]'
            }`}
          >
            بازیکنان ({otherPlayers.length})
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5">
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#D6C7B5]">نام اتاق</label>
                <input
                  type="text"
                  value={title}
                  maxLength={32}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#F5E6D3]/15 bg-[#120D0A] px-3.5 py-2.5 text-sm text-[#FBF2E3] outline-none focus:border-[#D98A36]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'classic', label: 'کلاسیک' },
                    { id: 'blitz', label: 'بلیتز سریع' },
                    { id: 'category', label: 'موضوعی' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      mode === m.id
                        ? 'border-[#D98A36] bg-[#D98A36]/20 text-[#F0A94F]'
                        : 'border-[#F5E6D3]/10 bg-[#120D0A] text-[#A99684]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#D6C7B5]">دسته‌بندی کلمات</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as WordCategoryId)}
                    className="w-full rounded-xl border border-[#F5E6D3]/15 bg-[#120D0A] px-3 py-2.5 text-xs text-[#FBF2E3] outline-none focus:border-[#D98A36]"
                  >
                    {WORD_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#D6C7B5]">مینی‌مسابقه کاپ</label>
                  <select
                    value={tournamentRounds}
                    onChange={(e) => setTournamentRounds(Number(e.target.value) as 0 | 3 | 5)}
                    className="w-full rounded-xl border border-[#F5E6D3]/15 bg-[#120D0A] px-3 py-2.5 text-xs text-[#FBF2E3] outline-none focus:border-[#D98A36]"
                  >
                    <option value={0}>بازی آزاد (نامحدود)</option>
                    <option value={3}>کاپ ۳ راندی</option>
                    <option value={5}>کاپ ۵ راندی</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-[#F5E6D3]/10 bg-[#120D0A] p-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="font-semibold text-[#F5E6D3]">نمایش در فهرست اتاق‌های عمومی</span>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="h-4 w-4 accent-[#D98A36]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="font-semibold text-[#F5E6D3]">چرخش خودکار میزبان در هر راند</span>
                  <input
                    type="checkbox"
                    checked={autoRotateHost}
                    onChange={(e) => setAutoRotateHost(e.target.checked)}
                    className="h-4 w-4 accent-[#D98A36]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="font-semibold text-[#F0A94F]">حالت رقابتی تیمی (کهربا مقابل زمرد)</span>
                  <input
                    type="checkbox"
                    checked={teamMode}
                    onChange={(e) => setTeamMode(e.target.checked)}
                    className="h-4 w-4 accent-[#D98A36]"
                  />
                </label>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-[#D98A36] py-3 text-sm font-bold text-[#140D09] transition hover:bg-[#E79E4C]"
              >
                ذخیره و اعمال تنظیمات
              </button>
            </form>
          )}

          {tab === 'pack' && (
            <div className="space-y-4">
              {roomState.settings.customPackTitle && (
                <div className="flex items-center justify-between rounded-xl border border-[#2EA87E]/40 bg-[#2EA87E]/12 px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#6CE2B8]">
                      بسته فعال: {roomState.settings.customPackTitle}
                    </p>
                    <p className="text-[#A99684]">
                      {roomState.settings.customPackCount || 0} کلمه سفارشی در این اتاق
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSetCustomPack(null, []);
                      onClose();
                    }}
                    className="flex items-center gap-1 rounded-lg border border-[#E06D53]/40 bg-[#E06D53]/15 px-2.5 py-1.5 font-bold text-[#F79C88] hover:bg-[#E06D53]/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف بسته
                  </button>
                </div>
              )}

              {customPacks.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#D6C7B5]">انتخاب از بسته‌های ذخیره‌شده شما:</p>
                  <div className="space-y-1.5">
                    {customPacks.map((pack) => (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          onSetCustomPack(pack.title, pack.words);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-[#F5E6D3]/12 bg-[#120D0A] px-3.5 py-2.5 text-right transition hover:border-[#D98A36]/50"
                      >
                        <div>
                          <p className="text-xs font-bold text-[#FBF2E3]">{pack.title}</p>
                          <p className="text-[11px] text-[#A99684]">
                            {pack.words.length} کلمه · {pack.words.slice(0, 3).join('، ')}
                          </p>
                        </div>
                        <FolderOpen className="h-4 w-4 text-[#F0A94F]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleApplyInlinePack} className="space-y-2.5 border-t border-[#F5E6D3]/10 pt-3">
                <p className="text-xs font-bold text-[#D6C7B5]">یا وارد کردن فوری کلمات جدید (حداقل ۳ کلمه):</p>
                <input
                  type="text"
                  value={quickPackTitle}
                  maxLength={28}
                  onChange={(e) => setQuickPackTitle(e.target.value)}
                  placeholder="نام بسته (مثلاً: اصطلاحات رفقا)"
                  className="w-full rounded-xl border border-[#F5E6D3]/15 bg-[#120D0A] px-3 py-2 text-xs text-[#FBF2E3] outline-none focus:border-[#D98A36]"
                />
                <textarea
                  rows={3}
                  value={quickPackText}
                  onChange={(e) => setQuickPackText(e.target.value)}
                  placeholder="کلمات را با ویرگول یا خط جدید جدا کنید:&#10;فانوس، اسپرسو، مهتاب، سینما"
                  className="w-full rounded-xl border border-[#F5E6D3]/15 bg-[#120D0A] px-3 py-2 text-xs text-[#FBF2E3] outline-none focus:border-[#D98A36]"
                />
                <button
                  type="submit"
                  disabled={
                    quickPackText
                      .split(/[\n,،؛]+/)
                      .map((w) => w.trim())
                      .filter((w) => w.length >= 2).length < 3
                  }
                  className="w-full rounded-xl bg-[#2EA87E] py-2.5 text-xs font-bold text-[#0C1914] transition hover:bg-[#3AC092] disabled:opacity-40"
                >
                  اعمال بسته روی اتاق
                </button>
              </form>
            </div>
          )}

          {tab === 'players' && (
            <div className="space-y-2.5">
              {otherPlayers.length === 0 ? (
                <div className="rounded-xl border border-[#F5E6D3]/10 bg-[#120D0A] p-6 text-center text-xs text-[#A99684]">
                  هنوز بازیکن دیگری پشت میز نیست.
                </div>
              ) : (
                otherPlayers.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F5E6D3]/10 bg-[#120D0A] px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg">{p.avatar}</span>
                      <div>
                        <p className="text-xs font-bold text-[#FBF2E3]">
                          {p.name} {p.isBot ? '· ربات' : ''}
                        </p>
                        <p className="text-[11px] text-[#A99684] tabular-nums">{p.score} امتیاز</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!p.disconnected && (
                        <button
                          type="button"
                          onClick={() => {
                            onTransferHost(p.id);
                            onClose();
                          }}
                          className="flex items-center gap-1 rounded-lg border border-[#D98A36]/40 bg-[#D98A36]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#F0A94F] hover:bg-[#D98A36]/25"
                        >
                          <Crown className="h-3.5 w-3.5" />
                          انتقال میزبانی
                        </button>
                      )}

                      {confirmKickId === p.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onKickPlayer(p.id);
                            setConfirmKickId(null);
                          }}
                          className="flex items-center gap-1 rounded-lg bg-[#D64B3A] px-2.5 py-1.5 text-[11px] font-bold text-white"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          تایید اخراج
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmKickId(p.id)}
                          className="flex items-center gap-1 rounded-lg border border-[#E06D53]/35 bg-[#E06D53]/12 px-2.5 py-1.5 text-[11px] font-bold text-[#F59A86] hover:bg-[#E06D53]/25"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          اخراج
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
