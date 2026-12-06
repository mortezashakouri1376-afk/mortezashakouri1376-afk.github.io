import type { AudioMixerSettings, CafeThemeId } from '../../shared/types';

const MIXER_STORAGE_KEY = 'contact_audio_mixer_v2';

const DEFAULT_MIXER: AudioMixerSettings = {
  sfx: 0.85,
  ambience: 0.22,
  voice: 0.9,
  muted: false,
};

function loadMixer(): AudioMixerSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_MIXER };
  try {
    const raw = localStorage.getItem(MIXER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioMixerSettings>;
      return {
        sfx: clamp01(parsed.sfx ?? DEFAULT_MIXER.sfx),
        ambience: clamp01(parsed.ambience ?? DEFAULT_MIXER.ambience),
        voice: clamp01(parsed.voice ?? DEFAULT_MIXER.voice),
        muted: Boolean(parsed.muted),
      };
    }
    const legacyOff = localStorage.getItem('contact_sound') === 'off';
    return { ...DEFAULT_MIXER, muted: legacyOff };
  } catch {
    return { ...DEFAULT_MIXER };
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.7;
  return Math.min(1, Math.max(0, v));
}

class CafeSoundEngine {
  private ctx: AudioContext | null = null;
  private mixer: AudioMixerSettings;
  private theme: CafeThemeId = 'cozy';

  // Procedural ambient café / rain audio nodes (zero external assets)
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientBuffer: AudioBuffer | null = null;

  constructor() {
    this.mixer = loadMixer();
  }

  get isEnabled(): boolean {
    return !this.mixer.muted;
  }

  getMixer(): AudioMixerSettings {
    return { ...this.mixer };
  }

