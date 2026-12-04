import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerState } from '../../shared/types';
import { soundEngine } from './sound';

interface VoicePeer {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  analyser: AnalyserNode | null;
  data: Uint8Array<ArrayBuffer> | null;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
}

export function useVoiceChat(
  playerId: string | null,
  players: PlayerState[],
  send: (payload: Record<string, unknown>) => boolean,
  onToast: (msg: string) => void
) {
  const [inVoice, setInVoice] = useState(false);
  const [muted, setMuted] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [speakingLevels, setSpeakingLevels] = useState<Record<string, number>>({});

  // Zero-render Ref read directly at 60fps by Three.js CafeArena3D
  const speakingLevelsRef = useRef<Record<string, number>>({});
  const lastUiSigRef = useRef<string>('');

  const peersRef = useRef<Map<string, VoicePeer>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const localDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const inVoiceRef = useRef(false);
  const mutedRef = useRef(false);
  const playerIdRef = useRef(playerId);

  inVoiceRef.current = inVoice;
  mutedRef.current = muted;
  playerIdRef.current = playerId;

  const createAnalyser = useCallback((stream: MediaStream): AnalyserNode | null => {
    try {
      const ctx = soundEngine.init();
      if (!ctx) return null;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      return analyser;
    } catch {
      return null;
    }
  }, []);

  const closePeer = useCallback((id: string) => {
    const peer = peersRef.current.get(id);
    if (!peer) return;
    try {
      peer.pc.close();
    } catch {
      // ignore
    }
    if (peer.audioEl) {
      peer.audioEl.srcObject = null;
      peer.audioEl.remove();
    }
    peersRef.current.delete(id);
  }, []);

  const ensurePeer = useCallback(
    (remoteId: string): VoicePeer | null => {
      const myId = playerIdRef.current;
      if (!myId || remoteId === myId || typeof RTCPeerConnection === 'undefined') return null;
      const existing = peersRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      const peer: VoicePeer = {
        pc,
        audioEl: null,
        analyser: null,
        data: null,
        polite: myId < remoteId,
        makingOffer: false,
        ignoreOffer: false,
      };
      peersRef.current.set(remoteId, peer);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          send({ type: 'voice:signal', to: remoteId, signal: { candidate: e.candidate } });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0] || new MediaStream([e.track]);
        if (!peer.audioEl) {
          const audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.style.display = 'none';
          document.body.appendChild(audio);
          peer.audioEl = audio;
        }
        peer.audioEl.srcObject = stream;
        const analyser = createAnalyser(stream);
        peer.analyser = analyser;
        if (analyser) {
          peer.data = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        }
      };

      pc.onnegotiationneeded = async () => {
        try {
          peer.makingOffer = true;
          await pc.setLocalDescription();
          send({ type: 'voice:signal', to: remoteId, signal: { description: pc.localDescription } });
        } catch {
          // ignore
        } finally {
          peer.makingOffer = false;
        }
      };

      return peer;
    },
    [createAnalyser, send]
  );

  const handleVoiceSignal = useCallback(
    async (fromId: string, signalRaw: unknown) => {
      if (!inVoiceRef.current) return;
      const signal = signalRaw as {
        description?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
      const peer = ensurePeer(fromId);
      if (!peer) return;
      const { pc } = peer;

      try {
        if (signal.description) {
          const offerCollision =
            signal.description.type === 'offer' &&
            (peer.makingOffer || pc.signalingState !== 'stable');
          peer.ignoreOffer = !peer.polite && offerCollision;
          if (peer.ignoreOffer) return;

          await pc.setRemoteDescription(signal.description);
          if (signal.description.type === 'offer') {
            await pc.setLocalDescription();
            send({ type: 'voice:signal', to: fromId, signal: { description: pc.localDescription } });
          }
        } else if (signal.candidate) {
          try {
            await pc.addIceCandidate(signal.candidate);
          } catch {
            if (!peer.ignoreOffer) {
              // ignore late ICE candidate
            }
          }
        }
      } catch {
        // ignore transient negotiation errors
      }
    },
    [ensurePeer, send]
  );

  const leaveVoice = useCallback(() => {
    if (meterTimerRef.current) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    for (const id of Array.from(peersRef.current.keys())) {
      closePeer(id);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    localAnalyserRef.current = null;
    localDataRef.current = null;
    speakingLevelsRef.current = {};
    lastUiSigRef.current = '';
    setInVoice(false);
    setMuted(false);
    setSpeakingLevels({});
    send({ type: 'voice:state', inVoice: false, muted: false });
  }, [closePeer, send]);

  const joinVoice = useCallback(async () => {
    if (inVoiceRef.current) {
      leaveVoice();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('مرورگر شما از گفتگوی صوتی پشتیبانی نمی‌کند.');
      return;
    }

    setConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      localStreamRef.current = stream;
      const analyser = createAnalyser(stream);
      localAnalyserRef.current = analyser;
      if (analyser) {
        localDataRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      }

      setInVoice(true);
      setMuted(false);
      send({ type: 'voice:state', inVoice: true, muted: false });

      if (meterTimerRef.current) window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = window.setInterval(() => {
        const nextLevels: Record<string, number> = {};
        const myId = playerIdRef.current;

        if (myId && localAnalyserRef.current && localDataRef.current && !mutedRef.current) {
          localAnalyserRef.current.getByteTimeDomainData(localDataRef.current);
          let sum = 0;
          for (let i = 0; i < localDataRef.current.length; i++) {
            const n = (localDataRef.current[i] - 128) / 128;
            sum += n * n;
          }
          const rms = Math.sqrt(sum / localDataRef.current.length);
          const lvl = Math.min(1, rms * 6.5);
          if (lvl > 0.04) nextLevels[myId] = lvl;
        }

        for (const [id, peer] of peersRef.current.entries()) {
          if (peer.analyser && peer.data) {
            peer.analyser.getByteTimeDomainData(peer.data);
            let sum = 0;
            for (let i = 0; i < peer.data.length; i++) {
              const n = (peer.data[i] - 128) / 128;
              sum += n * n;
            }
            const rms = Math.sqrt(sum / peer.data.length);
            const lvl = Math.min(1, rms * 6.5);
            if (lvl > 0.04) nextLevels[id] = lvl;
          }
        }

        // Always update zero-cost Ref for 3D scene
        speakingLevelsRef.current = nextLevels;

        // Only trigger React state update if quantized levels visibly changed
        const sig = Object.entries(nextLevels)
          .map(([k, v]) => `${k}:${Math.round(v * 8)}`)
          .join(',');
        if (sig !== lastUiSigRef.current) {
          lastUiSigRef.current = sig;
          setSpeakingLevels(nextLevels);
        }
      }, 125);
    } catch {
      onToast('دسترسی به میکروفون داده نشد.');
    } finally {
      setConnecting(false);
    }
  }, [createAnalyser, leaveVoice, onToast, send]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current || !inVoiceRef.current) return;
    const nextMuted = !mutedRef.current;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    send({ type: 'voice:state', inVoice: true, muted: nextMuted });
  }, [send]);

  // Sync WebRTC peers with current human players in voice
  useEffect(() => {
    if (!inVoice || !playerId) return;
    const voicePeerIds = new Set(
      players
        .filter((p) => !p.isBot && p.inVoice && !p.disconnected && p.id !== playerId)
        .map((p) => p.id)
    );
    for (const id of voicePeerIds) {
      ensurePeer(id);
    }
    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!voicePeerIds.has(existingId)) {
        closePeer(existingId);
      }
    }
  }, [closePeer, ensurePeer, inVoice, playerId, players]);

  useEffect(() => {
    return () => {
      if (meterTimerRef.current) window.clearInterval(meterTimerRef.current);
      for (const peer of peersRef.current.values()) {
        try {
          peer.pc.close();
        } catch {
          // ignore
        }
        peer.audioEl?.remove();
      }
      peersRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return {
    inVoice,
    muted,
    connecting,
    speakingLevels,
    speakingLevelsRef,
    joinVoice,
    leaveVoice,
    toggleMute,
    handleVoiceSignal,
  };
}
