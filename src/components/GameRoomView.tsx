import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Dices,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  REACTION_EMOJIS,
  WORD_CATEGORIES,
  type RoomState,
} from '../../shared/types';
import type { CameraPreset } from './CafeArena3D';
import type { ConnectionQuality, ConnectionStatus } from '../lib/socket';

interface GameRoomViewProps {
  roomState: RoomState;
  playerId: string;
  pingMs: number | null;
  connectionStatus: ConnectionStatus;
  connectionQuality: ConnectionQuality;
  countdownSeconds: number;
  clueRemainingSeconds: number | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  inVoice: boolean;
  muted: boolean;
  voiceConnecting: boolean;
  mySpeakingLevel: number;
  onJoinLeaveVoice: () => void;
  onToggleMute: () => void;
  unreadChatCount: number;
  onOpenDrawer: (tab: 'chat' | 'players' | 'log') => void;
  cameraPreset: CameraPreset;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  suggestedWord: string;
  onRequestWordSuggestion: () => void;
  onSetSecret: (word: string) => void;
  onStartRound: () => void;
  onPostClue: (clue: string, word: string) => void;
  onConnectClue: () => void;
  onDisconnectGuess: (guess: string) => void;
  onSubmitWord: (word: string) => void;
  onNextRound: () => void;
  onEndGame: () => void;
  onSendReaction: (emoji: string) => void;
  onCopyInviteLink: () => void;
  onLeaveRoom: () => void;
}