  init(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.syncAmbienceNodes();
      return this.ctx;
    } catch {
      return null;
    }
  }

  setMixer(next: Partial<AudioMixerSettings>): AudioMixerSettings {
    this.mixer = {
      sfx: next.sfx !== undefined ? clamp01(next.sfx) : this.mixer.sfx,
      ambience: next.ambience !== undefined ? clamp01(next.ambience) : this.mixer.ambience,
      voice: next.voice !== undefined ? clamp01(next.voice) : this.mixer.voice,
      muted: next.muted !== undefined ? Boolean(next.muted) : this.mixer.muted,
    };
    try {
      localStorage.setItem(MIXER_STORAGE_KEY, JSON.stringify(this.mixer));
      localStorage.setItem('contact_sound', this.mixer.muted ? 'off' : 'on');
    } catch {
      // ignore
    }
    this.syncAmbienceNodes();
    return { ...this.mixer };
  }

  setAmbienceTheme(theme: CafeThemeId): void {
    this.theme = theme;
    this.syncAmbienceNodes();
  }

  toggle(): boolean {
    const nextMuted = !this.mixer.muted;
    this.setMixer({ muted: nextMuted });
    if (!nextMuted) this.click();
    return !nextMuted;
  }

  private ensureAmbientBuffer(ctx: AudioContext): AudioBuffer {
    if (this.ambientBuffer && this.ambientBuffer.sampleRate === ctx.sampleRate) {
      return this.ambientBuffer;
    }
    const seconds = 4;
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    // Warm pink/brown procedural noise for gentle café murmur / rain patter
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 0.45;
      }
      // Seamless crossfade at loop boundaries
      const fadeSamples = Math.min(2048, Math.floor(length * 0.05));
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
      }
    }
    this.ambientBuffer = buffer;
    return buffer;
  }

  private syncAmbienceNodes(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const targetGain = this.mixer.muted ? 0 : this.mixer.ambience * 0.16;

    if (targetGain <= 0.0005) {
      if (this.ambientGain) {
        try {
          this.ambientGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (!this.ambientSource) {
      try {
        const buffer = this.ensureAmbientBuffer(ctx);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start();

        this.ambientSource = source;
        this.ambientFilter = filter;
        this.ambientGain = gain;
      } catch {
        return;
      }
    }

    if (this.ambientFilter && this.ambientGain) {
      const now = ctx.currentTime;
      if (this.theme === 'rainy') {
        this.ambientFilter.type = 'bandpass';
        this.ambientFilter.frequency.setTargetAtTime(1150, now, 0.15);
        this.ambientFilter.Q.setTargetAtTime(0.55, now, 0.15);
      } else if (this.theme === 'neon') {
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(340, now, 0.15);
        this.ambientFilter.Q.setTargetAtTime(1.4, now, 0.15);
      } else {
        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setTargetAtTime(520, now, 0.15);
        this.ambientFilter.Q.setTargetAtTime(0.7, now, 0.15);
      }
      this.ambientGain.gain.setTargetAtTime(targetGain, now, 0.12);
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.04,
    delay = 0
  ): void {
    if (this.mixer.muted || this.mixer.sfx <= 0.01) return;
    const ctx = this.init();
    if (!ctx) return;

    const scaledGain = Math.max(0.0002, gainLevel * this.mixer.sfx);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(scaledGain, now + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  click(): void {
    this.tone(420, 0.055, 'triangle', 0.028);
  }

  clue(): void {
    this.tone(440, 0.14, 'sine', 0.035, 0);
    this.tone(554.37, 0.18, 'sine', 0.035, 0.08);
  }

  contact(): void {
    this.tone(523.25, 0.22, 'triangle', 0.045, 0);
    this.tone(783.99, 0.26, 'sine', 0.045, 0.07);
    this.tone(1046.5, 0.3, 'sine', 0.03, 0.14);
  }

  tick(): void {
    this.tone(720, 0.065, 'triangle', 0.038);
  }

  disconnect(): void {
    this.tone(311.13, 0.24, 'sawtooth', 0.03, 0);
    this.tone(233.08, 0.34, 'triangle', 0.045, 0.12);
  }

  success(): void {
    this.tone(587.33, 0.18, 'sine', 0.042, 0);
    this.tone(880, 0.28, 'sine', 0.045, 0.1);
  }

  combo(multiplier: number): void {
    const base = multiplier >= 2 ? 659.25 : 587.33;
    this.tone(base, 0.16, 'triangle', 0.045, 0);
    this.tone(base * 1.25, 0.2, 'sine', 0.048, 0.08);
    this.tone(base * 1.5, 0.3, 'sine', 0.042, 0.16);
  }

  powerupFreeze(): void {
    this.tone(987.77, 0.18, 'sine', 0.042, 0);
    this.tone(1318.51, 0.22, 'sine', 0.036, 0.06);
    this.tone(1567.98, 0.28, 'triangle', 0.03, 0.13);
  }

  powerupShield(): void {
    this.tone(392.0, 0.2, 'triangle', 0.045, 0);
    this.tone(523.25, 0.24, 'sine', 0.045, 0.08);
    this.tone(659.25, 0.3, 'sine', 0.038, 0.16);
  }

  shieldBreak(): void {
    this.tone(622.25, 0.14, 'sawtooth', 0.035, 0);
    this.tone(466.16, 0.2, 'triangle', 0.045, 0.07);
    this.tone(783.99, 0.24, 'sine', 0.035, 0.14);
  }

  powerupHint(): void {
    this.tone(587.33, 0.14, 'sine', 0.04, 0);
    this.tone(739.99, 0.18, 'sine', 0.04, 0.08);
    this.tone(880.0, 0.24, 'triangle', 0.036, 0.16);
  }

  badgeUnlock(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, 0.22, 'sine', 0.042, i * 0.08));
  }

  fail(): void {
    this.tone(260, 0.26, 'triangle', 0.04, 0);
    this.tone(215, 0.32, 'triangle', 0.035, 0.14);
  }

  victory(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => this.tone(n, 0.28, 'sine', 0.048, idx * 0.11));
  }

  champion(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => this.tone(n, 0.34, 'triangle', 0.05, idx * 0.1));
  }

  reaction(): void {
    this.tone(640, 0.08, 'sine', 0.022, 0);
    this.tone(920, 0.1, 'sine', 0.02, 0.045);
  }
}

export const soundEngine = new CafeSoundEngine();
