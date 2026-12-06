import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, LogOut } from 'lucide-react';
import {
  AVATARS,
  PLAYER_COLORS,
  type ActiveGraphicsTier,
  type AudioMixerSettings,
  type CafeThemeId,
  type ChatMessage,
  type ComboEvent,
  type CustomWordPack,
  type GameMode,
  type GraphicsPreference,
  type PlayerProgressionState,
  type PowerUpEvent,
  type PowerUpType,
  type ReactionBurst,
  type RoundSummary,
  type TeamId,
  type WordCategoryId,
} from '../shared/types';
import {
  applyRoundToProgression,
  claimDailyMission,
  createDefaultProgression,
  normalizeProgressionForToday,
} from '../shared/progression';
import {
  auth,
  deleteCustomPackFromFirebase,
  ensureUserDocuments,
  extractProgressionFromAccount,
  fetchCustomPacks,
  recordCompletedMatch,
  saveCustomPackToFirebase,
  saveProgressionToFirebase,
  saveUserPreferences,
  signInWithGoogle,
  signOutUser,
  updatePlayerAppearance,
  type PublicPlayerProfile,
} from './lib/firebase';
import { soundEngine } from './lib/sound';
import { useGameSocket } from './lib/socket';
import { useVoiceChat } from './lib/voice';
import { CafeArena3D, type CameraPreset } from './components/CafeArena3D';
import { LobbyView } from './components/LobbyView';
import { LeaderboardView } from './components/LeaderboardView';
import { RulesView } from './components/RulesView';
import { GameRoomView } from './components/GameRoomView';
import { ChatDrawer } from './components/ChatDrawer';
import { HostControlsModal } from './components/HostControlsModal';
import { InteractiveTutorialModal } from './components/InteractiveTutorialModal';
import { ShareResultModal } from './components/ShareResultModal';
import { InviteQrModal } from './components/InviteQrModal';
import { AudioMixerPopover } from './components/AudioMixerPopover';

type LobbyNav = 'lobby' | 'leaderboard' | 'history' | 'rules';

const PROGRESSION_STORAGE_KEY = 'contact_progression_v1';
const CUSTOM_PACKS_STORAGE_KEY = 'contact_custom_packs_v1';
const THEME_STORAGE_KEY = 'contact_cafe_theme_v1';

function getInitialJoinCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return code.length === 4 ? code : '';
  } catch {
    return '';
  }
}

function shouldAutostartSolo(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

function loadGraphicsPref(): GraphicsPreference {
  try {
    return localStorage.getItem('contact_graphics_pref') === 'turbo' ? 'turbo' : 'auto';
  } catch {
    return 'auto';
  }
}

function loadCafeTheme(): CafeThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'rainy' || raw === 'neon' || raw === 'sunset') return raw;
    return 'cozy';
  } catch {
    return 'cozy';
  }
}

function loadProgression(): PlayerProgressionState {
  try {
    const raw = localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return createDefaultProgression();
    const parsed = JSON.parse(raw) as PlayerProgressionState;
    return normalizeProgressionForToday(parsed);
  } catch {
    return createDefaultProgression();
  }
}

function saveProgressionLocal(prog: PlayerProgressionState): void {
  try {
    localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(prog));
  } catch {
    // ignore
  }
}

