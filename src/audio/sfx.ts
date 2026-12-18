// Original synthesized sound effects (Web Audio API). No external samples, no music.

export type SfxName =
  | 'dig'
  | 'step'
  | 'diamond'
  | 'fall'
  | 'land'
  | 'roll'
  | 'explode'
  | 'death'
  | 'exitOpen'
  | 'win'
  | 'lose'
  | 'ui'
  | 'uiHover'
  | 'magic'
  | 'amoeba'
  | 'timeWarn'
  | 'pause';

const THROTTLE_MS: Partial<Record<SfxName, number>> = {
  dig: 45,
  step: 60,
  fall: 90,
  land: 60,
  roll: 70,
  explode: 70,
  magic: 90,
  amoeba: 120,
  timeWarn: 900,
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.7;
  private lastPlayed = new Map<SfxName, number>();
  private stepFlip = false;

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(v ? this.volume : 0, this.ctx.currentTime, 0.01);
    }
  }
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx && this.enabled) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.01);
    }
  }

  /** Must be called from a user gesture (click/keydown) to satisfy autoplay policies. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? this.volume : 0;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      // audio is non-critical: the game keeps working silently
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, filterFreq: number, filterType: BiquadFilterType = 'lowpass', sweepTo?: number, delay = 0): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(filterFreq, t0);
    if (sweepTo !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: SfxName): void {
    if (!this.enabled || this.volume <= 0) return;
    if (!this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => undefined);
    }
    const now = performance.now();
    const th = THROTTLE_MS[name] ?? 0;
    if (th > 0) {
      const last = this.lastPlayed.get(name) ?? -1e9;
      if (now - last < th) return;
      this.lastPlayed.set(name, now);
    }
    switch (name) {
      case 'dig':
        this.noise(0.09, 0.35, 420, 'lowpass', 140);
        this.tone(110, 0.07, 'triangle', 0.16, 60);
        break;
      case 'step': {
        // Two alternating layers: a short filtered scuff and a soft low thump.
        // The gain is 3x the old value (0.1), so steps stay clearly audible
        // under the overall SFX volume without matching the loud land/explode.
        this.stepFlip = !this.stepFlip;
        const scuff = this.stepFlip ? 980 : 820;
        const thump = this.stepFlip ? 104 : 90;
        this.noise(0.055, 0.3, scuff, 'bandpass', 380);
        this.tone(thump, 0.065, 'sine', 0.21, 52);
        break;
      }
      case 'diamond':
        this.tone(880, 0.09, 'sine', 0.22, 1320);
        this.tone(1320, 0.14, 'sine', 0.18, 1760, 0.06);
        this.tone(1760, 0.18, 'triangle', 0.1, 2000, 0.12);
        break;
      case 'fall':
        this.tone(220, 0.16, 'sine', 0.1, 110);
        break;
      case 'land':
        this.noise(0.12, 0.4, 220, 'lowpass', 70);
        this.tone(75, 0.12, 'sine', 0.28, 40);
        break;
      case 'roll':
        this.noise(0.14, 0.22, 300, 'bandpass', 180);
        break;
      case 'explode':
        this.noise(0.45, 0.75, 1600, 'lowpass', 90);
        this.tone(90, 0.35, 'sawtooth', 0.3, 32);
        break;
      case 'death':
        this.tone(420, 0.16, 'square', 0.16, 180);
        this.tone(180, 0.42, 'sawtooth', 0.2, 55, 0.14);
        this.noise(0.3, 0.25, 500, 'lowpass', 100, 0.14);
        break;
      case 'exitOpen':
        this.tone(523, 0.14, 'sine', 0.2);
        this.tone(659, 0.14, 'sine', 0.2, undefined, 0.09);
        this.tone(784, 0.18, 'sine', 0.2, undefined, 0.18);
        this.tone(1047, 0.34, 'triangle', 0.16, undefined, 0.27);
        break;
      case 'win':
        this.tone(523, 0.12, 'triangle', 0.22);
        this.tone(659, 0.12, 'triangle', 0.22, undefined, 0.1);
        this.tone(784, 0.12, 'triangle', 0.22, undefined, 0.2);
        this.tone(1047, 0.3, 'triangle', 0.24, undefined, 0.3);
        this.tone(1319, 0.42, 'sine', 0.16, undefined, 0.42);
        break;
      case 'lose':
        this.tone(392, 0.22, 'triangle', 0.22, 370);
        this.tone(349, 0.22, 'triangle', 0.22, 330, 0.22);
        this.tone(294, 0.26, 'triangle', 0.22, 277, 0.44);
        this.tone(220, 0.55, 'sawtooth', 0.16, 110, 0.7);
        break;
      case 'ui':
        this.tone(660, 0.05, 'sine', 0.14, 880);
        break;
      case 'uiHover':
        this.tone(520, 0.03, 'sine', 0.05);
        break;
      case 'magic':
        this.tone(1200, 0.08, 'sine', 0.14, 1800);
        this.tone(1800, 0.1, 'sine', 0.1, 1400, 0.05);
        break;
      case 'amoeba':
        this.tone(180, 0.12, 'sine', 0.12, 260);
        break;
      case 'timeWarn':
        this.tone(880, 0.06, 'square', 0.08, 880);
        this.tone(880, 0.06, 'square', 0.08, 880, 0.12);
        break;
      case 'pause':
        this.tone(440, 0.08, 'sine', 0.12, 330);
        break;
      default:
        break;
    }
  }
}

export const sfx = new Sfx();
