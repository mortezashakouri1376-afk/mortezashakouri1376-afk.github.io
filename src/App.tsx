import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, LogOut } from 'lucide-react';
import {
  AVATARS,
  PLAYER_COLORS,
  type ActiveGraphicsTier,
  type ChatMessage,
  type ComboEvent,
  type GameMode,
  type GraphicsPreference,
  type ReactionBurst,
  type RoundSummary,
  type WordCategoryId,
} from '../shared/types';
import {
  auth,
  ensureUserDocuments,
  recordCompletedMatch,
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

type LobbyNav = 'lobby' | 'leaderboard' | 'history' | 'rules';

function getInitialJoinCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return code.length === 4 ? code : '';
  } catch {
    return '';
  }
}

function loadGraphicsPref(): GraphicsPreference {
  try {
    return localStorage.getItem('contact_graphics_pref') === 'turbo' ? 'turbo' : 'auto';
  } catch {
    return 'auto';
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(soundEngine.isEnabled);
  const [graphicsPreference, setGraphicsPreference] = useState<GraphicsPreference>(loadGraphicsPref);
  const [activeGraphicsTier, setActiveGraphicsTier] = useState<ActiveGraphicsTier>(
    graphicsPreference === 'turbo' ? 'turbo' : 'balanced'
  );

  // Room & UI state
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [recentReaction, setRecentReaction] = useState<ReactionBurst | null>(null);
  const [recentCombo, setRecentCombo] = useState<ComboEvent | null>(null);
  const [activeComboBanner, setActiveComboBanner] = useState<ComboEvent | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const [suggestedWord, setSuggestedWord] = useState<string>('');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('auto');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'log' | 'players'>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Integer-only timers (prevents needless React re-renders every frame!)
  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const [clueRemainingSeconds, setClueRemainingSeconds] = useState<number | null>(null);
  const [submitRemainingSeconds, setSubmitRemainingSeconds] = useState<number | null>(null);

  const initialJoinCode = useMemo(() => getInitialJoinCode(), []);
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const savedRoundsRef = useRef<Set<string>>(new Set());
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const userProfileRef = useRef<PublicPlayerProfile | null>(null);
  userProfileRef.current = userProfile;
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
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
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
      } catch {
        // Handled cleanly; user remains authenticated
      }
    });
    return unsub;
  }, []);

  const voiceSignalHandlerRef = useRef<(from: string, signal: unknown) => void>(() => {});
  const roomPlayersCountRef = useRef<number>(1);
  const playerIdRef = useRef<string | null>(null);
  const isSpectatorRef = useRef<boolean>(false);

  const handleRoundSummary = useCallback(
    async (summary: RoundSummary) => {
      soundEngine.victory();
      const user = firebaseUserRef.current;
      const profile = userProfileRef.current;
      const myPid = playerIdRef.current;

      if (!user || !profile || !myPid || isSpectatorRef.current || savedRoundsRef.current.has(summary.roundId)) {
        return;
      }
      savedRoundsRef.current.add(summary.roundId);

      try {
        const updated = await recordCompletedMatch(
          user,
          profile,
          summary,
          myPid,
          roomPlayersCountRef.current,
          appearanceRef.current.playerName || profile.displayName,
          appearanceRef.current.avatar,
          appearanceRef.current.color
        );
        setUserProfile(updated);
        showToast('امتیاز و نتیجه راند در پروفایل Firebase شما ذخیره شد.');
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

  const handleIncomingChat = useCallback((msg: ChatMessage) => {
    if (!drawerOpenRef.current && msg.playerId !== playerIdRef.current) {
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
    onVoiceSignal: (from, signal) => {
      voiceSignalHandlerRef.current(from, signal);
    },
    onWordSuggestion: (word) => {
      setSuggestedWord(word);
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
    showToast
  );
  voiceSignalHandlerRef.current = voice.handleVoiceSignal;

  // Phase change audio feedback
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
      return;
    }

    if (rs.phase !== prevPhaseRef.current) {
      if (rs.phase === 'countdown') soundEngine.contact();
      else if (rs.phase === 'submit') soundEngine.click();
      prevPhaseRef.current = rs.phase;
    }

    if (rs.revealedPrefix.length > prevRevealedRef.current && prevRevealedRef.current > 0) {
      soundEngine.success();
    }
    prevRevealedRef.current = rs.revealedPrefix.length;

    const clueSig = rs.currentClue ? `${rs.currentClue.playerId}:${rs.currentClue.createdAt}` : null;
    if (clueSig && clueSig !== prevClueRef.current) {
      soundEngine.clue();
    }
    prevClueRef.current = clueSig;
  }, [socket.roomState]);

  // Zero-idle-churn synchronized timers (runs ONLY when an active deadline exists!)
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

  const handleToggleGraphics = useCallback(() => {
    soundEngine.click();
    setGraphicsPreference((prev) => {
      const next: GraphicsPreference = prev === 'auto' ? 'turbo' : 'auto';
      try {
        localStorage.setItem('contact_graphics_pref', next);
      } catch {
        // ignore
      }
      showToast(
        next === 'turbo'
          ? 'حالت سریع فعال شد (سایه و ذرات سبک برای ۶۰ فریم پایدار).'
          : 'تنظیم هوشمند خودکار کیفیت گرافیکی فعال شد.'
      );
      return next;
    });
  }, [showToast]);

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

  const handleStartSoloPractice = (category: WordCategoryId) => {
    soundEngine.init();
    soundEngine.click();
    syncAppearanceIfSignedIn();
    socket.send({
      type: 'room:create_solo',
      name: playerName.trim(),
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
    setSelectedPlayerId(null);
    setUnreadChatCount(0);
    setSuggestedWord('');
    setActiveComboBanner(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!socket.roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${socket.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`لینک دعوت اتاق ${socket.roomCode} کپی شد!`);
    } catch {
      showToast(`کد اتاق: ${socket.roomCode}`);
    }
  };

  const handleToggleSound = () => {
    const next = soundEngine.toggle();
    setSoundEnabled(next);
  };

  const handleOpenDrawer = (tab: 'chat' | 'players' | 'log') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
    if (tab === 'chat') setUnreadChatCount(0);
  };

  const inRoom = Boolean(socket.roomState && socket.playerId);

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
        <div className="relative z-10 min-h-screen bg-gradient-to-b from-[#120E0C]/80 via-[#120E0C]/55 to-[#120E0C]/88">
          <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 border-b border-[#D98A36]/15 px-4 py-4">
            <button
              type="button"
              onClick={() => setNav('lobby')}
              className="font-display text-2xl tracking-wide text-[#F0A94F] whitespace-nowrap shrink-0"
            >
              کانتکت
            </button>

            <nav className="flex items-center gap-5 sm:gap-7 text-sm font-semibold">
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
                  className="flex items-center gap-2 rounded-xl bg-[#D98A36] px-4 py-2 text-xs font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F] disabled:opacity-50 whitespace-nowrap shrink-0"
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
                graphicsPreference={graphicsPreference}
                onToggleGraphics={handleToggleGraphics}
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
                <RulesView />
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
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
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
            cameraPreset={cameraPreset}
            onChangeCameraPreset={setCameraPreset}
            selectedPlayerId={selectedPlayerId}
            onClearSelectedPlayer={() => setSelectedPlayerId(null)}
            activeComboBanner={activeComboBanner}
            suggestedWord={suggestedWord}
            onRequestWordSuggestion={() => socket.send({ type: 'room:suggest_word' })}
            onSetSecret={(word) => socket.send({ type: 'room:set_secret', secret: word })}
            onStartRound={() => socket.send({ type: 'room:start' })}
            onAddBot={() => socket.send({ type: 'room:add_bot' })}
            onRemoveBot={() => socket.send({ type: 'room:remove_bot' })}
            onTakeSeat={handleTakeSeat}
            onPostClue={(clue, word) => socket.send({ type: 'room:post_clue', clue, word })}
            onConnectClue={() => socket.send({ type: 'room:connect' })}
            onDisconnectGuess={(guess) => socket.send({ type: 'room:disconnect_guess', guess })}
            onSubmitWord={(word) => socket.send({ type: 'room:submit_word', word })}
            onNextRound={() => {
              setSuggestedWord('');
              socket.send({ type: 'room:next_round' });
            }}
            onEndGame={() => socket.send({ type: 'room:end_game' })}
            onSendReaction={(emoji, targetPlayerId) =>
              socket.send({ type: 'reaction:send', emoji, targetPlayerId })
            }
            onCopyInviteLink={() => void handleCopyInviteLink()}
            onLeaveRoom={handleLeaveRoom}
          />

          <ChatDrawer
            open={drawerOpen}
            initialTab={drawerTab}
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
