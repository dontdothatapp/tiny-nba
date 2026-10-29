// Every sound is synthesised with WebAudio, so the game ships no audio files.

const STORE_KEY = 'tiny-hoops-muted';

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORE_KEY) === '1';
    } catch {
      /* storage blocked */
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startAmbience();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    try {
      localStorage.setItem(STORE_KEY, m ? '1' : '0');
    } catch {
      /* storage blocked */
    }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  // Quiet the game while menus are up.
  setDucked(d) {
    if (this.ambGain) this.ambGain.gain.setTargetAtTime(d ? 0.008 : 0.03, this.ctx.currentTime, 0.3);
    this.ducked = d;
  }

  get ok() {
    return this.ctx && !this.muted && !this.ducked && this.ctx.state === 'running';
  }

  startAmbience() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 650;
    f.Q.value = 0.4;
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.008;
    src.connect(f).connect(this.ambGain).connect(this.master);
    src.start();
  }

  tone({ type = 'sine', freq = 440, to = null, dur = 0.15, gain = 0.2, attack = 0.004, delay = 0 }) {
    if (!this.ok) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.2, gain = 0.2, type = 'bandpass', freq = 1000, to = null, q = 1, attack = 0.005, delay = 0 }) {
    if (!this.ok) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  dribble(v = 1) {
    this.tone({ freq: 140, to: 60, dur: 0.09, gain: 0.32 * v });
    this.noise({ type: 'lowpass', freq: 500, dur: 0.04, gain: 0.12 * v });
  }

  bounce(power) {
    const v = Math.min(1, power / 6);
    this.tone({ freq: 130, to: 55, dur: 0.11, gain: 0.35 * v + 0.05 });
  }

  rim(power = 3) {
    const v = Math.min(1, power / 5) * 0.6 + 0.25;
    this.tone({ type: 'triangle', freq: 620, to: 560, dur: 0.4, gain: 0.16 * v });
    this.tone({ type: 'triangle', freq: 931, to: 890, dur: 0.3, gain: 0.1 * v });
    this.tone({ type: 'square', freq: 1480, dur: 0.08, gain: 0.04 * v });
    this.noise({ freq: 2600, q: 2, dur: 0.05, gain: 0.12 * v });
  }

  board(power = 3) {
    const v = Math.min(1, power / 5) * 0.7 + 0.3;
    this.tone({ freq: 210, to: 120, dur: 0.14, gain: 0.25 * v });
    this.noise({ type: 'lowpass', freq: 1200, dur: 0.09, gain: 0.2 * v });
  }

  swish() {
    this.noise({ freq: 5200, to: 2400, q: 0.9, dur: 0.38, attack: 0.05, gain: 0.32 });
    this.noise({ type: 'highpass', freq: 7000, dur: 0.22, attack: 0.03, gain: 0.08, delay: 0.04 });
  }

  dunk() {
    this.board(6);
    this.rim(6);
    this.tone({ freq: 90, to: 40, dur: 0.3, gain: 0.45 });
    this.cheer(1.2);
  }

  release() {
    this.noise({ freq: 900, to: 1800, q: 1.2, dur: 0.14, gain: 0.07 });
  }

  hop() {
    this.squeak(0.6);
  }

  squeak(v = 1) {
    this.tone({ freq: 2300 + Math.random() * 500, to: 3200, dur: 0.08, gain: 0.07 * v });
  }

  pass() {
    this.noise({ freq: 1300, to: 700, q: 1.5, dur: 0.12, gain: 0.12 });
  }

  catch() {
    this.tone({ freq: 180, to: 90, dur: 0.06, gain: 0.25 });
  }

  steal() {
    this.squeak();
    this.tone({ freq: 160, to: 80, dur: 0.07, gain: 0.25, delay: 0.03 });
  }

  block() {
    this.tone({ freq: 160, to: 70, dur: 0.12, gain: 0.4 });
    this.noise({ type: 'lowpass', freq: 900, dur: 0.1, gain: 0.25 });
    this.ooh(0.8);
  }

  perfect() {
    this.tone({ freq: 1318, dur: 0.12, gain: 0.08 });
    this.tone({ freq: 1976, dur: 0.18, gain: 0.07, delay: 0.05 });
  }

  clear() {
    this.tone({ freq: 880, dur: 0.07, gain: 0.06 });
  }

  deny() {
    this.tone({ type: 'square', freq: 180, dur: 0.12, gain: 0.05 });
  }

  click() {
    this.tone({ freq: 900, to: 600, dur: 0.05, gain: 0.07 });
  }

  whistle() {
    this.tone({ freq: 2950, to: 2800, dur: 0.32, gain: 0.08 });
    this.tone({ freq: 3010, to: 2860, dur: 0.32, gain: 0.05 });
  }

  buzzer() {
    this.tone({ type: 'sawtooth', freq: 196, dur: 0.75, gain: 0.07, attack: 0.02 });
    this.tone({ type: 'square', freq: 199, dur: 0.75, gain: 0.05, attack: 0.02 });
  }

  cheer(level = 1) {
    const v = Math.min(1.3, level);
    this.noise({ freq: 1100, q: 0.5, dur: 1.6 * v + 0.4, attack: 0.18, gain: 0.22 * v });
    this.noise({ freq: 2400, q: 0.7, dur: 1.2 * v + 0.3, attack: 0.1, gain: 0.1 * v });
  }

  ooh(level = 1) {
    this.noise({ freq: 520, to: 380, q: 3, dur: 0.9, attack: 0.15, gain: 0.3 * level });
    this.noise({ freq: 900, to: 650, q: 4, dur: 0.8, attack: 0.15, gain: 0.12 * level });
  }

  groan(level = 1) {
    this.noise({ freq: 420, to: 260, q: 2, dur: 0.9, attack: 0.2, gain: 0.18 * level });
  }
}
