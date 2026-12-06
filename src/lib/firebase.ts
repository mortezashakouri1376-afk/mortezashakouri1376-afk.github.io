import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ActiveGraphicsTier,
  AudioMixerSettings,
  CafeThemeId,
  CustomWordPack,
  PlayerProgressionState,
  RoundSummary,
} from '../../shared/types';
import {
  calculateLevelFromXp,
  createDefaultProgression,
  normalizeProgressionForToday,
} from '../../shared/progression';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory startup connectivity check
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration — client is offline.');
    }
  }
}
void testConnection();

export interface PublicPlayerProfile {
  uid: string;
  displayName: string;
  avatar: string;
  color: string;
  photoURL: string;
  score: number;
  gamesPlayed: number;
  wins: number;
  contactsSuccess: number;
  disconnectsSuccess: number;
  bestStreak: number;
  xp?: number;
  level?: number;
  badgeCount?: number;
  isPublic: true;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PrivateUserAccount {
  uid: string;
  email: string;
  soundEnabled: boolean;
  graphicsQuality: ActiveGraphicsTier;
  cafeTheme?: CafeThemeId;
  preferredAvatar: string;
  preferredColor: string;
  xp?: number;
  currentWinStreak?: number;
  badges?: string[];
  dailyDate?: string;
  dailyRounds?: number;
  dailyContacts?: number;
  dailyPowerups?: number;
  dailyWins?: number;
  claimedMissionIds?: string[];
  sfxVolume?: number;
  ambienceVolume?: number;
  voiceVolume?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MatchHistoryRecord {
  matchId: string;
  userId: string;
  roomCode: string;
  mode: 'classic' | 'blitz' | 'category';
  category: string;
  secretWord: string;
  role: 'host' | 'player';
  won: boolean;
  scoreEarned: number;
  contactsCount: number;
  disconnectsCount: number;
  playersCount: number;
  createdAt?: Timestamp;
}

interface CustomPackDoc {
  packId: string;
  userId: string;
  title: string;
  words: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

function clampHexColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#D98A36';
}

function safeDisplayName(name: string | null | undefined): string {
  const cleaned = String(name || 'بازیکن کافه').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : 'بازیکن کافه';
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.7;
  return Math.min(1, Math.max(0, Number(val.toFixed(2))));
}

function safeCafeTheme(val: unknown): CafeThemeId {
  return val === 'rainy' || val === 'neon' || val === 'sunset' ? val : 'cozy';
}

function safeGraphicsQuality(val: unknown): ActiveGraphicsTier {
  return val === 'balanced' || val === 'turbo' ? val : 'high';
}

export function extractProgressionFromAccount(
  account: PrivateUserAccount,
  fallback?: PlayerProgressionState
): PlayerProgressionState {
  const base = fallback || createDefaultProgression();
  const xp = Math.max(base.xp, typeof account.xp === 'number' ? account.xp : 0);
  const raw: PlayerProgressionState = {
    xp,
    level: calculateLevelFromXp(xp).level,
    currentWinStreak:
      typeof account.currentWinStreak === 'number' ? account.currentWinStreak : base.currentWinStreak,
    badges: Array.from(new Set([...(account.badges || []), ...base.badges])).slice(0, 16),
    dailyDate: account.dailyDate || base.dailyDate,
    dailyCounts: {
      rounds: typeof account.dailyRounds === 'number' ? account.dailyRounds : base.dailyCounts.rounds,
      contacts:
        typeof account.dailyContacts === 'number' ? account.dailyContacts : base.dailyCounts.contacts,
      powerups:
        typeof account.dailyPowerups === 'number' ? account.dailyPowerups : base.dailyCounts.powerups,
      wins: typeof account.dailyWins === 'number' ? account.dailyWins : base.dailyCounts.wins,
    },
    claimedMissionIds: Array.isArray(account.claimedMissionIds)
      ? account.claimedMissionIds.slice(0, 6)
      : base.claimedMissionIds,
  };
  return normalizeProgressionForToday(raw);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserDocuments(
  user: User,
  defaultAvatar: string,
  defaultColor: string
): Promise<{ publicProfile: PublicPlayerProfile; privateAccount: PrivateUserAccount }> {
  const uid = user.uid;
  const publicPath = `players_public/${uid}`;
  const privatePath = `users_private/${uid}`;
  const safeAvatar = String(defaultAvatar || '☕').slice(0, 16);
  const safeColor = clampHexColor(defaultColor);
  const safeName = safeDisplayName(user.displayName);
  const safePhoto = String(user.photoURL || '').slice(0, 512);
  const safeEmail = String(user.email || '').slice(0, 254);

  let publicProfile: PublicPlayerProfile;
  const pubRef = doc(db, 'players_public', uid);
  let pubSnap;
  try {
    pubSnap = await getDoc(pubRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  if (pubSnap.exists()) {
    publicProfile = pubSnap.data() as PublicPlayerProfile;
  } else {
    const freshPublic = {
      uid,
      displayName: safeName,
      avatar: safeAvatar,
      color: safeColor,
      photoURL: safePhoto,
      score: 0,
      gamesPlayed: 0,
      wins: 0,
      contactsSuccess: 0,
      disconnectsSuccess: 0,
      bestStreak: 0,
      xp: 0,
      level: 1,
      badgeCount: 0,
      isPublic: true as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(pubRef, freshPublic);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, publicPath);
    }
    publicProfile = {
      ...freshPublic,
      createdAt: undefined,
      updatedAt: undefined,
    };
  }

  let privateAccount: PrivateUserAccount;
  const privRef = doc(db, 'users_private', uid);
  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  if (privSnap.exists()) {
    privateAccount = privSnap.data() as PrivateUserAccount;
  } else {
    const defaultProg = createDefaultProgression();
    const freshPrivate = {
      uid,
      email: safeEmail,
      soundEnabled: true,
      graphicsQuality: 'high' as ActiveGraphicsTier,
      cafeTheme: 'cozy' as CafeThemeId,
      preferredAvatar: safeAvatar,
      preferredColor: safeColor,
      xp: 0,
      currentWinStreak: 0,
      badges: [] as string[],
      dailyDate: defaultProg.dailyDate,
      dailyRounds: 0,
      dailyContacts: 0,
      dailyPowerups: 0,
      dailyWins: 0,
      claimedMissionIds: [] as string[],
      sfxVolume: 0.85,
      ambienceVolume: 0.25,
      voiceVolume: 0.9,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(privRef, freshPrivate);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, privatePath);
    }
    privateAccount = {
      ...freshPrivate,
      createdAt: undefined,
      updatedAt: undefined,
    };
  }

  return { publicProfile, privateAccount };
}

export async function updatePlayerAppearance(
  uid: string,
  displayName: string,
  avatar: string,
  color: string,
  photoURL: string
): Promise<void> {
  const pubPath = `players_public/${uid}`;
  const privPath = `users_private/${uid}`;
  const safeName = safeDisplayName(displayName);
  const safeAvatar = String(avatar || '☕').slice(0, 16);
  const safeColor = clampHexColor(color);
  const safePhoto = String(photoURL || '').slice(0, 512);

  try {
    await updateDoc(doc(db, 'players_public', uid), {
      displayName: safeName,
      avatar: safeAvatar,
      color: safeColor,
      photoURL: safePhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, pubPath);
  }

  try {
    await updateDoc(doc(db, 'users_private', uid), {
      preferredAvatar: safeAvatar,
      preferredColor: safeColor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privPath);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: {
    cafeTheme?: CafeThemeId;
    graphicsQuality?: ActiveGraphicsTier;
    mixer?: AudioMixerSettings;
  }
): Promise<void> {
  const privPath = `users_private/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (prefs.cafeTheme) payload.cafeTheme = safeCafeTheme(prefs.cafeTheme);
  if (prefs.graphicsQuality) payload.graphicsQuality = safeGraphicsQuality(prefs.graphicsQuality);
  if (prefs.mixer) {
    payload.soundEnabled = !prefs.mixer.muted;
    payload.sfxVolume = clamp01(prefs.mixer.sfx);
    payload.ambienceVolume = clamp01(prefs.mixer.ambience);
    payload.voiceVolume = clamp01(prefs.mixer.voice);
  }
  try {
    await updateDoc(doc(db, 'users_private', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privPath);
  }
}

export async function saveProgressionToFirebase(
  uid: string,
  progression: PlayerProgressionState,
  publicXpDelta = 0
): Promise<void> {
  const privPath = `users_private/${uid}`;
  const norm = normalizeProgressionForToday(progression);
  try {
    await updateDoc(doc(db, 'users_private', uid), {
      xp: Math.min(500000, Math.max(0, Math.round(norm.xp))),
      currentWinStreak: Math.min(1000, Math.max(0, Math.round(norm.currentWinStreak))),
      badges: norm.badges.slice(0, 16),
      dailyDate: norm.dailyDate.slice(0, 16),
      dailyRounds: Math.min(500, Math.max(0, Math.round(norm.dailyCounts.rounds))),
      dailyContacts: Math.min(500, Math.max(0, Math.round(norm.dailyCounts.contacts))),
      dailyPowerups: Math.min(500, Math.max(0, Math.round(norm.dailyCounts.powerups))),
      dailyWins: Math.min(500, Math.max(0, Math.round(norm.dailyCounts.wins))),
      claimedMissionIds: norm.claimedMissionIds.slice(0, 6),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privPath);
  }

  if (publicXpDelta > 0) {
    const pubPath = `players_public/${uid}`;
    const pubRef = doc(db, 'players_public', uid);
    try {
      const snap = await getDoc(pubRef);
      if (snap.exists()) {
        const fresh = snap.data() as PublicPlayerProfile;
        const baseXp = typeof fresh.xp === 'number' ? fresh.xp : 0;
        const clampedDelta = Math.min(250, Math.max(0, Math.round(publicXpDelta)));
        const nextXp = Math.min(500000, baseXp + clampedDelta);
        await updateDoc(pubRef, {
          xp: nextXp,
          level: calculateLevelFromXp(nextXp).level,
          badgeCount: Math.min(16, norm.badges.length),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, pubPath);
    }
  }
}

export async function recordCompletedMatch(
  user: User,
  currentProfile: PublicPlayerProfile,
  summary: RoundSummary,
  playerIdInRoom: string,
  playersCount: number,
  displayName: string,
  avatar: string,
  color: string,
  progression?: PlayerProgressionState,
  xpEarned = 0
): Promise<PublicPlayerProfile> {
  const stat = summary.playerStats[playerIdInRoom];
  if (!stat) return currentProfile;

  const uid = user.uid;
  const pubPath = `players_public/${uid}`;
  const pubRef = doc(db, 'players_public', uid);

  // Bug #9 fix: Always fetch fresh server/cached profile right before writing so gamesPlayed == existing + 1 never drifts!
  let freshProfile = currentProfile;
  try {
    const freshSnap = await getDoc(pubRef);
    if (freshSnap.exists()) {
      freshProfile = freshSnap.data() as PublicPlayerProfile;
    }
  } catch {
    // Fall back to in-memory copy if offline
  }

  const matchId = summary.roundId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `m_${Date.now()}`;
  const scoreEarned = Math.min(500, Math.max(0, Math.round(stat.scoreEarned)));
  const contactsDelta = Math.min(30, Math.max(0, Math.round(stat.contactsCount)));
  const disconnectsDelta = Math.min(30, Math.max(0, Math.round(stat.disconnectsCount)));
  const wonDelta = stat.won ? 1 : 0;

  const freshXp = typeof freshProfile.xp === 'number' ? freshProfile.xp : 0;
  const clampedXpDelta = Math.min(600, Math.max(0, Math.round(xpEarned)));
  const nextXp = Math.min(500000, freshXp + clampedXpDelta);
  const nextLevel = calculateLevelFromXp(nextXp).level;
  const nextBadgeCount = Math.min(16, progression ? progression.badges.length : freshProfile.badgeCount || 0);

  // Bug #9 fix: Track real consecutive win streak instead of incrementing bestStreak on every isolated win
  const desiredStreak = progression ? progression.currentWinStreak : stat.won ? freshProfile.bestStreak + 1 : 0;
  const nextBestStreak =
    desiredStreak > freshProfile.bestStreak
      ? Math.min(1000, freshProfile.bestStreak + 1)
      : freshProfile.bestStreak;

  const nextProfile: PublicPlayerProfile = {
    ...freshProfile,
    displayName: safeDisplayName(displayName),
    avatar: String(avatar || freshProfile.avatar).slice(0, 16),
    color: clampHexColor(color),
    photoURL: String(user.photoURL || freshProfile.photoURL || '').slice(0, 512),
    score: Math.min(1000000, freshProfile.score + scoreEarned),
    gamesPlayed: Math.min(100000, freshProfile.gamesPlayed + 1),
    wins: Math.min(100000, freshProfile.wins + wonDelta),
    contactsSuccess: Math.min(100000, freshProfile.contactsSuccess + contactsDelta),
    disconnectsSuccess: Math.min(100000, freshProfile.disconnectsSuccess + disconnectsDelta),
    bestStreak: nextBestStreak,
    xp: nextXp,
    level: nextLevel,
    badgeCount: nextBadgeCount,
  };

  // 1. Update public leaderboard profile
  try {
    await updateDoc(pubRef, {
      displayName: nextProfile.displayName,
      avatar: nextProfile.avatar,
      color: nextProfile.color,
      photoURL: nextProfile.photoURL,
      score: nextProfile.score,
      gamesPlayed: nextProfile.gamesPlayed,
      wins: nextProfile.wins,
      contactsSuccess: nextProfile.contactsSuccess,
      disconnectsSuccess: nextProfile.disconnectsSuccess,
      bestStreak: nextProfile.bestStreak,
      xp: nextXp,
      level: nextLevel,
      badgeCount: nextBadgeCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, pubPath);
  }

  // 2. Write immutable match history record
  const matchPath = `users_private/${uid}/matches/${matchId}`;
  try {
    await setDoc(doc(db, 'users_private', uid, 'matches', matchId), {
      matchId,
      userId: uid,
      roomCode: summary.roomCode.replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'CAFE',
      mode: summary.mode,
      category: String(summary.category || 'general').slice(0, 40),
      secretWord: String(summary.secretWord || '---').slice(0, 60),
      role: stat.role,
      won: stat.won,
      scoreEarned,
      contactsCount: contactsDelta,
      disconnectsCount: disconnectsDelta,
      playersCount: Math.min(16, Math.max(1, playersCount)),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, matchPath);
  }

  // 3. Persist private progression & daily mission counts
  if (progression) {
    try {
      await saveProgressionToFirebase(uid, progression, 0);
    } catch {
      // Non-fatal; local progression already saved
    }
  }

  return nextProfile;
}

export async function fetchCustomPacks(uid: string): Promise<CustomWordPack[]> {
  const path = `users_private/${uid}/custom_packs`;
  try {
    const q = query(
      collection(db, 'users_private', uid, 'custom_packs'),
      where('userId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as CustomPackDoc;
        return {
          id: data.packId,
          title: data.title,
          words: Array.isArray(data.words) ? data.words : [],
          updatedAt: data.updatedAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomPackToFirebase(
  uid: string,
  pack: CustomWordPack
): Promise<void> {
  const safePackId = pack.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `pack_${Date.now()}`;
  const path = `users_private/${uid}/custom_packs/${safePackId}`;
  const ref = doc(db, 'users_private', uid, 'custom_packs', safePackId);
  const cleanTitle = String(pack.title || 'بسته سفارشی').trim().slice(0, 32) || 'بسته سفارشی';
  const cleanWords = pack.words
    .map((w) => String(w || '').trim().slice(0, 40))
    .filter((w) => w.length >= 2)
    .slice(0, 40);
  if (cleanWords.length < 3) return;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: cleanTitle,
        words: cleanWords,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        packId: safePackId,
        userId: uid,
        title: cleanTitle,
        words: cleanWords,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomPackFromFirebase(uid: string, packId: string): Promise<void> {
  const safePackId = packId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safePackId) return;
  const path = `users_private/${uid}/custom_packs/${safePackId}`;
  try {
    await deleteDoc(doc(db, 'users_private', uid, 'custom_packs', safePackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchLeaderboard(maxCount = 25): Promise<PublicPlayerProfile[]> {
  const path = 'players_public';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(Math.min(50, maxCount))
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as PublicPlayerProfile);
    return items.sort((a, b) => b.score - a.score || b.wins - a.wins);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserMatches(uid: string): Promise<MatchHistoryRecord[]> {
  const path = `users_private/${uid}/matches`;
  try {
    const q = query(
      collection(db, 'users_private', uid, 'matches'),
      where('userId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as MatchHistoryRecord);
    return items.sort((a, b) => {
      const aSec = a.createdAt?.seconds ?? 0;
      const bSec = b.createdAt?.seconds ?? 0;
      return bSec - aSec;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