export const GameRoomView: React.FC<GameRoomViewProps> = ({
  roomState,
  playerId,
  pingMs,
  connectionStatus,
  connectionQuality,
  countdownSeconds,
  clueRemainingSeconds,
  soundEnabled,
  onToggleSound,
  inVoice,
  muted,
  voiceConnecting,
  mySpeakingLevel,
  onJoinLeaveVoice,
  onToggleMute,
  unreadChatCount,
  onOpenDrawer,
  cameraPreset,
  onChangeCameraPreset,
  suggestedWord,
  onRequestWordSuggestion,
  onSetSecret,
  onStartRound,
  onPostClue,
  onConnectClue,
  onDisconnectGuess,
  onSubmitWord,
  onNextRound,
  onEndGame,
  onSendReaction,
  onCopyInviteLink,
  onLeaveRoom,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [secretInput, setSecretInput] = useState('');
  const [clueWord, setClueWord] = useState('');
  const [clueText, setClueText] = useState('');
  const [disconnectInput, setDisconnectInput] = useState('');
  const [finalWordInput, setFinalWordInput] = useState('');

  useEffect(() => {
    if (suggestedWord) {
      setSecretInput(suggestedWord);
    }
  }, [suggestedWord]);

  // Keyboard shortcut: M for quick mute when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.key === 'm' || e.key === 'M') && inVoice) {
        onToggleMute();
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inVoice, onToggleMute]);

  const isHost = roomState.hostId === playerId;
  const hostPlayer = roomState.players.find((p) => p.id === roomState.hostId);
  const clue = roomState.currentClue;
  const isClueAuthor = clue?.playerId === playerId;
  const isConnector = roomState.connectedPlayerId === playerId;
  const hasSubmittedFinal = roomState.submittedPlayerIds.includes(playerId);
  const canSubmitFinal = roomState.phase === 'submit' && (isClueAuthor || isConnector);
  const canStartNextRound =
    isHost || (roomState.phase === 'ended' && roomState.lastRoundSummary?.nextHostId === playerId);

  const categoryLabel =
    WORD_CATEGORIES.find((c) => c.id === roomState.settings.category)?.label || 'عمومی';
  const modeLabel =
    roomState.settings.mode === 'blitz'
      ? 'سرعتی'
      : roomState.settings.mode === 'category'
        ? 'موضوعی'
        : 'کلاسیک';

  const qualityLabel =
    connectionStatus !== 'connected'
      ? 'در حال اتصال مجدد'
      : connectionQuality === 'excellent'
        ? 'عالی'
        : connectionQuality === 'good'
          ? 'خوب'
          : 'ضعیف';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Compact HUD Bar (Zero occlusion of central 3D café table) */}
      <div className="flex flex-col items-center gap-2.5">
        <header className="pointer-events-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D98A36]/20 bg-[#18120E]/92 px-4 py-2.5">
          {/* Room Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-xl text-[#F0A94F] whitespace-nowrap shrink-0">
              کانتکت
            </span>
            <div className="hidden items-center gap-2 text-xs text-[#D6C7B5] md:flex whitespace-nowrap">
              <span className="font-semibold text-[#F5EDE3] truncate max-w-[140px]">
                {roomState.settings.title}
              </span>
              <span className="text-[#A3917E]">·</span>
              <span>{modeLabel}</span>
              <span className="text-[#A3917E]">·</span>
              <span>{categoryLabel}</span>
              <span className="text-[#A3917E]">·</span>
              <span className="tabular-nums">راند {roomState.roundNumber}</span>
            </div>
            <button
              type="button"
              onClick={onCopyInviteLink}
              title="کپی لینک دعوت مستقیم به اتاق"
              className="flex items-center gap-1.5 rounded-lg border border-[#D98A36]/30 bg-[#261C16] px-2.5 py-1 text-xs font-bold text-[#F0A94F] transition-colors hover:bg-[#332419] whitespace-nowrap shrink-0"
            >
              <span className="font-mono tracking-widest tabular-nums">{roomState.code}</span>
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Real RTT Ping + Voice + Sound + Leave */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline-block px-2 text-xs text-[#A3917E] tabular-nums whitespace-nowrap">
              {pingMs !== null ? `${pingMs} ms · ${qualityLabel}` : qualityLabel}
            </span>

            {/* Voice Join / Quick Mute with live mini-wave */}
            {!inVoice ? (
              <button
                type="button"
                disabled={voiceConnecting}
                onClick={onJoinLeaveVoice}
                className="flex items-center gap-1.5 rounded-lg border border-[#D98A36]/25 bg-[#261C16] px-3 py-1.5 text-xs font-semibold text-[#F5EDE3] transition-colors hover:border-[#2EA87E] whitespace-nowrap shrink-0"
              >
                <Mic className="h-3.5 w-3.5 text-[#2EA87E]" />
                <span>{voiceConnecting ? 'اتصال...' : 'صوت'}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 rounded-lg border border-[#2EA87E]/40 bg-[#182820] p-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  title="میوت سریع (کلید M)"
                  className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-[#F5EDE3] hover:bg-[#233A2E] whitespace-nowrap"
                >
                  {muted ? (
                    <MicOff className="h-3.5 w-3.5 text-[#D9534F]" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-[#2EA87E]" />
                  )}
                  {!muted && (
                    <span className="flex h-3.5 items-end gap-0.5">
                      {[0.5, 1, 0.7].map((m, i) => (
                        <span
                          key={i}
                          className="w-0.5 rounded-full bg-[#2EA87E]"
                          style={{
                            height: '12px',
                            transformOrigin: 'bottom',
                            transform: `scaleY(${Math.max(0.2, Math.min(1, mySpeakingLevel * m * 1.6))})`,
                          }}
                        />
                      ))}
                    </span>
                  )}
                  <span>{muted ? 'میوت' : 'زنده'}</span>
                </button>
                <button
                  type="button"
                  onClick={onJoinLeaveVoice}
                  title="خروج از گفتگوی صوتی"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#D9534F] hover:bg-[#D9534F]/15"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'قطع صدا' : 'روشن کردن صدا'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] text-[#D6C7B5] hover:text-[#F5EDE3]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => onOpenDrawer('players')}
              aria-label="فهرست بازیکنان"
              className="flex items-center gap-1 rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] px-2.5 py-1.5 text-xs font-semibold text-[#D6C7B5] hover:text-[#F5EDE3] tabular-nums whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5" />
              <span>{roomState.players.length}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDrawer('chat')}
              className="relative flex items-center gap-1.5 rounded-lg border border-[#D98A36]/25 bg-[#261C16] px-2.5 py-1.5 text-xs font-semibold text-[#F5EDE3] hover:border-[#D98A36] whitespace-nowrap shrink-0"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#F0A94F]" />
              <span className="hidden sm:inline">چت</span>
              {unreadChatCount > 0 && (
                <span className="rounded bg-[#D9534F] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              title="خروج از میز"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D9534F]/25 bg-[#2A1715] text-[#F29A97] hover:bg-[#D9534F] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Compact Top-Center Word Tiles + Active Clue Banner (Leaves 3D Table Center Unobstructed) */}
        {roomState.phase !== 'setup' && (
          <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl border border-[#D98A36]/25 bg-[#18120E]/90 px-5 py-3 text-center max-w-2xl">
            {/* Revealed Letter Boxes */}
            <div className="flex flex-wrap items-center justify-center gap-1.5" dir="rtl">
              {Array.from({ length: Math.max(roomState.wordLength, roomState.revealedPrefix.length) }).map(
                (_, idx) => {
                  const wordSource = roomState.revealedWord || roomState.revealedPrefix;
                  const ch = wordSource[idx];
                  const isRevealed = Boolean(ch);
                  return (
                    <div
                      key={idx}
                      className={`flex h-10 w-9 items-center justify-center rounded-lg border text-lg font-extrabold ${
                        isRevealed
                          ? 'border-[#D98A36] bg-[#2D2016] text-[#F5EDE3]'
                          : 'border-dashed border-[#A3917E]/30 bg-[#120E0C]/70 text-transparent'
                      }`}
                    >
                      {ch || '·'}
                    </div>
                  );
                }
              )}
            </div>

            {/* Active Clue or Countdown Display */}
            {clue && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
                <span className="text-xs font-semibold text-[#D98A36]">
                  سرنخ {clue.playerName}:
                </span>
                <span className="font-bold text-[#F5EDE3]">«{clue.clueText}»</span>
                {clueRemainingSeconds !== null && roomState.phase === 'clue' && (
                  <span className="text-xs text-[#E06D53] tabular-nums">
                    ({clueRemainingSeconds} ثانیه)
                  </span>
                )}
              </div>
            )}

            {roomState.phase === 'countdown' && (
              <div className="flex items-center gap-2 text-sm font-bold text-[#F29A97] tabular-nums">
                <Zap className="h-4 w-4 text-[#F0A94F]" />
                <span>شمارش معکوس کانتکت: {countdownSeconds} ثانیه تا ثبت نهایی!</span>
              </div>
            )}

            {roomState.phase === 'ended' && (
              <div className="text-sm font-bold text-[#F0A94F]">{roomState.winnerMessage}</div>
            )}
          </div>
        )}
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="pointer-events-none flex flex-col items-center">
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-xl border border-b-0 border-[#D98A36]/25 bg-[#18120E]/94 px-4 py-1 text-xs font-semibold text-[#D6C7B5] transition-colors hover:text-[#F0A94F]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>نمایش کنترل‌های بازی</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>جمع کردن پنل (نمای سینمایی)</span>
            </>
          )}
        </button>

        {/* Bottom Dock Container */}
        <div
          className={`pointer-events-auto w-full max-w-4xl rounded-2xl border border-[#D98A36]/25 bg-[#18120E]/95 p-4 transition-transform duration-200 ease-out ${
            dockCollapsed ? 'translate-y-[120%] opacity-0 pointer-events-none h-0 p-0 overflow-hidden' : 'translate-y-0 opacity-100'
          }`}
        >
          {/* Phase-Specific Controls */}
          {roomState.phase === 'setup' && (
            <div>
              {isHost ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#F0A94F] whitespace-nowrap">
                    <Crown className="h-4 w-4" />
                    <span>شما میزبان هستید</span>
                  </div>
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={secretInput}
                      maxLength={40}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder="کلمه مخفی فارسی (مثلاً: پروانه)"
                      className="min-w-0 flex-1 rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-3.5 py-2 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
                    />
                    <button
                      type="button"
                      onClick={onRequestWordSuggestion}
                      title="پیشنهاد کلمه تصادفی از این دسته‌بندی"
                      className="flex items-center gap-1 rounded-xl border border-[#D98A36]/30 bg-[#261C16] px-3 py-2 text-xs font-semibold text-[#F0A94F] hover:bg-[#332419] whitespace-nowrap shrink-0"
                    >
                      <Dices className="h-4 w-4" />
                      <span>پیشنهاد</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={secretInput.trim().length < 2}
                      onClick={() => onSetSecret(secretInput.trim())}
                      className="rounded-xl border border-[#D98A36]/40 bg-[#2A1F17] px-4 py-2 text-xs font-bold text-[#F5EDE3] hover:bg-[#3A2A1E] disabled:opacity-40 whitespace-nowrap"
                    >
                      {roomState.hasSecret ? 'تغییر کلمه' : 'ثبت کلمه'}
                    </button>
                    <button
                      type="button"
                      disabled={!roomState.hasSecret}
                      onClick={onStartRound}
                      className="rounded-xl bg-[#D98A36] px-5 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] disabled:opacity-40 whitespace-nowrap"
                    >
                      شروع راند {roomState.roundNumber}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#D6C7B5]">
                  <span>
                    میزبان (<strong className="text-[#F0A94F]">{hostPlayer?.name || 'میزبان'}</strong>) در حال انتخاب کلمه مخفی است...
                  </span>
                  <span className="text-xs text-[#A3917E]">
                    می‌توانید تا شروع راند در چت‌روم گفتگو کنید یا ری‌اکشن بفرستید.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Phase: Clue (No Active Clue Yet) */}
          {roomState.phase === 'clue' && !clue && (
            <div>
              {isHost ? (
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#D6C7B5]">
                  <span>منتظر ارسال سرنخ از طرف بازیکنان روی میز هستید...</span>
                  <button
                    type="button"
                    onClick={onEndGame}
                    className="rounded-lg border border-[#D9534F]/35 bg-[#2A1715] px-3 py-1.5 text-xs font-semibold text-[#F29A97] hover:bg-[#D9534F] hover:text-white whitespace-nowrap"
                  >
                    پایان راند
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!clueWord.trim() || !clueText.trim()) return;
                    onPostClue(clueText.trim(), clueWord.trim());
                    setClueText('');
                    setClueWord('');
                  }}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    value={clueWord}
                    maxLength={40}
                    onChange={(e) => setClueWord(e.target.value)}
                    placeholder={`کلمه ذهنی با «${roomState.revealedPrefix}»...`}
                    className="w-full sm:w-44 rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-3.5 py-2 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
                  />
                  <input
                    type="text"
                    value={clueText}
                    maxLength={180}
                    onChange={(e) => setClueText(e.target.value)}
                    placeholder="راهنمایی مبهم و هوشمندانه برای هم‌تیمی‌ها..."
                    className="min-w-0 flex-1 rounded-xl border border-[#D98A36]/25 bg-[#120E0C] px-3.5 py-2 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D98A36]"
                  />
                  <button
                    type="submit"
                    disabled={!clueWord.trim() || !clueText.trim()}
                    className="rounded-xl bg-[#D98A36] px-5 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    ارسال سرنخ
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Phase: Clue (Active Clue on Table) OR Countdown */}
          {(roomState.phase === 'clue' || roomState.phase === 'countdown') && clue && (
            <div>
              {isHost ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!disconnectInput.trim()) return;
                    onDisconnectGuess(disconnectInput.trim());
                    setDisconnectInput('');
                  }}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#F29A97] whitespace-nowrap">
                    <ShieldAlert className="h-4 w-4" />
                    <span>دیس‌کانکت میزبان:</span>
                  </div>
                  <input
                    type="text"
                    value={disconnectInput}
                    maxLength={40}
                    onChange={(e) => setDisconnectInput(e.target.value)}
                    placeholder="کلمه منظور آن‌ها را سریع حدس بزنید..."
                    className="min-w-0 flex-1 rounded-xl border border-[#D9534F]/35 bg-[#120E0C] px-3.5 py-2 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#D9534F]"
                  />
                  <button
                    type="submit"
                    disabled={!disconnectInput.trim()}
                    className="rounded-xl bg-[#D9534F] px-5 py-2 text-xs font-bold text-white hover:bg-[#E56561] disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    دیس‌کانکت!
                  </button>
                </form>
              ) : roomState.phase === 'clue' ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#D6C7B5]">
                    {isClueAuthor
                      ? 'سرنخ شما روی میز است؛ منتظر بمانید تا یکی از بازیکنان کانتکت بزند!'
                      : 'اگر حدس زدید منظور این سرنخ چه کلمه‌ای است، سریع کانتکت بزنید:'}
                  </div>
                  {!isClueAuthor && (
                    <button
                      type="button"
                      onClick={onConnectClue}
                      className="flex items-center gap-2 rounded-xl bg-[#2EA87E] px-6 py-2.5 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#3AC293] whitespace-nowrap shrink-0"
                    >
                      <Zap className="h-4 w-4" />
                      <span>من می‌دونم! (کانتکت)</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between text-sm text-[#F0A94F]">
                  <span>ارتباط برقرار شد! میزبان {countdownSeconds} ثانیه برای دیس‌کانکت فرصت دارد.</span>
                </div>
              )}
            </div>
          )}

          {/* Phase: Submit (Blind Simultaneous Word Submission) */}
          {roomState.phase === 'submit' && (
            <div>
              {canSubmitFinal && !hasSubmittedFinal ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!finalWordInput.trim()) return;
                    onSubmitWord(finalWordInput.trim());
                    setFinalWordInput('');
                  }}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#2EA87E] whitespace-nowrap">
                    <Sparkles className="h-4 w-4" />
                    <span>ثبت محرمانه تله‌پاتی:</span>
                  </div>
                  <input
                    type="text"
                    value={finalWordInput}
                    maxLength={40}
                    onChange={(e) => setFinalWordInput(e.target.value)}
                    placeholder={`کلمه‌ای که با «${roomState.revealedPrefix}» شروع می‌شود...`}
                    className="min-w-0 flex-1 rounded-xl border border-[#2EA87E]/40 bg-[#120E0C] px-3.5 py-2 text-sm text-[#F5EDE3] placeholder-[#A3917E] outline-none focus:border-[#2EA87E]"
                  />
                  <button
                    type="submit"
                    disabled={!finalWordInput.trim()}
                    className="rounded-xl bg-[#2EA87E] px-5 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#3AC293] disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    ثبت کلمه
                  </button>
                </form>
              ) : (
                <div className="text-center text-sm text-[#D6C7B5]">
                  {hasSubmittedFinal
                    ? 'کلمه شما با موفقیت ثبت شد؛ در انتظار ثبت کلمه طرف مقابل...'
                    : 'نویسنده سرنخ و کانتکت‌زننده در حال ثبت همزمان کلمه خود هستند...'}
                </div>
              )}
            </div>
          )}

          {/* Phase: Ended */}
          {roomState.phase === 'ended' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-[#D6C7B5]">
                کلمه مخفی: <strong className="text-[#F0A94F]">{roomState.revealedWord}</strong>
                {roomState.settings.autoRotateHost && roomState.lastRoundSummary?.nextHostId && (
                  <span className="mr-3 text-xs text-[#A3917E]">
                    · میزبان راند بعد:{' '}
                    {roomState.players.find((p) => p.id === roomState.lastRoundSummary?.nextHostId)?.name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canStartNextRound && (
                  <button
                    type="button"
                    onClick={onNextRound}
                    className="flex items-center gap-1.5 rounded-xl bg-[#D98A36] px-5 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] whitespace-nowrap"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>راند بعدی</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenDrawer('players')}
                  className="rounded-xl border border-[#D98A36]/25 bg-[#261C16] px-4 py-2 text-xs font-semibold text-[#F5EDE3] hover:border-[#D98A36] whitespace-nowrap"
                >
                  جدول امتیازات
                </button>
              </div>
            </div>
          )}

          {/* Bottom Utility Row: 3D Floating Reactions + Camera Presets */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D98A36]/12 pt-2.5">
            <div className="flex items-center gap-1">
              <span className="ml-1 hidden text-[11px] text-[#A3917E] sm:inline">ری‌اکشن روی میز:</span>
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  title={`ارسال ری‌اکشن ${emoji}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5EDE3]/8 bg-[#221914] text-base transition-transform hover:-translate-y-0.5 hover:border-[#D98A36]/40"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#120E0C] p-1">
              <Camera className="mx-1.5 h-3.5 w-3.5 text-[#A3917E]" />
              {(
                [
                  { id: 'overview', label: 'میز کامل' },
                  { id: 'focus', label: 'کلوزآپ' },
                  { id: 'top', label: 'نمای بالا' },
                ] as { id: CameraPreset; label: string }[]
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeCameraPreset(preset.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    cameraPreset === preset.id
                      ? 'bg-[#D98A36] text-[#120E0C]'
                      : 'text-[#A3917E] hover:text-[#F5EDE3]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
