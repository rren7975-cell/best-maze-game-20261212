// Synthesized WebAudio sound: no audio files, everything is oscillators and
// filtered noise. Starts lazily on the first user interaction (browser
// autoplay rules) and stays silent until then.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
    this.lastStepAt = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = typeof window !== 'undefined'
      ? window.AudioContext || window.webkitAudioContext
      : null;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }
  }

  tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, gain = 0.08, freq = 900, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  // A quiet dusk pad: two detuned triangles through a slow filter sweep,
  // plus occasional distant water drips scheduled by the game loop.
  startAmbient() {
    if (!this.ctx || this.ambientNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    const oscs = [110, 164.81, 220.5].map((freq) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
      return osc;
    });
    filter.connect(gain).connect(this.master);
    lfo.start();
    this.ambientNodes = { gain, oscs, lfo };
  }

  drip() {
    this.tone(1150 + Math.random() * 500, { dur: 0.14, gain: 0.03, slideTo: 620 });
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'step': {
        const now = performance.now();
        if (now - this.lastStepAt < 140) return;
        this.lastStepAt = now;
        this.noise({ dur: 0.05, gain: 0.025, freq: 480 + Math.random() * 160 });
        break;
      }
      case 'sprint-step':
        break; // steps already cover it
      case 'mote':
        this.tone(1320, { dur: 0.12, gain: 0.07 });
        this.tone(1980, { dur: 0.16, gain: 0.05, delay: 0.05 });
        break;
      case 'shard':
        [880, 1174.7, 1568].forEach((f, i) =>
          this.tone(f, { type: 'triangle', dur: 0.32, gain: 0.12, delay: i * 0.07 }));
        break;
      case 'unlock':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, { type: 'triangle', dur: 0.5, gain: 0.13, delay: i * 0.1 }));
        this.noise({ dur: 0.5, gain: 0.05, freq: 2400, delay: 0.1 });
        break;
      case 'heart':
        this.tone(659.25, { dur: 0.2, gain: 0.1 });
        this.tone(987.77, { dur: 0.3, gain: 0.1, delay: 0.09 });
        break;
      case 'hurt':
        this.tone(220, { type: 'sawtooth', dur: 0.28, gain: 0.12, slideTo: 90 });
        this.noise({ dur: 0.18, gain: 0.09, freq: 700 });
        break;
      case 'sealed':
        this.tone(196, { type: 'square', dur: 0.16, gain: 0.05 });
        this.tone(185, { type: 'square', dur: 0.2, gain: 0.05, delay: 0.12 });
        break;
      case 'hint':
        this.tone(1568, { dur: 0.3, gain: 0.08, slideTo: 2093 });
        break;
      case 'click-path':
        this.tone(740, { dur: 0.08, gain: 0.05 });
        break;
      case 'fail':
        [392, 329.63, 261.63, 196].forEach((f, i) =>
          this.tone(f, { type: 'triangle', dur: 0.45, gain: 0.11, delay: i * 0.16 }));
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) =>
          this.tone(f, { type: 'triangle', dur: 0.55, gain: 0.12, delay: i * 0.11 }));
        break;
      default:
        break;
    }
  }
}
