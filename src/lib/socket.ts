import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ComboEvent,
  PublicRoomSummary,
  ReactionBurst,
  RoomState,
  RoundSummary,
} from '../../shared/types';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type ConnectionQuality = 'excellent' | 'good' | 'poor' | 'offline';

interface SavedRoomSession {
  roomCode: string;
  reconnectToken: string;
  playerId: string;
}

const SESSION_KEY = 'contact_cafe_session_v2';

function loadSavedSession(): SavedRoomSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SavedRoomSession) : null;
  } catch {
    return null;
  }
}

function saveRoomSession(session: SavedRoomSession | null): void {
  try {
    if (!session) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export interface UseGameSocketCallbacks {
  onError: (message: string) => void;
  onReaction: (burst: ReactionBurst) => void;
  onComboEvent: (event: ComboEvent) => void;
  onVoiceSignal: (from: string, signal: unknown) => void;
  onWordSuggestion: (word: string) => void;
  onRoundSummary: (summary: RoundSummary) => void;
  onChatMessage?: (msg: ChatMessage) => void;
}

export function useGameSocket(callbacks: UseGameSocketCallbacks) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [isSpectator, setIsSpectator] = useState<boolean>(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const pendingQueueRef = useRef<Record<string, unknown>[]>([]);
  const callbacksRef = useRef(callbacks);
  const typingTimersRef = useRef<Map<string, number>>(new Map());
  const sessionRef = useRef<SavedRoomSession | null>(loadSavedSession());
  const hasRttClockRef = useRef(false);

  callbacksRef.current = callbacks;

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    if (payload.type !== 'ping' && payload.type !== 'chat:typing') {
      if (pendingQueueRef.current.length < 20) {
        pendingQueueRef.current.push(payload);
      }
    }
    return false;
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;

    setStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptRef.current = 0;
      setStatus('connected');

      ws.send(JSON.stringify({ type: 'ping', clientTime: Date.now() }));
      ws.send(JSON.stringify({ type: 'lobby:subscribe' }));

      const saved = sessionRef.current;
      if (saved?.roomCode && saved?.reconnectToken) {
        ws.send(
          JSON.stringify({
            type: 'room:rejoin',
            roomCode: saved.roomCode,
            reconnectToken: saved.reconnectToken,
          })
        );
      }

      while (pendingQueueRef.current.length > 0) {
        const queued = pendingQueueRef.current.shift();
        if (queued) ws.send(JSON.stringify(queued));
      }

      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', clientTime: Date.now() }));
        }
      }, 6000);
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      switch (msg.type) {
        case 'pong': {
          const clientTime = Number(msg.clientTime || Date.now());
          const now = Date.now();
          const rtt = Math.max(1, now - clientTime);
          setPingMs(rtt);
          if (typeof msg.serverNow === 'number') {
            const sample = msg.serverNow + rtt / 2 - now;
            setClockOffsetMs((prev) => (hasRttClockRef.current ? prev * 0.7 + sample * 0.3 : sample));
            hasRttClockRef.current = true;
          }
          break;
        }
        case 'lobby:rooms': {
          setPublicRooms(Array.isArray(msg.rooms) ? (msg.rooms as PublicRoomSummary[]) : []);
          break;
        }
        case 'room:joined': {
          const pid = String(msg.playerId);
          const code = String(msg.roomCode);
          const token = String(msg.reconnectToken || '');
          const spectator = Boolean(msg.isSpectator);
          setIsSpectator(spectator);
          if (!spectator && token) {
            const saved: SavedRoomSession = { playerId: pid, roomCode: code, reconnectToken: token };
            sessionRef.current = saved;
            saveRoomSession(saved);
          } else {
            sessionRef.current = null;
            saveRoomSession(null);
          }
          setPlayerId(pid);
          setRoomCode(code);
          if (Array.isArray(msg.chatLog)) {
            setChatLog(msg.chatLog as ChatMessage[]);
          }
          break;
        }
        case 'room:rejoin_failed': {
          sessionRef.current = null;
          saveRoomSession(null);
          setRoomCode(null);
          setRoomState(null);
          setIsSpectator(false);
          setChatLog([]);
          break;
        }
        case 'room:left': {
          sessionRef.current = null;
          saveRoomSession(null);
          setRoomCode(null);
          setRoomState(null);
          setIsSpectator(false);
          setChatLog([]);
          setTypingUsers({});
          ws.send(JSON.stringify({ type: 'lobby:subscribe' }));
          break;
        }
        case 'room:state': {
          const nextState = msg.state as RoomState;
          // Only seed clock offset from room:state if RTT-compensated pong hasn't arrived yet
          if (!hasRttClockRef.current && typeof nextState.serverNow === 'number') {
            setClockOffsetMs(nextState.serverNow - Date.now());
          }
          setRoomState(nextState);
          break;
        }
        case 'chat:new': {
          const message = msg.message as ChatMessage;
          setChatLog((prev) => {
            if (prev.some((m) => m.id === message.id)) return prev;
            const next = [...prev, message];
            return next.length > 180 ? next.slice(-180) : next;
          });
          callbacksRef.current.onChatMessage?.(message);
          break;
        }
        case 'chat:typing': {
          const pid = String(msg.playerId);
          const name = String(msg.name || '');
          const isTyping = Boolean(msg.isTyping);
          const existingTimer = typingTimersRef.current.get(pid);
          if (existingTimer) window.clearTimeout(existingTimer);

          if (!isTyping) {
            typingTimersRef.current.delete(pid);
            setTypingUsers((prev) => {
              if (!(pid in prev)) return prev;
              const copy = { ...prev };
              delete copy[pid];
              return copy;
            });
          } else {
            setTypingUsers((prev) => ({ ...prev, [pid]: name }));
            const timer = window.setTimeout(() => {
              typingTimersRef.current.delete(pid);
              setTypingUsers((prev) => {
                const copy = { ...prev };
                delete copy[pid];
                return copy;
              });
            }, 3000);
            typingTimersRef.current.set(pid, timer);
          }
          break;
        }
        case 'reaction:burst': {
          callbacksRef.current.onReaction(msg.reaction as ReactionBurst);
          break;
        }
        case 'combo:event': {
          callbacksRef.current.onComboEvent(msg.event as ComboEvent);
          break;
        }
        case 'voice:signal': {
          callbacksRef.current.onVoiceSignal(String(msg.from), msg.signal);
          break;
        }
        case 'room:word_suggestion': {
          callbacksRef.current.onWordSuggestion(String(msg.word || ''));
          break;
        }
        case 'round:summary': {
          callbacksRef.current.onRoundSummary(msg.summary as RoundSummary);
          break;
        }
        case 'error': {
          callbacksRef.current.onError(String(msg.message || 'خطایی رخ داد.'));
          break;
        }
        default:
          break;
      }
    };

    ws.onclose = () => {
      if (pingIntervalRef.current) {
        window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      setStatus('reconnecting');
      setPingMs(null);
      reconnectAttemptRef.current += 1;
      const delay = Math.min(4500, 300 * Math.pow(1.6, reconnectAttemptRef.current - 1));
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = () => {
      // Handled gracefully by onclose
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      for (const t of typingTimersRef.current.values()) window.clearTimeout(t);
      wsRef.current?.close();
    };
  }, [connect]);

  const leaveRoom = useCallback(() => {
    sessionRef.current = null;
    saveRoomSession(null);
    send({ type: 'room:leave' });
    setRoomCode(null);
    setRoomState(null);
    setIsSpectator(false);
    setChatLog([]);
    setTypingUsers({});
  }, [send]);

  const connectionQuality: ConnectionQuality =
    status !== 'connected'
      ? 'offline'
      : pingMs === null || pingMs < 90
        ? 'excellent'
        : pingMs < 210
          ? 'good'
          : 'poor';

  return {
    status,
    pingMs,
    connectionQuality,
    clockOffsetMs,
    playerId,
    isSpectator,
    roomCode,
    roomState,
    publicRooms,
    chatLog,
    typingUsers,
    send,
    leaveRoom,
  };
}
