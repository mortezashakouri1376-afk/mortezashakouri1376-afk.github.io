class CafeSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled: boolean;

  constructor() {
    this.enabled = typeof window !== 'undefined' ? localStorage.getItem('contact_sound') !== 'off' : true;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  init(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem('contact_sound', this.enabled ? 'on' : 'off');
    } catch {
      // ignore
    }
    if (this.enabled) this.click();
    return this.enabled;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.04,
    delay = 0
  ): void {
    if (!this.enabled) return;
    const ctx = this.init();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.016);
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
