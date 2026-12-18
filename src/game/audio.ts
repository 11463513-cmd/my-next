// Lightweight WebAudio synth SFX (no external assets).
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private crowdSrc: AudioBufferSourceNode | null = null;
  private crowdGain: GainNode | null = null;
  muted = false;
  private started = false;

  constructor() {
    this.muted = false;
  }

  /** Must be called from a user gesture. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor: typeof AudioContext =
        (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.55;
      master.connect(ctx.destination);
      this.master = master;

      // noise buffer
      const len = Math.floor(ctx.sampleRate * 1.2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
  }

  startCrowd() {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || this.started) return;
    this.started = true;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.055;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.crowdSrc = src;
    this.crowdGain = gain;
  }

  stopCrowd() {
    try {
      this.crowdSrc?.stop();
    } catch {
      /* ignore */
    }
    this.crowdSrc = null;
    this.crowdGain = null;
    this.started = false;
  }

  /** raise crowd intensity 0..1 */
  setCrowd(level: number) {
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(0.03 + Math.max(0, Math.min(1, level)) * 0.12, this.ctx.currentTime, 0.25);
    }
  }

  private burst(opts: { dur: number; type: BiquadFilterType; freq: number; q?: number; gain: number; sweepTo?: number }) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.setValueAtTime(opts.freq, now);
    if (opts.sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.sweepTo), now + opts.dur);
    filter.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(opts.gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + opts.dur + 0.02);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slideTo?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  punch(heavy = false) {
    this.burst({ dur: heavy ? 0.26 : 0.14, type: 'lowpass', freq: heavy ? 520 : 760, sweepTo: heavy ? 120 : 240, gain: heavy ? 0.85 : 0.5, q: 0.8 });
    this.tone(heavy ? 88 : 130, heavy ? 0.22 : 0.12, heavy ? 0.55 : 0.28, 'sine', heavy ? 42 : 60);
  }

  whoosh() {
    this.burst({ dur: 0.16, type: 'bandpass', freq: 900, sweepTo: 2600, gain: 0.3, q: 1.2 });
  }

  ~kick() {
    this.whoosh();
  }

  kickHit() {
    this.punch(true);
    this.burst({ dur: 0.22, type: 'bandpass', freq: 340, sweepTo: 140, gain: 0.5, q: 0.9 });
  }

  slam() {
    this.burst({ dur: 0.48, type: 'lowpass', freq: 380, sweepTo: 70, gain: 1.0, q: 0.7 });
    this.tone(64, 0.45, 0.7, 'sine', 26);
  }

  ko() {
    this.burst({ dur: 0.7, type: 'lowpass', freq: 300, sweepTo: 55, gain: 0.95, q: 0.8 });
    this.tone(72, 0.6, 0.6, 'triangle', 24);
  }

  block() {
    this.tone(210, 0.1, 0.22, 'square', 120);
    this.burst({ dur: 0.09, type: 'bandpass', freq: 1800, gain: 0.22, q: 2 });
  }

  parry() {
    this.tone(880, 0.18, 0.25, 'triangle', 1500);
    this.burst({ dur: 0.12, type: 'highpass', freq: 2200, gain: 0.3, q: 1 });
  }

  jump() {
    this.tone(240, 0.16, 0.16, 'sine', 520);
  }

  finisher() {
    this.burst({ dur: 1.1, type: 'lowpass', freq: 900, sweepTo: 60, gain: 1.0, q: 0.8 });
    this.tone(110, 0.9, 0.6, 'sawtooth', 32);
    this.tone(55, 1.0, 0.5, 'sine', 20);
  }

  siren() {
    this.tone(560, 0.45, 0.32, 'sawtooth', 720);
    window.setTimeout(() => this.tone(720, 0.45, 0.32, 'sawtooth', 560), 420);
    window.setTimeout(() => this.tone(560, 0.45, 0.3, 'sawtooth', 720), 840);
  }

  deny() {
    this.tone(160, 0.1, 0.14, 'square', 110);
  }

  whistle() {
    this.tone(1500, 0.5, 0.2, 'sine', 1400);
  }

  dispose() {
    this.stopCrowd();
    try {
      void this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
    this.master = null;
  }
}
