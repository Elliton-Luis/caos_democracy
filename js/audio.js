// MÁ IDEIA — Lightweight Web Audio API Synthesizer

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.muted = false;
    this.spatial = null;
  }

  _ensureCtx() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _tone(freq, endFreq, duration, type = 'square', gainPeak = 0.25, delay = 0) {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume * (this.spatial?.gain ?? 1), now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    this._connect(gain, ctx);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise(duration, gainPeak = 0.22, filterFreq = 1200) {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, gainPeak * this.volume * (this.spatial?.gain ?? 1)), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    this._connect(gain, ctx);
    src.start();
  }

  _connect(node, ctx) {
    if (this.spatial && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = this.spatial.pan;
      node.connect(pan);
      pan.connect(ctx.destination);
    } else node.connect(ctx.destination);
  }

  play(type, source = null, listener = null) {
    if (this.muted || this.volume <= 0.001) return;
    this.spatial = source && listener && Number.isFinite(source.x) && Number.isFinite(source.y)
      ? { gain: Math.max(0.001, 1 - Math.hypot(source.x - listener.x, source.y - listener.y) / 1400), pan: Math.max(-1, Math.min(1, (source.x - listener.x) / 850)) }
      : null;
    switch (type) {
      case 'push':
        this._tone(210, 95, 0.09, 'triangle', 0.24);
        break;
      case 'impact':
        this._tone(160, 52, 0.12, 'sawtooth', 0.28);
        this._noise(0.07, 0.18, 900);
        break;
      case 'shotgun':
        this._noise(0.18, 0.35, 1600);
        this._tone(130, 40, 0.16, 'sawtooth', 0.3);
        break;
      case 'rocket':
        this._tone(320, 120, 0.18, 'sawtooth', 0.22);
        this._noise(0.14, 0.16, 2000);
        break;
      case 'explosion':
        this._noise(0.32, 0.38, 650);
        this._tone(95, 28, 0.3, 'sawtooth', 0.34);
        break;
      case 'hammer':
        this._tone(110, 42, 0.2, 'square', 0.34);
        this._noise(0.1, 0.22, 700);
        break;
      case 'hook':
        this._tone(520, 880, 0.09, 'triangle', 0.2);
        break;
      case 'swap':
        this._tone(380, 920, 0.12, 'sine', 0.24);
        this._tone(920, 380, 0.12, 'sine', 0.2, 0.08);
        break;
      case 'grab':
        this._tone(260, 340, 0.07, 'square', 0.18);
        break;
      case 'pickup':
        this._tone(440, 660, 0.08, 'triangle', 0.2);
        break;
      case 'tunnel':
        this._tone(210, 420, 0.17, 'triangle', 0.18);
        break;
      case 'footstep':
        this._tone(95, 65, 0.05, 'triangle', 0.08);
        break;
      case 'alert':
        this._tone(740, 740, 0.09, 'square', 0.2);
        this._tone(980, 980, 0.11, 'square', 0.2, 0.11);
        break;
      case 'vote_start':
        this._tone(523, 659, 0.1, 'triangle', 0.22);
        this._tone(659, 784, 0.12, 'triangle', 0.22, 0.1);
        break;
      case 'vote_cast':
        this._tone(620, 760, 0.05, 'sine', 0.14);
        break;
      case 'vote_result':
        this._tone(330, 440, 0.12, 'sawtooth', 0.24);
        this._tone(440, 587, 0.18, 'sawtooth', 0.26, 0.11);
        break;
      case 'event_start':
        this._tone(220, 140, 0.22, 'sawtooth', 0.26);
        this._tone(440, 290, 0.18, 'square', 0.18, 0.08);
        break;
      case 'elim':
        this._tone(380, 80, 0.28, 'sawtooth', 0.3);
        this._noise(0.14, 0.22, 1100);
        break;
      case 'round_start':
        this._tone(440, 880, 0.16, 'triangle', 0.26);
        break;
      case 'victory':
        this._tone(523, 523, 0.12, 'triangle', 0.24, 0);
        this._tone(659, 659, 0.12, 'triangle', 0.24, 0.12);
        this._tone(784, 1046, 0.28, 'triangle', 0.28, 0.24);
        break;
      case 'sudden_death':
        this._tone(180, 160, 0.25, 'sawtooth', 0.32, 0);
        this._tone(160, 110, 0.35, 'sawtooth', 0.34, 0.26);
        break;
      default:
        break;
    }
  }
}
