import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  HelpCircle,
  Lightbulb,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Palette,
  PhoneOff,
  QrCode,
  RotateCw,
  Settings2,
  Share2,
  Shield,
  ShieldAlert,
  Sliders,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CAFE_THEMES,
  POWERUP_META,
  REACTION_EMOJIS,
  TEAM_META,
  WORD_CATEGORIES,
  type ActiveGraphicsTier,
  type CafeThemeId,
  type ComboEvent,
  type GraphicsPreference,
  type PowerUpEvent,
  type PowerUpType,
  type RoomState,
  type TeamId,
} from '../../shared/types';
import type { CameraPreset } from './CafeArena3D';
import type { ConnectionQuality, ConnectionStatus } from '../lib/socket';

interface GameRoomViewProps {
  roomState: RoomState;
  playerId: string;
  isSpectator: boolean;
  pingMs: number | null;
  connectionStatus: ConnectionStatus;
  connectionQuality: ConnectionQuality;
  countdownSeconds: number;
  clueRemainingSeconds: number | null;
  submitRemainingSeconds: number | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  cafeTheme: CafeThemeId;
  onChangeCafeTheme: (theme: CafeThemeId) => void;
  graphicsPreference: GraphicsPreference;
  activeGraphicsTier: ActiveGraphicsTier;
  onToggleGraphics: () => void;
  inVoice: boolean;
  muted: boolean;
  voiceConnecting: boolean;
  mySpeakingLevel: number;
  onJoinLeaveVoice: () => void;
  onToggleMute: () => void;
  unreadChatCount: number;
  onOpenDrawer: (tab: 'chat' | 'players' | 'log') => void;
  onOpenHostControls: () => void;
  onOpenInviteQr: () => void;
  onOpenAudioMixer: () => void;
  onOpenTutorial: () => void;
  onOpenShareResult: () => void;
  cameraPreset: CameraPreset;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  selectedPlayerId: string | null;
  onClearSelectedPlayer: () => void;
  activeComboBanner: ComboEvent | null;
  activePowerUpBanner: PowerUpEvent | null;
  hostPrivateHint: string | null;
  suggestedWord: { word: string; seq: number } | null;
  onRequestWordSuggestion: () => void;
  onSetSecret: (word: string) => void;
  onStartRound: () => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onTakeSeat: () => void;
  onSwitchTeam: (team: TeamId) => void;
  onUsePowerUp: (powerType: PowerUpType) => void;
  onPostClue: (clue: string, word: string) => void;
  onConnectClue: () => void;
  onDisconnectGuess: (guess: string) => void;
  onSubmitWord: (word: string) => void;
  onNextRound: () => void;
  onEndGame: () => void;
  onSendReaction: (emoji: string, targetPlayerId?: string) => void;
  onLeaveRoom: () => void;
}

