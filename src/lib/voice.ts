import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerState } from '../../shared/types';
import { soundEngine } from './sound';

interface VoicePeer {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  analyser: AnalyserNode | null;
  data: Uint8Array<ArrayBuffer> | null;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestarted: boolean;
}

export function useVoiceChat(
  playerId: string | null,
  players: PlayerState[],
  send: (payload: Record<string, unknown>) => boolean,
  onToast: (msg: string) => void,
  voiceVolume = 0.9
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
  const localSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const localDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const inVoiceRef = useRef(false);
  const mutedRef = useRef(false);
  const playerIdRef = useRef(playerId);
  const voiceVolumeRef = useRef(Math.min(1, Math.max(0, voiceVolume)));

  inVoiceRef.current = inVoice;
  mutedRef.current = muted;
  playerIdRef.current = playerId;
  voiceVolumeRef.current = Math.min(1, Math.max(0, voiceVolume));

  // Sync live mixer voice volume to all connected remote audio elements
  useEffect(() => {
    const vol = Math.min(1, Math.max(0, voiceVolume));
    for (const peer of peersRef.current.values()) {
      if (peer.audioEl) {
        peer.audioEl.volume = vol;
        peer.audioEl.muted = vol === 0;
      }
    }
  }, [voiceVolume]);

  const createAnalyser = useCallback(
    (
      stream: MediaStream
    ): { sourceNode: MediaStreamAudioSourceNode; analyser: AnalyserNode } | null => {
      try {
        const ctx = soundEngine.init();
        if (!ctx) return null;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const sourceNode = ctx.createMediaStreamSource(stream);
        sourceNode.connect(analyser);
        return { sourceNode, analyser };
      } catch {
        return null;
      }
    },
    []
  );

  const closePeer = useCallback((id: string) => {
    const peer = peersRef.current.get(id);
    if (!peer) return;
    // Bug #8 fix: Properly disconnect Web Audio source node to prevent audio graph memory leaks
    try {
      peer.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      peer.analyser?.disconnect();
    } catch {
      // ignore
    }
    try {
      peer.pc.close();
    } catch {
      // ignore
    }
    if (peer.audioEl) {
      peer.audioEl.pause();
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
        sourceNode: null,
        analyser: null,
        data: null,
        polite: myId < remoteId,
        makingOffer: false,
        ignoreOffer: false,
        iceRestarted: false,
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

      pc.onconnectionstatechange = () => {
        // Bug #8 fix: Recover failed ICE/DTLS paths once via restartIce
        if (pc.connectionState === 'failed' && !peer.iceRestarted) {
          peer.iceRestarted = true;
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        } else if (pc.connectionState === 'connected') {
          peer.iceRestarted = false;
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0] || new MediaStream([e.track]);
        if (!peer.audioEl) {
          const audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.style.display = 'none';
          audio.volume = voiceVolumeRef.current;
          audio.muted = voiceVolumeRef.current === 0;
          document.body.appendChild(audio);
          peer.audioEl = audio;
        }
        peer.audioEl.srcObject = stream;
        peer.audioEl.volume = voiceVolumeRef.current;
        peer.audioEl.muted = voiceVolumeRef.current === 0;
        // Bug #8 fix: Explicitly resume playback for mobile autoplay policies
        void peer.audioEl.play().catch(() => {});

        try {
          peer.sourceNode?.disconnect();
          peer.analyser?.disconnect();
        } catch {
          // ignore
        }
        const nodes = createAnalyser(stream);
        peer.sourceNode = nodes?.sourceNode || null;
        peer.analyser = nodes?.analyser || null;
        if (peer.analyser) {
          peer.data = new Uint8Array(new ArrayBuffer(peer.analyser.fftSize));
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
    try {
      localSourceRef.current?.disconnect();
      localAnalyserRef.current?.disconnect();
    } catch {
      // ignore
    }
    localSourceRef.current = null;
    localAnalyserRef.current = null;
    localDataRef.current = null;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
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
      const nodes = createAnalyser(stream);
      localSourceRef.current = nodes?.sourceNode || null;
      localAnalyserRef.current = nodes?.analyser || null;
      if (localAnalyserRef.current) {
        localDataRef.current = new Uint8Array(new ArrayBuffer(localAnalyserRef.current.fftSize));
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
          peer.sourceNode?.disconnect();
          peer.analyser?.disconnect();
          peer.pc.close();
        } catch {
          // ignore
        }
        if (peer.audioEl) {
          peer.audioEl.pause();
          peer.audioEl.srcObject = null;
          peer.audioEl.remove();
        }
      }
      peersRef.current.clear();
      try {
        localSourceRef.current?.disconnect();
        localAnalyserRef.current?.disconnect();
      } catch {
        // ignore
      }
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