function loadCustomPacksLocal(): CustomWordPack[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomWordPack[];
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function saveCustomPacksLocal(packs: CustomWordPack[]): void {
  try {
    localStorage.setItem(CUSTOM_PACKS_STORAGE_KEY, JSON.stringify(packs.slice(0, 20)));
  } catch {
    // ignore
  }
}

export function App() {
  const [nav, setNav] = useState<LobbyNav>('lobby');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<PublicPlayerProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('contact_name') || '';
    } catch {
      return '';
    }
  });
  const [avatar, setAvatar] = useState<string>(
    () => AVATARS[Math.floor(Math.random() * AVATARS.length)]
  );
  const [color, setColor] = useState<string>(
    () => PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
  );

  // Audio Mixer, Café Theme, Graphics, Progression & Custom Packs
  const [audioMixer, setAudioMixer] = useState<AudioMixerSettings>(() => soundEngine.getMixer());
  const [cafeTheme, setCafeTheme] = useState<CafeThemeId>(loadCafeTheme);
  const [graphicsPreference, setGraphicsPreference] = useState<GraphicsPreference>(loadGraphicsPref);
  const [activeGraphicsTier, setActiveGraphicsTier] = useState<ActiveGraphicsTier>(
    graphicsPreference === 'turbo' ? 'turbo' : 'balanced'
  );
  const [progression, setProgression] = useState<PlayerProgressionState>(loadProgression);
  const [customPacks, setCustomPacks] = useState<CustomWordPack[]>(loadCustomPacksLocal);

  // Room & UI state
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [recentReaction, setRecentReaction] = useState<ReactionBurst | null>(null);
  const [recentCombo, setRecentCombo] = useState<ComboEvent | null>(null);
  const [activeComboBanner, setActiveComboBanner] = useState<ComboEvent | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const [recentPowerUp, setRecentPowerUp] = useState<PowerUpEvent | null>(null);
  const [activePowerUpBanner, setActivePowerUpBanner] = useState<PowerUpEvent | null>(null);
  const powerUpTimerRef = useRef<number | null>(null);
  const [hostPrivateHint, setHostPrivateHint] = useState<string | null>(null);
  const [suggestedWord, setSuggestedWord] = useState<{ word: string; seq: number } | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('auto');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'log' | 'players'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Modals
  const [showHostControls, setShowHostControls] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showShareResult, setShowShareResult] = useState(false);
  const [showInviteQr, setShowInviteQr] = useState(false);
  const [showAudioMixer, setShowAudioMixer] = useState(false);

  // Integer-only timers
  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const [clueRemainingSeconds, setClueRemainingSeconds] = useState<number | null>(null);
  const [submitRemainingSeconds, setSubmitRemainingSeconds] = useState<number | null>(null);

  const initialJoinCode = useMemo(() => getInitialJoinCode(), []);
  const autostartSolo = useMemo(() => shouldAutostartSolo(), []);
  const autostartTriggeredRef = useRef(false);

  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const drawerTabRef = useRef(drawerTab);
  drawerTabRef.current = drawerTab;
  const savedRoundsRef = useRef<Set<string>>(new Set());
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const userProfileRef = useRef<PublicPlayerProfile | null>(null);
  userProfileRef.current = userProfile;
  const progressionRef = useRef<PlayerProgressionState>(progression);
  progressionRef.current = progression;
  const appearanceRef = useRef({ playerName, avatar, color });
  appearanceRef.current = { playerName, avatar, color };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    soundEngine.setAmbienceTheme(cafeTheme);
  }, [cafeTheme]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
      if (powerUpTimerRef.current) window.clearTimeout(powerUpTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      if (playerName.trim()) localStorage.setItem('contact_name', playerName.trim());
    } catch {
      // ignore
    }
  }, [playerName]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        return;
      }
      try {
        const { publicProfile, privateAccount } = await ensureUserDocuments(
          user,
          appearanceRef.current.avatar,
          appearanceRef.current.color
        );
        setUserProfile(publicProfile);
        if (publicProfile.displayName) setPlayerName(publicProfile.displayName);
        if (privateAccount.preferredAvatar) setAvatar(privateAccount.preferredAvatar);
        if (privateAccount.preferredColor) setColor(privateAccount.preferredColor);
        if (privateAccount.cafeTheme) {
          setCafeTheme(privateAccount.cafeTheme);
          try {
            localStorage.setItem(THEME_STORAGE_KEY, privateAccount.cafeTheme);
          } catch {
            // ignore
          }
        }
        if (
          typeof privateAccount.sfxVolume === 'number' ||
          typeof privateAccount.ambienceVolume === 'number' ||
          typeof privateAccount.voiceVolume === 'number'
        ) {
          const syncedMixer = soundEngine.setMixer({
            sfx: privateAccount.sfxVolume ?? soundEngine.getMixer().sfx,
            ambience: privateAccount.ambienceVolume ?? soundEngine.getMixer().ambience,
            voice: privateAccount.voiceVolume ?? soundEngine.getMixer().voice,
            muted: !privateAccount.soundEnabled,
          });
          setAudioMixer(syncedMixer);
        }

        const mergedProg = extractProgressionFromAccount(privateAccount, progressionRef.current);
        setProgression(mergedProg);
        saveProgressionLocal(mergedProg);

        // Merge cloud custom word packs with local ones
        const cloudPacks = await fetchCustomPacks(user.uid).catch(() => []);
        if (cloudPacks.length > 0) {
          setCustomPacks((local) => {
            const byId = new Map<string, CustomWordPack>();
            for (const p of local) byId.set(p.id, p);
            for (const p of cloudPacks) byId.set(p.id, p);
            const merged = Array.from(byId.values())
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .slice(0, 20);
            saveCustomPacksLocal(merged);
            return merged;
          });
        }
      } catch {
        // User remains signed in cleanly
      }
    });
    return unsub;
  }, []);

  const voiceSignalHandlerRef = useRef<(from: string, signal: unknown) => void>(() => {});
  const leaveVoiceRef = useRef<() => void>(() => {});
  const roomPlayersCountRef = useRef<number>(1);
  const playerIdRef = useRef<string | null>(null);
  const isSpectatorRef = useRef<boolean>(false);

  const handleRoundSummary = useCallback(
    async (summary: RoundSummary) => {
      soundEngine.victory();
      const myPid = playerIdRef.current;
      if (!myPid || isSpectatorRef.current || savedRoundsRef.current.has(summary.roundId)) {
        return;
      }
      savedRoundsRef.current.add(summary.roundId);

      // Update local progression (XP, Level, Badges, Daily Missions) even for guests!
      const { next: nextProg, xpEarned, newlyUnlockedBadges } = applyRoundToProgression(
        progressionRef.current,
        summary,
        myPid
      );
      setProgression(nextProg);
      saveProgressionLocal(nextProg);

      if (newlyUnlockedBadges.length > 0) {
        soundEngine.badgeUnlock();
        showToast(
          `🏅 مدال جدید باز شد: ${newlyUnlockedBadges.map((b) => `${b.icon} ${b.title}`).join('، ')} (+${xpEarned} XP)`
        );
      }

      const user = firebaseUserRef.current;
      const profile = userProfileRef.current;
      if (!user || !profile) return;

      try {
        const updated = await recordCompletedMatch(
          user,
          profile,
          summary,
          myPid,
          roomPlayersCountRef.current,
          appearanceRef.current.playerName || profile.displayName,
          appearanceRef.current.avatar,
          appearanceRef.current.color,
          nextProg,
          xpEarned
        );
        setUserProfile(updated);
        if (newlyUnlockedBadges.length === 0) {
          showToast(`نتیجه راند و +${xpEarned} XP در پروفایل Firebase ذخیره شد.`);
        }
      } catch {
        // Silent fallback without disrupting gameplay
      }
    },
    [showToast]
  );

  const handleComboEvent = useCallback((event: ComboEvent) => {
    setRecentCombo(event);
    setActiveComboBanner(event);
    if (event.kind === 'disconnect') {
      soundEngine.disconnect();
    } else if (event.kind === 'champion') {
      soundEngine.champion();
    } else {
      soundEngine.combo(event.multiplier);
    }
    if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    comboTimerRef.current = window.setTimeout(() => {
      setActiveComboBanner(null);
      comboTimerRef.current = null;
    }, 3600);
  }, []);

  const handlePowerUpEvent = useCallback((event: PowerUpEvent) => {
    setRecentPowerUp(event);
    setActivePowerUpBanner(event);
    if (event.powerType === 'freeze') {
      soundEngine.powerupFreeze();
    } else if (event.powerType === 'shield') {
      if (event.message.includes('خنثی')) soundEngine.shieldBreak();
      else soundEngine.powerupShield();
    } else {
      soundEngine.powerupHint();
    }
    if (powerUpTimerRef.current) window.clearTimeout(powerUpTimerRef.current);
    powerUpTimerRef.current = window.setTimeout(() => {
      setActivePowerUpBanner(null);
      powerUpTimerRef.current = null;
    }, 3800);
  }, []);

  const handleHostHintReveal = useCallback(
    (message: string) => {
      setHostPrivateHint(message);
      soundEngine.powerupHint();
      showToast(`💡 ${message}`);
    },
    [showToast]
  );

  const handleKicked = useCallback(
    (message: string) => {
      leaveVoiceRef.current();
      setDrawerOpen(false);
      setShowHostControls(false);
      setShowInviteQr(false);
      setShowShareResult(false);
      setSelectedPlayerId(null);
      setUnreadChatCount(0);
      setSuggestedWord(null);
      setHostPrivateHint(null);
      setActiveComboBanner(null);
      setActivePowerUpBanner(null);
      soundEngine.fail();
      showToast(message || 'توسط میزبان از اتاق خارج شدید.');
    },
    [showToast]
  );

  // Bug #11 fix: Only suppress unread counter when drawer is open AND actively on the chat tab
  const handleIncomingChat = useCallback((msg: ChatMessage) => {
    const viewingChat = drawerOpenRef.current && drawerTabRef.current === 'chat';
    if (!viewingChat && msg.playerId !== playerIdRef.current) {
      setUnreadChatCount((c) => c + 1);
    }
  }, []);

  const socket = useGameSocket({
    onError: (message) => {
      soundEngine.fail();
      showToast(message);
    },
    onReaction: (burst) => {
      soundEngine.reaction();
      setRecentReaction(burst);
    },
    onComboEvent: handleComboEvent,
    onPowerUpEvent: handlePowerUpEvent,
    onHostHintReveal: handleHostHintReveal,
    onKicked: handleKicked,
    onVoiceSignal: (from, signal) => {
      voiceSignalHandlerRef.current(from, signal);
    },
    onWordSuggestion: (word) => {
      setSuggestedWord((prev) => ({ word, seq: (prev?.seq ?? 0) + 1 }));
      soundEngine.click();
    },
    onRoundSummary: (summary) => {
      void handleRoundSummary(summary);
    },
    onChatMessage: handleIncomingChat,
  });

  playerIdRef.current = socket.playerId;
  isSpectatorRef.current = socket.isSpectator;
  roomPlayersCountRef.current = socket.roomState?.players.length || 1;

  const voice = useVoiceChat(
    socket.playerId,
    socket.roomState?.players || [],
    socket.send,
    showToast,
    audioMixer.muted ? 0 : audioMixer.voice
  );
  voiceSignalHandlerRef.current = voice.handleVoiceSignal;
  leaveVoiceRef.current = voice.leaveVoice;

  const inRoom = Boolean(socket.roomState && socket.playerId);

  // Mirror state on body data-state for reliable automated inspection
  useEffect(() => {
    if (!inRoom) {
      document.body.dataset.state = 'title';
    } else if (socket.roomState?.phase === 'ended') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [inRoom, socket.roomState?.phase]);

  // Support ?autostart=1 for instant solo practice launch
  useEffect(() => {
    if (!autostartSolo || autostartTriggeredRef.current || inRoom || socket.status !== 'connected') {
      return;
    }
    autostartTriggeredRef.current = true;
    const guestName = playerName.trim() || 'بازیکن';
    if (!playerName.trim()) setPlayerName(guestName);
    socket.send({
      type: 'room:create_solo',
      name: guestName,
      avatar,
      color,
      category: 'general',
      uid: firebaseUser?.uid || null,
      photoURL: firebaseUser?.photoURL || '',
    });
  }, [autostartSolo, inRoom, socket.status, playerName, avatar, color, firebaseUser, socket]);

  // Phase change audio feedback & host private hint reset
  const prevPhaseRef = useRef<string | null>(null);
  const prevRevealedRef = useRef<number>(0);
  const prevClueRef = useRef<string | null>(null);

  useEffect(() => {
    const rs = socket.roomState;
    if (!rs) {
      prevPhaseRef.current = null;
      prevRevealedRef.current = 0;
      prevClueRef.current = null;
      setSelectedPlayerId(null);
      setHostPrivateHint(null);
      setShowHostControls(false);
      setShowShareResult(false);
      setShowInviteQr(false);
      return;
    }

    if (rs.phase !== prevPhaseRef.current) {
      if (rs.phase === 'countdown') soundEngine.contact();
      else if (rs.phase === 'submit') soundEngine.click();
      if (rs.phase === 'setup' || rs.phase === 'ended') {
        setHostPrivateHint(null);
      }
      prevPhaseRef.current = rs.phase;
    }

    if (rs.revealedPrefix.length > prevRevealedRef.current && prevRevealedRef.current > 0) {
      soundEngine.success();
    }
    prevRevealedRef.current = rs.revealedPrefix.length;

    const clueSig = rs.currentClue ? `${rs.currentClue.playerId}:${rs.currentClue.createdAt}` : null;
    if (clueSig !== prevClueRef.current) {
      setHostPrivateHint(null);
      if (clueSig) soundEngine.clue();
      prevClueRef.current = clueSig;
    }
  }, [socket.roomState]);

  // Zero-idle-churn synchronized timers
  const lastTickSecRef = useRef<number>(-1);
  const countdownEndsAt = socket.roomState?.phase === 'countdown' ? socket.roomState.countdownEndsAt : null;
  const clueExpiresAt = socket.roomState?.phase === 'clue' ? socket.roomState.currentClue?.clueExpiresAt || null : null;
  const submitEndsAt = socket.roomState?.phase === 'submit' ? socket.roomState.submitEndsAt : null;

  useEffect(() => {
    if (!countdownEndsAt && !clueExpiresAt && !submitEndsAt) {
      lastTickSecRef.current = -1;
      setCountdownSeconds(0);
      setClueRemainingSeconds(null);
      setSubmitRemainingSeconds(null);
      return;
    }

    const updateClocks = () => {
      const syncedNow = Date.now() + socket.clockOffsetMs;

      if (countdownEndsAt) {
        const sec = Math.max(0, Math.ceil((countdownEndsAt - syncedNow) / 1000));
        setCountdownSeconds((prev) => (prev === sec ? prev : sec));
        if (sec > 0 && sec !== lastTickSecRef.current) {
          lastTickSecRef.current = sec;
          soundEngine.tick();
        }
      } else {
        lastTickSecRef.current = -1;
        setCountdownSeconds((prev) => (prev === 0 ? prev : 0));
      }

      if (clueExpiresAt) {
        const rem = Math.max(0, Math.ceil((clueExpiresAt - syncedNow) / 1000));
        setClueRemainingSeconds((prev) => (prev === rem ? prev : rem));
      } else {
        setClueRemainingSeconds((prev) => (prev === null ? prev : null));
      }

      if (submitEndsAt) {
        const rem = Math.max(0, Math.ceil((submitEndsAt - syncedNow) / 1000));
        setSubmitRemainingSeconds((prev) => (prev === rem ? prev : rem));
      } else {
        setSubmitRemainingSeconds((prev) => (prev === null ? prev : null));
      }
    };

    updateClocks();
    const id = window.setInterval(updateClocks, 200);
    return () => window.clearInterval(id);
  }, [countdownEndsAt, clueExpiresAt, submitEndsAt, socket.clockOffsetMs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showTutorial) setShowTutorial(false);
      else if (showAudioMixer) setShowAudioMixer(false);
      else if (showHostControls) setShowHostControls(false);
      else if (showInviteQr) setShowInviteQr(false);
      else if (showShareResult) setShowShareResult(false);
      else if (drawerOpen) setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTutorial, showAudioMixer, showHostControls, showInviteQr, showShareResult, drawerOpen]);

  const handleToggleGraphics = useCallback(() => {
    soundEngine.click();
    setGraphicsPreference((prev) => {
      const next: GraphicsPreference = prev === 'auto' ? 'turbo' : 'auto';
      try {
        localStorage.setItem('contact_graphics_pref', next);
      } catch {
        // ignore
      }
      if (firebaseUserRef.current) {
        void saveUserPreferences(firebaseUserRef.current.uid, {
          graphicsQuality: next === 'turbo' ? 'turbo' : 'high',
        }).catch(() => {});
      }
      showToast(
        next === 'turbo'
          ? 'حالت سریع فعال شد (سایه و ذرات سبک برای ۶۰ فریم پایدار).'
          : 'تنظیم هوشمند خودکار کیفیت گرافیکی فعال شد.'
      );
      return next;
    });
  }, [showToast]);

  const handleChangeCafeTheme = useCallback(
    (nextTheme: CafeThemeId) => {
      soundEngine.init();
      soundEngine.click();
      setCafeTheme(nextTheme);
      soundEngine.setAmbienceTheme(nextTheme);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // ignore
      }
      if (firebaseUserRef.current) {
        void saveUserPreferences(firebaseUserRef.current.uid, { cafeTheme: nextTheme }).catch(() => {});
      }
    },
    []
  );

  const handleAudioMixerChange = useCallback((patch: Partial<AudioMixerSettings>) => {
    soundEngine.init();
    const next = soundEngine.setMixer(patch);
    setAudioMixer(next);
    if (firebaseUserRef.current) {
      void saveUserPreferences(firebaseUserRef.current.uid, { mixer: next }).catch(() => {});
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    soundEngine.init();
    const enabled = soundEngine.toggle();
    const next = soundEngine.getMixer();
    setAudioMixer(next);
    if (firebaseUserRef.current) {
      void saveUserPreferences(firebaseUserRef.current.uid, { mixer: next }).catch(() => {});
    }
    void enabled;
  }, []);

  const handleClaimMission = useCallback(
    (missionId: string) => {
      const { next, xpGranted } = claimDailyMission(progressionRef.current, missionId);
      if (xpGranted <= 0) return;
      soundEngine.badgeUnlock();
      setProgression(next);
      saveProgressionLocal(next);
      showToast(`جایزه ماموریت روزانه دریافت شد: +${xpGranted} XP!`);
      if (firebaseUserRef.current) {
        void saveProgressionToFirebase(firebaseUserRef.current.uid, next, xpGranted).catch(() => {});
      }
    },
    [showToast]
  );

  const handleSaveCustomPack = useCallback(
    (input: { id?: string; title: string; words: string[] }): CustomWordPack | null => {
      const cleanWords = input.words
        .map((w) => w.trim().slice(0, 40))
        .filter((w) => w.length >= 2)
        .slice(0, 40);
      if (cleanWords.length < 3) {
        showToast('بسته کلمات باید حداقل ۳ کلمه معتبر داشته باشد.');
        return null;
      }
      const pack: CustomWordPack = {
        id: input.id || `pack_${Date.now().toString(36)}`,
        title: input.title.trim().slice(0, 32) || 'بسته کلمات من',
        words: cleanWords,
        updatedAt: Date.now(),
      };
      setCustomPacks((prev) => {
        const next = [pack, ...prev.filter((p) => p.id !== pack.id)].slice(0, 20);
        saveCustomPacksLocal(next);
        return next;
      });
      if (firebaseUserRef.current) {
        void saveCustomPackToFirebase(firebaseUserRef.current.uid, pack).catch(() => {});
      }
      showToast(`بسته «${pack.title}» با ${pack.words.length} کلمه ذخیره شد.`);
      return pack;
    },
    [showToast]
  );

  const handleDeleteCustomPack = useCallback(
    (packId: string) => {
      setCustomPacks((prev) => {
        const next = prev.filter((p) => p.id !== packId);
        saveCustomPacksLocal(next);
        return next;
      });
      if (firebaseUserRef.current) {
        void deleteCustomPackFromFirebase(firebaseUserRef.current.uid, packId).catch(() => {});
      }
      showToast('بسته کلمات سفارشی حذف شد.');
    },
    [showToast]
  );

  const handleSignInGoogle = async () => {
    setAuthBusy(true);
    try {
      const user = await signInWithGoogle();
      showToast(`خوش آمدید ${user.displayName || 'بازیکن'}!`);
    } catch {
      showToast('ورود با گوگل لغو شد یا با خطا مواجه شد.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      showToast('از حساب گوگل خارج شدید (می‌توانید به عنوان مهمان بازی کنید).');
    } catch {
      showToast('خطا در خروج از حساب.');
    }
  };

  const syncAppearanceIfSignedIn = () => {
    if (firebaseUser && playerName.trim()) {
      void updatePlayerAppearance(
        firebaseUser.uid,
        playerName.trim(),
        avatar,
        color,
        firebaseUser.photoURL || ''
      ).catch(() => {});
    }
  };

  const handleCreateRoom = (opts: {
    title: string;
    isPublic: boolean;
    mode: GameMode;
    category: WordCategoryId;
    autoRotateHost: boolean;
    tournamentRounds: 0 | 3 | 5;
    teamMode: boolean;
    customWords?: string[];
    customPackTitle?: string | null;
  }) => {
    soundEngine.init();
    soundEngine.click();
    syncAppearanceIfSignedIn();
    socket.send({
      type: 'room:create',
      name: playerName.trim(),
      avatar,
      color,
      uid: firebaseUser?.uid || null,
      photoURL: firebaseUser?.photoURL || '',
      ...opts,
    });
  };

  const handleStartSoloPractice = (category: WordCategoryId = 'general') => {
    const activeName = playerName.trim() || 'بازیکن';
    if (!playerName.trim()) setPlayerName(activeName);
    soundEngine.init();
    soundEngine.click();
    syncAppearanceIfSignedIn();
    socket.send({
      type: 'room:create_solo',
      name: activeName,
      avatar,
      color,
      category,
      uid: firebaseUser?.uid || null,
      photoURL: firebaseUser?.photoURL || '',
    });
  };

  const handleJoinRoom = (code: string) => {
    soundEngine.init();
    soundEngine.click();
    syncAppearanceIfSignedIn();
    socket.send({
      type: 'room:join',
      roomCode: code,
      name: playerName.trim(),
      avatar,
      color,
      uid: firebaseUser?.uid || null,
      photoURL: firebaseUser?.photoURL || '',
    });
  };

  const handleSpectateRoom = (code: string) => {
    soundEngine.init();
    soundEngine.click();
    socket.send({
      type: 'room:spectate',
      roomCode: code,
      name: playerName.trim() || 'تماشاگر',
      avatar,
      color,
    });
  };

  const handleTakeSeat = () => {
    soundEngine.click();
    socket.send({
      type: 'room:take_seat',
      uid: firebaseUser?.uid || null,
      photoURL: firebaseUser?.photoURL || '',
    });
  };

  const handleLeaveRoom = () => {
    voice.leaveVoice();
    socket.leaveRoom();
    setDrawerOpen(false);
    setShowHostControls(false);
    setShowInviteQr(false);
    setShowShareResult(false);
    setSelectedPlayerId(null);
    setUnreadChatCount(0);
    setSuggestedWord(null);
    setHostPrivateHint(null);
    setActiveComboBanner(null);
    setActivePowerUpBanner(null);
    if (window.location.search.includes('room=') || window.location.search.includes('autostart=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleOpenDrawer = (tab: 'chat' | 'players' | 'log') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
    if (tab === 'chat') setUnreadChatCount(0);
  };

  const handleDrawerTabChange = (tab: 'chat' | 'log' | 'players') => {
    setDrawerTab(tab);
    if (tab === 'chat') setUnreadChatCount(0);
  };

  const showTrophy = Boolean(
    socket.roomState?.phase === 'ended' && socket.roomState?.tournamentFinished
  );

  return (
    <div className="relative min-h-screen w-full text-[#F5EDE3]">
      {/* Persistent Adaptive Three.js Late-Night Café Arena */}
      <CafeArena3D
        players={socket.roomState?.players || []}
        hostId={socket.roomState?.hostId || null}
        myPlayerId={socket.isSpectator ? null : socket.playerId}
        phase={socket.roomState?.phase || 'setup'}
        clueAuthorId={socket.roomState?.currentClue?.playerId || null}
        connectedPlayerId={socket.roomState?.connectedPlayerId || null}
        countdownEndsAt={countdownEndsAt}
        countdownTotalMs={socket.roomState?.countdownTotalMs || 5000}
        clockOffsetMs={socket.clockOffsetMs}
        speakingLevelsRef={voice.speakingLevelsRef}
        recentReaction={recentReaction}
        recentCombo={recentCombo}
        recentPowerUp={recentPowerUp}
        cafeTheme={cafeTheme}
        clueShielded={Boolean(socket.roomState?.currentClue?.shielded)}
        teamMode={Boolean(socket.roomState?.settings.teamMode)}
        showTrophy={showTrophy}
        cameraPreset={cameraPreset}
        selectedPlayerId={selectedPlayerId}
        graphicsPreference={graphicsPreference}
        onActiveTierChange={setActiveGraphicsTier}
        onSelectPlayer={(pid) => {
          soundEngine.click();
          setSelectedPlayerId(pid);
        }}
        onLanternClick={() => {
          soundEngine.clue();
          setCameraPreset('auto');
        }}
        isLobbyPreview={!inRoom}
      />

      {/* Lobby Mode */}
      {!inRoom && (
        <div className="relative z-10 min-h-screen bg-gradient-to-b from-[#120E0C]/82 via-[#120E0C]/58 to-[#120E0C]/90">
          <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 sm:gap-8 border-b border-[#D98A36]/15 px-4 py-4">
            <button
              type="button"
              onClick={() => setNav('lobby')}
              className="font-display text-2xl tracking-wide text-[#F0A94F] whitespace-nowrap shrink-0"
            >
              کانتکت
            </button>

            <nav aria-label="ناوبری اصلی" className="flex items-center gap-4 sm:gap-7 text-xs sm:text-sm font-semibold overflow-x-auto">
              {(
                [
                  { id: 'lobby', label: 'لابی بازی' },
                  { id: 'leaderboard', label: 'برترین‌ها' },
                  { id: 'history', label: 'تاریخچه من' },
                  { id: 'rules', label: 'راهنما' },
                ] as { id: LobbyNav; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNav(item.id)}
                  className={`pb-0.5 transition-colors whitespace-nowrap shrink-0 ${
                    nav === item.id
                      ? 'border-b-2 border-[#D98A36] text-[#F5EDE3]'
                      : 'text-[#D6C7B5] hover:text-[#F5EDE3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="shrink-0">
              {firebaseUser ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex items-center gap-2 rounded-xl border border-[#D98A36]/30 bg-[#1E1612] px-3.5 py-2 text-xs font-semibold text-[#F5EDE3] transition-colors hover:border-[#D98A36] whitespace-nowrap shrink-0"
                >
                  {firebaseUser.photoURL && (
                    <img
                      src={firebaseUser.photoURL}
                      alt={firebaseUser.displayName || 'پروفایل'}
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  )}
                  <span className="max-w-[100px] truncate">
                    {firebaseUser.displayName || 'حساب گوگل'}
                  </span>
                  <LogOut className="h-3.5 w-3.5 text-[#A3917E]" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleSignInGoogle()}
                  className="flex items-center gap-2 rounded-xl bg-[#D98A36] px-3.5 sm:px-4 py-2 text-xs font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>{authBusy ? 'در حال ورود...' : 'ورود با گوگل'}</span>
                </button>
              )}
            </div>
          </header>

          <main>
            {nav === 'lobby' && (
              <LobbyView
                connected={socket.status === 'connected'}
                playerName={playerName}
                setPlayerName={setPlayerName}
                avatar={avatar}
                setAvatar={setAvatar}
                color={color}
                setColor={setColor}
                initialJoinCode={initialJoinCode}
                publicRooms={socket.publicRooms}
                userProfile={userProfile}
                progression={progression}
                onClaimMission={handleClaimMission}
                cafeTheme={cafeTheme}
                onChangeCafeTheme={handleChangeCafeTheme}
                customPacks={customPacks}
                onSaveCustomPack={handleSaveCustomPack}
                onDeleteCustomPack={handleDeleteCustomPack}
                graphicsPreference={graphicsPreference}
                onToggleGraphics={handleToggleGraphics}
                onOpenTutorial={() => setShowTutorial(true)}
                onOpenAudioMixer={() => setShowAudioMixer(true)}
                onCreateRoom={handleCreateRoom}
                onStartSoloPractice={handleStartSoloPractice}
                onJoinRoom={handleJoinRoom}
                onSpectateRoom={handleSpectateRoom}
              />
            )}
            {(nav === 'leaderboard' || nav === 'history') && (
              <div className="px-4 pb-16">
                <LeaderboardView
                  activeSection={nav}
                  firebaseUser={firebaseUser}
                  onSignInGoogle={() => void handleSignInGoogle()}
                />
              </div>
            )}
            {nav === 'rules' && (
              <div className="px-4 pb-16">
                <RulesView onOpenTutorial={() => setShowTutorial(true)} />
              </div>
            )}
          </main>
        </div>
      )}

      {/* Active Game Room HUD + Drawer */}
      {inRoom && socket.roomState && socket.playerId && (
        <>
          <GameRoomView
            roomState={socket.roomState}
            playerId={socket.playerId}
            isSpectator={socket.isSpectator}
            pingMs={socket.pingMs}
            connectionStatus={socket.status}
            connectionQuality={socket.connectionQuality}
            countdownSeconds={countdownSeconds}
            clueRemainingSeconds={clueRemainingSeconds}
            submitRemainingSeconds={submitRemainingSeconds}
            soundEnabled={!audioMixer.muted}
            onToggleSound={handleToggleSound}
            cafeTheme={cafeTheme}
            onChangeCafeTheme={handleChangeCafeTheme}
            graphicsPreference={graphicsPreference}
            activeGraphicsTier={activeGraphicsTier}
            onToggleGraphics={handleToggleGraphics}
            inVoice={voice.inVoice}
            muted={voice.muted}
            voiceConnecting={voice.connecting}
            mySpeakingLevel={voice.speakingLevels[socket.playerId] || 0}
            onJoinLeaveVoice={() => void voice.joinVoice()}
            onToggleMute={voice.toggleMute}
            unreadChatCount={unreadChatCount}
            onOpenDrawer={handleOpenDrawer}
            onOpenHostControls={() => setShowHostControls(true)}
            onOpenInviteQr={() => setShowInviteQr(true)}
            onOpenAudioMixer={() => setShowAudioMixer(true)}
            onOpenTutorial={() => setShowTutorial(true)}
            onOpenShareResult={() => setShowShareResult(true)}
            cameraPreset={cameraPreset}
            onChangeCameraPreset={setCameraPreset}
            selectedPlayerId={selectedPlayerId}
            onClearSelectedPlayer={() => setSelectedPlayerId(null)}
            activeComboBanner={activeComboBanner}
            activePowerUpBanner={activePowerUpBanner}
            hostPrivateHint={hostPrivateHint}
            suggestedWord={suggestedWord}
            onRequestWordSuggestion={() => socket.send({ type: 'room:suggest_word' })}
            onSetSecret={(word) => socket.send({ type: 'room:set_secret', secret: word })}
            onStartRound={() => socket.send({ type: 'room:start' })}
            onAddBot={() => socket.send({ type: 'room:add_bot' })}
            onRemoveBot={() => socket.send({ type: 'room:remove_bot' })}
            onTakeSeat={handleTakeSeat}
            onSwitchTeam={(team: TeamId) => socket.send({ type: 'room:switch_team', team })}
            onUsePowerUp={(powerType: PowerUpType) =>
              socket.send({ type: 'powerup:use', powerType })
            }
            onPostClue={(clue, word) => socket.send({ type: 'room:post_clue', clue, word })}
            onConnectClue={() => socket.send({ type: 'room:connect' })}
            onDisconnectGuess={(guess) => socket.send({ type: 'room:disconnect_guess', guess })}
            onSubmitWord={(word) => socket.send({ type: 'room:submit_word', word })}
            onNextRound={() => {
              setSuggestedWord(null);
              socket.send({ type: 'room:next_round' });
            }}
            onEndGame={() => socket.send({ type: 'room:end_game' })}
            onSendReaction={(emoji, targetPlayerId) =>
              socket.send({ type: 'reaction:send', emoji, targetPlayerId })
            }
            onLeaveRoom={handleLeaveRoom}
          />

          <ChatDrawer
            open={drawerOpen}
            initialTab={drawerTab}
            onTabChange={handleDrawerTabChange}
            onClose={() => setDrawerOpen(false)}
            chatLog={socket.chatLog}
            history={socket.roomState.history}
            players={socket.roomState.players}
            spectators={socket.roomState.spectators}
            hostId={socket.roomState.hostId}
            myPlayerId={socket.playerId}
            typingUsers={socket.typingUsers}
            speakingLevels={voice.speakingLevels}
            onSendChat={(text, replyToId) => socket.send({ type: 'chat:send', text, replyToId })}
            onTypingChange={(isTyping) => socket.send({ type: 'chat:typing', isTyping })}
          />
        </>
      )}

      {/* Host Controls Modal */}
      {showHostControls && inRoom && socket.roomState && socket.playerId && (
        <HostControlsModal
          roomState={socket.roomState}
          myPlayerId={socket.playerId}
          customPacks={customPacks}
          onUpdateSettings={(settings) =>
            socket.send({ type: 'room:update_settings', ...settings })
          }
          onSetCustomPack={(title, words) =>
            socket.send({ type: 'room:set_custom_pack', title, words })
          }
          onTransferHost={(targetPlayerId) =>
            socket.send({ type: 'room:transfer_host', targetPlayerId })
          }
          onKickPlayer={(targetPlayerId) =>
            socket.send({ type: 'room:kick_player', targetPlayerId })
          }
          onClose={() => setShowHostControls(false)}
        />
      )}

      {/* Interactive Tutorial Modal */}
      {showTutorial && (
        <InteractiveTutorialModal
          onClose={() => setShowTutorial(false)}
          onStartSoloPractice={!inRoom ? () => handleStartSoloPractice('general') : undefined}
        />
      )}

      {/* Share Match Result Card Modal */}
      {showShareResult && inRoom && socket.roomState?.lastRoundSummary && (
        <ShareResultModal
          summary={socket.roomState.lastRoundSummary}
          roomTitle={socket.roomState.settings.title}
          cafeTheme={cafeTheme}
          onClose={() => setShowShareResult(false)}
          onToast={showToast}
        />
      )}

      {/* Quick Invite QR Modal */}
      {showInviteQr && inRoom && socket.roomState && (
        <InviteQrModal
          roomCode={socket.roomState.code}
          roomTitle={socket.roomState.settings.title}
          onClose={() => setShowInviteQr(false)}
          onToast={showToast}
        />
      )}

      {/* 3-Channel Audio Mixer Popover */}
      {showAudioMixer && (
        <AudioMixerPopover
          mixer={audioMixer}
          onChange={handleAudioMixerChange}
          onClose={() => setShowAudioMixer(false)}
        />
      )}

      {/* Clean Toast Banner */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#D98A36]/40 bg-[#1B1410] px-5 py-2.5 text-sm font-semibold text-[#F5EDE3] shadow-2xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