export const GameRoomView: React.FC<GameRoomViewProps> = ({
  roomState,
  playerId,
  isSpectator,
  pingMs,
  connectionStatus,
  connectionQuality,
  countdownSeconds,
  clueRemainingSeconds,
  submitRemainingSeconds,
  soundEnabled,
  onToggleSound,
  cafeTheme,
  onChangeCafeTheme,
  graphicsPreference,
  activeGraphicsTier,
  onToggleGraphics,
  inVoice,
  muted,
  voiceConnecting,
  mySpeakingLevel,
  onJoinLeaveVoice,
  onToggleMute,
  unreadChatCount,
  onOpenDrawer,
  onOpenHostControls,
  onOpenInviteQr,
  onOpenAudioMixer,
  onOpenTutorial,
  onOpenShareResult,
  cameraPreset,
  onChangeCameraPreset,
  selectedPlayerId,
  onClearSelectedPlayer,
  activeComboBanner,
  activePowerUpBanner,
  hostPrivateHint,
  suggestedWord,
  onRequestWordSuggestion,
  onSetSecret,
  onStartRound,
  onAddBot,
  onRemoveBot,
  onTakeSeat,
  onSwitchTeam,
  onUsePowerUp,
  onPostClue,
  onConnectClue,
  onDisconnectGuess,
  onSubmitWord,
  onNextRound,
  onEndGame,
  onSendReaction,
  onLeaveRoom,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [secretInput, setSecretInput] = useState('');
  const [showHostSecret, setShowHostSecret] = useState(false);
  const [clueWord, setClueWord] = useState('');
  const [clueText, setClueText] = useState('');
  const [disconnectInput, setDisconnectInput] = useState('');
  const [finalWordInput, setFinalWordInput] = useState('');

  // Bug #12 fix: trigger effect on seq counter so suggesting the same word twice still fills secretInput
  useEffect(() => {
    if (suggestedWord?.word) {
      setSecretInput(suggestedWord.word);
    }
  }, [suggestedWord?.word, suggestedWord?.seq]);

  // Clear stale inputs automatically when phase or round changes
  useEffect(() => {
    if (roomState.phase === 'setup') {
      setSecretInput('');
      setShowHostSecret(false);
      setClueWord('');
      setClueText('');
      setDisconnectInput('');
      setFinalWordInput('');
    } else if (roomState.phase === 'clue' && !roomState.currentClue) {
      setDisconnectInput('');
      setFinalWordInput('');
    } else if (roomState.phase === 'submit') {
      setFinalWordInput('');
    }
  }, [roomState.phase, roomState.roundNumber, roomState.currentClue]);

  // Keyboard shortcuts: M for mute, H for cinema mode toggle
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

  const isHost = !isSpectator && roomState.hostId === playerId;
  const myPlayer = !isSpectator ? roomState.players.find((p) => p.id === playerId) || null : null;
  const hostPlayer = roomState.players.find((p) => p.id === roomState.hostId);
  const clue = roomState.currentClue;
  const isClueAuthor = !isSpectator && clue?.playerId === playerId;
  const isConnector = !isSpectator && roomState.connectedPlayerId === playerId;
  const hasSubmittedFinal = !isSpectator && roomState.submittedPlayerIds.includes(playerId);
  const canSubmitFinal = !isSpectator && roomState.phase === 'submit' && (isClueAuthor || isConnector);
  const botsCount = roomState.players.filter((p) => p.isBot).length;
  const nextHostObj = roomState.players.find((p) => p.id === roomState.lastRoundSummary?.nextHostId);
  const canStartNextRound =
    !isSpectator &&
    (isHost ||
      (roomState.phase === 'ended' &&
        (roomState.lastRoundSummary?.nextHostId === playerId ||
          Boolean(hostPlayer?.isBot) ||
          Boolean(nextHostObj?.isBot))));

  const selectedPlayer = selectedPlayerId
    ? roomState.players.find((p) => p.id === selectedPlayerId) || null
    : null;

  const categoryLabel =
    roomState.settings.customPackTitle ||
    WORD_CATEGORIES.find((c) => c.id === roomState.settings.category)?.label ||
    'عمومی';
  const modeLabel =
    roomState.settings.mode === 'blitz'
      ? 'سرعتی'
      : roomState.settings.mode === 'category'
        ? 'موضوعی'
        : 'کلاسیک';

  const qualityLabel =
    connectionStatus !== 'connected'
      ? 'اتصال مجدد'
      : connectionQuality === 'excellent'
        ? 'عالی'
        : connectionQuality === 'good'
          ? 'خوب'
          : 'ضعیف';

  const tierText =
    graphicsPreference === 'turbo'
      ? 'سریع'
      : activeGraphicsTier === 'turbo'
        ? 'خودکار (سریع)'
        : activeGraphicsTier === 'balanced'
          ? 'خودکار (بهینه)'
          : 'خودکار (عالی)';

  const currentThemeObj = CAFE_THEMES.find((t) => t.id === cafeTheme) || CAFE_THEMES[0];
  const cycleCafeTheme = () => {
    const idx = CAFE_THEMES.findIndex((t) => t.id === cafeTheme);
    const next = CAFE_THEMES[(idx + 1) % CAFE_THEMES.length];
    onChangeCafeTheme(next.id);
  };

  // Power-Up card usability states
  const powerUps = myPlayer?.powerUps || { freeze: 0, shield: 0, hint: 0 };
  const canUseFreeze =
    !isSpectator &&
    powerUps.freeze > 0 &&
    (roomState.phase === 'countdown' ||
      (roomState.phase === 'clue' && Boolean(clue) && roomState.settings.mode === 'blitz'));
  const canUseShield =
    !isSpectator &&
    !isHost &&
    powerUps.shield > 0 &&
    (roomState.phase === 'clue' || roomState.phase === 'countdown') &&
    Boolean(clue) &&
    !clue?.shielded;
  const canUseHint =
    !isSpectator &&
    powerUps.hint > 0 &&
    (roomState.phase === 'clue' || roomState.phase === 'countdown') &&
    Boolean(clue) &&
    (isHost ? !hostPrivateHint : !clue?.hintNote);

  const showPowerUpBar =
    !isSpectator && (roomState.phase === 'clue' || roomState.phase === 'countdown');

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Compact HUD Bar */}
      <div className="flex flex-col items-center gap-2">
        <header className="pointer-events-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D98A36]/20 bg-[#18120E]/94 px-3.5 py-2">
          {/* Room Identity */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-xl text-[#F0A94F] whitespace-nowrap shrink-0">
              کانتکت
            </span>
            <div className="hidden items-center gap-2 text-xs text-[#D6C7B5] md:flex whitespace-nowrap">
              <span className="font-semibold text-[#F5EDE3] truncate max-w-[125px]">
                {roomState.settings.title}
              </span>
              <span className="text-[#A3917E]">·</span>
              <span>{modeLabel}</span>
              <span className="text-[#A3917E]">·</span>
              <span className="truncate max-w-[110px]">{categoryLabel}</span>
              <span className="text-[#A3917E]">·</span>
              <span className="tabular-nums text-[#F0A94F]">
                {roomState.settings.tournamentRounds > 0
                  ? `کاپ ${roomState.roundNumber}/${roomState.settings.tournamentRounds}`
                  : `راند ${roomState.roundNumber}`}
              </span>
              {roomState.tableCombo >= 2 && (
                <>
                  <span className="text-[#A3917E]">·</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#2EA87E] tabular-nums">
                    <Flame className="h-3.5 w-3.5 text-[#F0A94F]" />
                    کمبو ×{roomState.tableCombo >= 3 ? '2' : '1.5'}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenInviteQr}
              title="نمایش کد QR و لینک دعوت سریع"
              aria-label={`دعوت و کد اتاق ${roomState.code}`}
              className="flex items-center gap-1.5 rounded-lg border border-[#D98A36]/30 bg-[#261C16] px-2.5 py-1 text-xs font-bold text-[#F0A94F] transition-colors hover:bg-[#332419] whitespace-nowrap shrink-0"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span className="font-mono tracking-widest tabular-nums">{roomState.code}</span>
            </button>
          </div>

          {/* Right HUD Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden xl:inline-block px-1.5 text-xs text-[#A3917E] tabular-nums whitespace-nowrap">
              {pingMs !== null ? `${pingMs} ms · ${qualityLabel}` : qualityLabel}
            </span>

            {isHost && (
              <button
                type="button"
                onClick={onOpenHostControls}
                aria-label="پنل کنترل میزبان"
                title="تنظیمات اتاق، بسته کلمات و مدیریت بازیکنان"
                className="flex items-center gap-1 rounded-lg border border-[#D98A36]/35 bg-[#2B1F15] px-2.5 py-1.5 text-xs font-bold text-[#F0A94F] hover:bg-[#38281B] whitespace-nowrap shrink-0"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">میزبان</span>
              </button>
            )}

            {!isSpectator &&
              (!inVoice ? (
                <button
                  type="button"
                  disabled={voiceConnecting}
                  onClick={onJoinLeaveVoice}
                  className="flex items-center gap-1.5 rounded-lg border border-[#D98A36]/25 bg-[#261C16] px-2.5 py-1.5 text-xs font-semibold text-[#F5EDE3] transition-colors hover:border-[#2EA87E] whitespace-nowrap shrink-0"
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
                    aria-label="خروج از گفتگوی صوتی"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#D9534F] hover:bg-[#D9534F]/15"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

            <button
              type="button"
              onClick={onOpenAudioMixer}
              aria-label="باز کردن میکسر صدا"
              title="میکسر سه‌کاناله صدا"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] text-[#D6C7B5] hover:text-[#F0A94F]"
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>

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
              onClick={onOpenTutorial}
              aria-label="راهنمای سریع قوانین"
              title="راهنمای تعاملی بازی"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] text-[#D6C7B5] hover:text-[#F0A94F]"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onOpenDrawer('players')}
              aria-label="فهرست بازیکنان"
              className="flex items-center gap-1 rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] px-2.5 py-1.5 text-xs font-semibold text-[#D6C7B5] hover:text-[#F5EDE3] tabular-nums whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5" />
              <span>{roomState.players.length}</span>
              {roomState.spectators.length > 0 && (
                <span className="text-[10px] text-[#A3917E]">+{roomState.spectators.length}</span>
              )}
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
              aria-label="خروج از میز"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D9534F]/25 bg-[#2A1715] text-[#F29A97] hover:bg-[#D9534F] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* 2-Team Cafe Duel Scoreboard Strip */}
        {roomState.settings.teamMode && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-xl border border-[#D98A36]/25 bg-[#18120E]/94 px-4 py-1.5 text-xs">
            <span className="flex items-center gap-1.5 font-bold tabular-nums text-[#F0A94F]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F0A94F]" />
              <span>{TEAM_META.amber.label}: {roomState.teamScores.amber}</span>
            </span>
            <Swords className="h-3.5 w-3.5 text-[#A3917E]" />
            <span className="flex items-center gap-1.5 font-bold tabular-nums text-[#56DFAD]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2EA87E]" />
              <span>{TEAM_META.emerald.label}: {roomState.teamScores.emerald}</span>
            </span>
            {!isSpectator && myPlayer?.team && (roomState.phase === 'setup' || roomState.phase === 'ended') && (
              <button
                type="button"
                onClick={() => onSwitchTeam(myPlayer.team === 'amber' ? 'emerald' : 'amber')}
                className="flex items-center gap-1 rounded-lg border border-[#F5EDE3]/15 bg-[#241A15] px-2.5 py-1 text-[11px] font-semibold text-[#F5EDE3] hover:border-[#D98A36]"
              >
                <ArrowLeftRight className="h-3 w-3 text-[#F0A94F]" />
                <span>تغییر تیم</span>
              </button>
            )}
          </div>
        )}

        {/* Active Power-Up Event Banner */}
        {activePowerUpBanner && (
          <div
            role="status"
            className={`pointer-events-none flex items-center gap-2 rounded-xl border px-4 py-1.5 text-xs font-bold shadow-xl ${
              activePowerUpBanner.powerType === 'freeze'
                ? 'border-[#5CC9F5]/55 bg-[#12222B]/96 text-[#8CE0FF]'
                : activePowerUpBanner.powerType === 'shield'
                  ? 'border-[#F0A94F]/55 bg-[#2A2011]/96 text-[#F7CA69]'
                  : 'border-[#2EA87E]/55 bg-[#12261E]/96 text-[#7AE8BE]'
            }`}
          >
            <span>{POWERUP_META[activePowerUpBanner.powerType].icon}</span>
            <span>{activePowerUpBanner.playerName}:</span>
            <span className="font-normal text-[#F5EDE3]">{activePowerUpBanner.message}</span>
          </div>
        )}

        {/* Celebratory Combo / Speed / Disconnect / Champion Event Strip */}
        {activeComboBanner && (
          <div
            role="status"
            className={`pointer-events-none flex items-center gap-2.5 rounded-xl border px-4 py-2 text-xs font-bold shadow-xl transition-all duration-200 ${
              activeComboBanner.kind === 'champion'
                ? 'border-[#F4C553] bg-[#2D2212]/96 text-[#F4C553]'
                : activeComboBanner.kind === 'disconnect'
                  ? 'border-[#E06D53] bg-[#2C1614]/96 text-[#F5B7B5]'
                  : 'border-[#2EA87E] bg-[#142920]/96 text-[#7AE8BE]'
            }`}
          >
            {activeComboBanner.kind === 'champion' ? (
              <Trophy className="h-4 w-4 shrink-0" />
            ) : (
              <Flame className="h-4 w-4 shrink-0 text-[#F0A94F]" />
            )}
            <span>{activeComboBanner.title}</span>
            <span className="font-normal text-[#F5EDE3]">{activeComboBanner.subtitle}</span>
          </div>
        )}

        {/* Compact Top-Center Word Tiles + Active Clue Banner + Host Private Secret */}
        {roomState.phase !== 'setup' && (
          <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl border border-[#D98A36]/25 bg-[#18120E]/94 px-5 py-2.5 text-center max-w-2xl">
            <div className="flex flex-wrap items-center justify-center gap-1.5" dir="rtl">
              {Array.from({ length: Math.max(roomState.wordLength, roomState.revealedPrefix.length) }).map(
                (_, idx) => {
                  const wordSource = roomState.revealedWord || roomState.revealedPrefix;
                  const ch = wordSource[idx];
                  const isRevealed = Boolean(ch);
                  const isSpace = ch === ' ' || ch === '\u200c';
                  return (
                    <div
                      key={idx}
                      className={`flex h-9 w-8 sm:h-10 sm:w-9 items-center justify-center rounded-lg border text-base sm:text-lg font-extrabold ${
                        isSpace
                          ? 'border-transparent bg-transparent w-3'
                          : isRevealed
                            ? 'border-[#D98A36] bg-[#2D2016] text-[#F5EDE3]'
                            : 'border-dashed border-[#A3917E]/30 bg-[#120E0C]/70 text-transparent'
                      }`}
                    >
                      {isSpace ? '' : ch || '·'}
                    </div>
                  );
                }
              )}
            </div>

            {/* Host Private Secret Reminder (never sent to guessers) */}
            {isHost && roomState.hostPrivateSecret && roomState.phase !== 'ended' && (
              <div className="flex items-center gap-2 text-[11px] text-[#D6C7B5]">
                <span>کلمه مخفی شما:</span>
                <strong className="font-bold text-[#F0A94F]">
                  {showHostSecret ? roomState.hostPrivateSecret : '••••••'}
                </strong>
                <button
                  type="button"
                  onClick={() => setShowHostSecret((v) => !v)}
                  aria-label={showHostSecret ? 'پنهان کردن کلمه مخفی' : 'نمایش کلمه مخفی'}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D98A36]/25 bg-[#241A15] px-1.5 py-0.5 text-[10px] text-[#F0A94F] hover:bg-[#31231B]"
                >
                  {showHostSecret ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  <span>{showHostSecret ? 'مخفی' : 'نمایش'}</span>
                </button>
              </div>
            )}

            {clue && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm">
                <span className="font-semibold text-[#D98A36]">سرنخ {clue.playerName}:</span>
                <span className="font-bold text-[#F5EDE3]">«{clue.clueText}»</span>
                {clueRemainingSeconds !== null && roomState.phase === 'clue' && (
                  <span className="text-xs text-[#E06D53] tabular-nums">
                    ({clueRemainingSeconds} ثانیه)
                  </span>
                )}
              </div>
            )}

            {clue?.shielded && (
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#F7CA69]">
                <Shield className="h-3.5 w-3.5" />
                <span>سپر کانتکت فعال است — اولین دیس‌کانکت درست میزبان خنثی می‌شود</span>
              </div>
            )}

            {clue?.hintNote && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7AE8BE]">
                <Lightbulb className="h-3.5 w-3.5" />
                <span>الهام کافه: {clue.hintNote}</span>
              </div>
            )}

            {isHost && hostPrivateHint && clue && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F0A94F]">
                <Lightbulb className="h-3.5 w-3.5" />
                <span>الهام مخفی میزبان: {hostPrivateHint}</span>
              </div>
            )}

            {roomState.phase === 'countdown' && (
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#F29A97] tabular-nums">
                <Zap className="h-4 w-4 text-[#F0A94F]" />
                <span>شمارش معکوس کانتکت: {countdownSeconds} ثانیه تا ثبت نهایی!</span>
              </div>
            )}

            {roomState.phase === 'submit' && submitRemainingSeconds !== null && (
              <div className="text-xs font-semibold text-[#2EA87E] tabular-nums">
                مهلت ثبت همزمان تله‌پاتی: {submitRemainingSeconds} ثانیه
              </div>
            )}

            {roomState.phase === 'ended' && (
              <div className="text-xs sm:text-sm font-bold text-[#F0A94F]">{roomState.winnerMessage}</div>
            )}
          </div>
        )}
      </div>

      {/* Selected 3D Player Mini-Card */}
      {selectedPlayer && (
        <div className="pointer-events-auto self-center sm:self-end mb-2 w-72 rounded-2xl border border-[#D98A36]/35 bg-[#1B1410]/96 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 bg-[#120E0C] text-lg"
                style={{ borderColor: selectedPlayer.color }}
              >
                {selectedPlayer.avatar}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[#F5EDE3]">{selectedPlayer.name}</div>
                <div className="text-[11px] text-[#A3917E] tabular-nums">
                  {selectedPlayer.score} امتیاز
                  {selectedPlayer.team ? ` · ${TEAM_META[selectedPlayer.team].label}` : ''}
                  {selectedPlayer.streak >= 2 ? ` · 🔥 ${selectedPlayer.streak}` : ''}
                  {selectedPlayer.id === roomState.hostId ? ' · میزبان' : selectedPlayer.isBot ? ' · ربات' : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearSelectedPlayer}
              aria-label="بستن کارت بازیکن"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A3917E] hover:bg-[#261C16] hover:text-[#F5EDE3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-[#D98A36]/15 pt-2">
            <span className="text-[11px] text-[#D6C7B5]">ارسال ری‌اکشن به سمت فنجان او:</span>
            <div className="flex items-center gap-1">
              {(['☕', '👏', '🔥'] as const).map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onSendReaction(em, selectedPlayer.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#F5EDE3]/10 bg-[#261C16] text-sm hover:border-[#F0A94F]"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="pointer-events-none flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-t-xl border border-b-0 border-[#D98A36]/25 bg-[#18120E]/94 px-3.5 py-0.5 text-[11px] font-semibold text-[#D6C7B5] transition-colors hover:text-[#F0A94F]"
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

        <div
          className={`pointer-events-auto w-full max-w-4xl rounded-2xl border border-[#D98A36]/25 bg-[#18120E]/95 p-3.5 sm:p-4 transition-transform duration-200 ease-out ${
            dockCollapsed
              ? 'translate-y-[120%] opacity-0 pointer-events-none h-0 p-0 overflow-hidden'
              : 'translate-y-0 opacity-100'
          }`}
        >
          {/* Live Spectator Control Strip */}
          {isSpectator ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-[#D6C7B5]">
                <Eye className="h-4 w-4 text-[#F0A94F] shrink-0" />
                <span>
                  در حالت <strong className="text-[#F0A94F]">تماشاگر زنده</strong> هستید؛ می‌توانید روی هر فنجان کلیک کنید، چت کنید یا ری‌اکشن بفرستید.
                </span>
              </div>
              {roomState.players.length < 10 && (
                <button
                  type="button"
                  onClick={onTakeSeat}
                  className="flex items-center gap-1.5 rounded-xl bg-[#2EA87E] px-4 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#38C091] whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>نشستن پشت میز</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Phase: Setup */}
              {roomState.phase === 'setup' && (
                <div className="space-y-2.5">
                  {isHost ? (
                    <>
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#F0A94F] whitespace-nowrap">
                          <Crown className="h-4 w-4" />
                          <span>میزبان راند {roomState.roundNumber}</span>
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
                            title="پیشنهاد کلمه تصادفی"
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
                            className="rounded-xl border border-[#D98A36]/40 bg-[#2A1F17] px-3.5 py-2 text-xs font-bold text-[#F5EDE3] hover:bg-[#3A2A1E] disabled:opacity-40 whitespace-nowrap"
                          >
                            {roomState.hasSecret ? 'تغییر کلمه' : 'ثبت کلمه'}
                          </button>
                          <button
                            type="button"
                            disabled={!roomState.hasSecret}
                            onClick={onStartRound}
                            className="rounded-xl bg-[#D98A36] px-4 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] disabled:opacity-40 whitespace-nowrap"
                          >
                            شروع راند
                          </button>
                        </div>
                      </div>

                      {/* Smart Bot quick seat controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A3917E]">
                        <span>
                          {roomState.players.length < 3
                            ? 'برای بازی روان‌تر با جمع کوچک، می‌توانید ربات هوشمند فارسی اضافه کنید.'
                            : `${roomState.players.length} بازیکن آماده شروع راند هستند.`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={botsCount >= 3 || roomState.players.length >= 10}
                            onClick={onAddBot}
                            className="flex items-center gap-1 rounded-lg border border-[#2EA87E]/35 bg-[#16261F] px-2.5 py-1 text-[11px] font-bold text-[#7AE8BE] hover:bg-[#1E352B] disabled:opacity-40 whitespace-nowrap"
                          >
                            <Bot className="h-3.5 w-3.5" />
                            <span>+ افزودن ربات ({botsCount}/3)</span>
                          </button>
                          {botsCount > 0 && (
                            <button
                              type="button"
                              onClick={onRemoveBot}
                              className="flex items-center gap-1 rounded-lg border border-[#D9534F]/30 bg-[#281614] px-2.5 py-1 text-[11px] font-semibold text-[#F29A97] hover:bg-[#381C19] whitespace-nowrap"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              <span>حذف ربات</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#D6C7B5]">
                      <span>
                        میزبان (<strong className="text-[#F0A94F]">{hostPlayer?.name || 'میزبان'}</strong>) در حال انتخاب کلمه مخفی است...
                      </span>
                      <span className="text-xs text-[#A3917E]">
                        روی هر فنجان در صحنه سه‌بعدی کلیک کنید تا دوربین روی آن بازیکن فوکوس کند.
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

              {/* Phase: Clue (Active) OR Countdown */}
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
                        placeholder="کلمه منظور آن‌ها را سریع حدس بزنید (+۱۰ جایزه سرعتی)..."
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
                          : 'اگر حدس زدید منظور این سرنخ چیست، سریع کانتکت بزنید (زیر ۸ ثانیه = +۱۰ سرعتی):'}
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

              {/* Cafe Power Cards Strip (during clue & countdown) */}
              {showPowerUpBar && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#D98A36]/12 pt-2.5">
                  <span className="text-[11px] font-semibold text-[#A3917E]">کارت‌های قدرت کافه:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canUseFreeze}
                      onClick={() => onUsePowerUp('freeze')}
                      title={POWERUP_META.freeze.description}
                      className="flex items-center gap-1.5 rounded-lg border border-[#5CC9F5]/35 bg-[#12222B] px-2.5 py-1.5 text-[11px] font-bold text-[#8CE0FF] transition-colors hover:bg-[#1A313E] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                    >
                      <Snowflake className="h-3.5 w-3.5" />
                      <span>توقف زمان</span>
                      <span className="font-mono tabular-nums text-[#F5EDE3]">({powerUps.freeze})</span>
                    </button>

                    {!isHost && (
                      <button
                        type="button"
                        disabled={!canUseShield}
                        onClick={() => onUsePowerUp('shield')}
                        title={POWERUP_META.shield.description}
                        className="flex items-center gap-1.5 rounded-lg border border-[#F0A94F]/35 bg-[#2A2011] px-2.5 py-1.5 text-[11px] font-bold text-[#F7CA69] transition-colors hover:bg-[#3A2C17] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>سپر کانتکت</span>
                        <span className="font-mono tabular-nums text-[#F5EDE3]">({powerUps.shield})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canUseHint}
                      onClick={() => onUsePowerUp('hint')}
                      title={POWERUP_META.hint.description}
                      className="flex items-center gap-1.5 rounded-lg border border-[#2EA87E]/35 bg-[#12261E] px-2.5 py-1.5 text-[11px] font-bold text-[#7AE8BE] transition-colors hover:bg-[#19352A] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>الهام کافه</span>
                      <span className="font-mono tabular-nums text-[#F5EDE3]">({powerUps.hint})</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Phase: Submit */}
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

              {/* Phase: Ended (+ Tournament Champion Podium + Share Result Card) */}
              {roomState.phase === 'ended' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-[#D6C7B5]">
                    {roomState.tournamentFinished && roomState.tournamentChampion ? (
                      <span className="inline-flex items-center gap-2 font-bold text-[#F4C553]">
                        <Trophy className="h-4 w-4" />
                        <span>
                          قهرمان کاپ: {roomState.tournamentChampion.avatar} {roomState.tournamentChampion.name} ({roomState.tournamentChampion.score} امتیاز)
                        </span>
                      </span>
                    ) : (
                      <>
                        کلمه مخفی: <strong className="text-[#F0A94F]">{roomState.revealedWord}</strong>
                        {roomState.settings.autoRotateHost && nextHostObj && (
                          <span className="mr-3 text-xs text-[#A3917E]">
                            · میزبان راند بعد: {nextHostObj.name}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {roomState.lastRoundSummary && (
                      <button
                        type="button"
                        onClick={onOpenShareResult}
                        className="flex items-center gap-1.5 rounded-xl border border-[#2EA87E]/45 bg-[#152820] px-3.5 py-2 text-xs font-bold text-[#7AE8BE] hover:bg-[#1D382D] whitespace-nowrap"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>کارت نتیجه</span>
                      </button>
                    )}
                    {canStartNextRound && (
                      <button
                        type="button"
                        onClick={onNextRound}
                        className="flex items-center gap-1.5 rounded-xl bg-[#D98A36] px-5 py-2 text-xs font-bold text-[#120E0C] hover:bg-[#F0A94F] whitespace-nowrap"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        <span>{roomState.tournamentFinished ? 'شروع کاپ جدید' : 'راند بعدی'}</span>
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
            </>
          )}

          {/* Bottom Utility Row: 3D Reactions + Theme + Adaptive Graphics + Smart Camera Presets */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D98A36]/12 pt-2.5">
            <div className="flex items-center gap-1">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  title={`ارسال ری‌اکشن ${emoji}`}
                  aria-label={`ارسال ری‌اکشن ${emoji}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F5EDE3]/8 bg-[#221914] text-base transition-transform hover:-translate-y-0.5 hover:border-[#D98A36]/40"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* 4-Theme Quick Cycler */}
              <button
                type="button"
                onClick={cycleCafeTheme}
                title={`تغییر تم نوری کافه (فعلی: ${currentThemeObj.label})`}
                className="flex items-center gap-1.5 rounded-lg border border-[#F5EDE3]/10 bg-[#120E0C] px-2.5 py-1 text-[11px] font-semibold text-[#D6C7B5] transition-colors hover:border-[#D98A36]/40 hover:text-[#F5EDE3] whitespace-nowrap"
              >
                <Palette className="h-3.5 w-3.5 text-[#F0A94F]" />
                <span>{currentThemeObj.label}</span>
              </button>

              {/* Instant Turbo / Auto Graphics Toggle */}
              <button
                type="button"
                onClick={onToggleGraphics}
                title="تغییر بین تنظیم هوشمند کیفیت و حالت سریع ۶۰ فریم"
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  graphicsPreference === 'turbo'
                    ? 'border-[#2EA87E] bg-[#162820] text-[#7AE8BE]'
                    : 'border-[#F5EDE3]/10 bg-[#120E0C] text-[#D6C7B5] hover:border-[#D98A36]/40'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>{tierText}</span>
              </button>

              {/* Smart Director + Manual Camera Presets */}
              <div className="flex items-center gap-0.5 rounded-lg bg-[#120E0C] p-1">
                <Camera className="mx-1 h-3.5 w-3.5 text-[#A3917E]" />
                {(
                  [
                    { id: 'auto', label: 'هوشمند' },
                    { id: 'overview', label: 'میز' },
                    { id: 'focus', label: 'کلوزآپ' },
                    { id: 'top', label: 'بالا' },
                  ] as { id: CameraPreset; label: string }[]
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeCameraPreset(preset.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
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
    </div>
  );
};
