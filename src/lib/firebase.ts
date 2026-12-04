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
import type { RoundSummary } from '../../shared/types';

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
  isPublic: true;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PrivateUserAccount {
  uid: string;
  email: string;
  soundEnabled: boolean;
  graphicsQuality: 'high' | 'balanced';
  preferredAvatar: string;
  preferredColor: string;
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

function clampHexColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#D98A36';
}

function safeDisplayName(name: string | null | undefined): string {
  const cleaned = String(name || 'بازیکن کافه').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : 'بازیکن کافه';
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
    const freshPublic: Omit<PublicPlayerProfile, 'createdAt' | 'updatedAt'> & {
      createdAt: ReturnType<typeof serverTimestamp>;
      updatedAt: ReturnType<typeof serverTimestamp>;
    } = {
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
      isPublic: true,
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
    const freshPrivate = {
      uid,
      email: safeEmail,
      soundEnabled: true,
      graphicsQuality: 'high' as const,
      preferredAvatar: safeAvatar,
      preferredColor: safeColor,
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

export async function recordCompletedMatch(
  user: User,
  currentProfile: PublicPlayerProfile,
  summary: RoundSummary,
  playerIdInRoom: string,
  playersCount: number,
  displayName: string,
  avatar: string,
  color: string
): Promise<PublicPlayerProfile> {
  const stat = summary.playerStats[playerIdInRoom];
  if (!stat) return currentProfile;

  const uid = user.uid;
  const matchId = summary.roundId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `m_${Date.now()}`;
  const scoreEarned = Math.min(500, Math.max(0, Math.round(stat.scoreEarned)));
  const contactsDelta = Math.min(30, Math.max(0, Math.round(stat.contactsCount)));
  const disconnectsDelta = Math.min(30, Math.max(0, Math.round(stat.disconnectsCount)));
  const wonDelta = stat.won ? 1 : 0;

  const nextProfile: PublicPlayerProfile = {
    ...currentProfile,
    displayName: safeDisplayName(displayName),
    avatar: String(avatar || currentProfile.avatar).slice(0, 16),
    color: clampHexColor(color),
    photoURL: String(user.photoURL || currentProfile.photoURL || '').slice(0, 512),
    score: Math.min(1000000, currentProfile.score + scoreEarned),
    gamesPlayed: Math.min(100000, currentProfile.gamesPlayed + 1),
    wins: Math.min(100000, currentProfile.wins + wonDelta),
    contactsSuccess: Math.min(100000, currentProfile.contactsSuccess + contactsDelta),
    disconnectsSuccess: Math.min(100000, currentProfile.disconnectsSuccess + disconnectsDelta),
    bestStreak: stat.won ? Math.min(1000, currentProfile.bestStreak + 1) : currentProfile.bestStreak,
  };

  // 1. Update public leaderboard profile
  const pubPath = `players_public/${uid}`;
  try {
    await updateDoc(doc(db, 'players_public', uid), {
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

  return nextProfile;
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
