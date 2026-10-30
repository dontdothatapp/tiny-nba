// Every sound is synthesised with WebAudio, so the game ships no audio files.

const STORE_KEY = 'tiny-hoops-audio';

// Cozy four-bar loop: Fmaj7, Em7, Dm7, G7 (MIDI note numbers).
const CHORDS = [
  [53, 57, 60, 64],
  [52, 55, 59, 62],
  [50, 53, 57, 60],
  [55, 59, 62, 65],
];
const PENTA = [72, 74, 76, 79, 81, 84];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// A tenth of a second of silence as a WAV data URL.
function silentWav() {
  const rate = 8000;
  const n = 800;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  let bin = '';
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicOn = true;
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      this.muted = !!s.muted;
      this.musicOn = s.music !== false;
    } catch {
      /* storage blocked */
    }
  }

  save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ muted: this.muted, music: this.musicOn }));
    } catch {
      /* storage blocked */
    }
  }

  // Call from any tap or key press: browsers only start audio after one,
  // and iOS can suspend or interrupt it again later.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.allowInSilentMode();
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicOn ? 0.12 : 0;
      this.musicGain.connect(this.master);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startAmbience();
      this.startMusic();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.silentLoop?.paused) this.silentLoop.play().catch(() => {});
  }

  // iPhones in silent mode mute Web Audio unless the page asks for a
  // "playback" audio session, the way a video does. Safari 16.4+ has an API
  // for that; older iOS switches over when an <audio> element is playing,
  // so we loop a short silent clip there.
  allowInSilentMode() {
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = 'playback';
        return;
      }
    } catch {
      /* not allowed here */
    }
    if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
    const el = document.createElement('audio');
    el.src = silentWav();
    el.loop = true;
    el.setAttribute('playsinline', '');
    this.silentLoop = el;
    el.play().catch(() => {});
  }

  setMuted(m) {
    this.muted = m;
    this.save();
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    this.save();
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.2);
  }

  // Quiet the game while menus are up.
  setDucked(d) {
    this.ducked = d;
    if (this.ambGain) this.ambGain.gain.setTargetAtTime(d ? 0.006 : 0.022, this.ctx.currentTime, 0.3);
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
    this.ambGain.gain.value = 0.006;
    src.connect(f).connect(this.ambGain).connect(this.master);
    src.start();
  }

  // ---- music: a tiny look-ahead sequencer ----

  startMusic() {
    const beat = 60 / 96;
    let step = 0;
    let next = this.ctx.currentTime + 0.1;
    const note = (freq, t, dur, type, gain, out = this.musicGain) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    const tick = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.5) {
        const bar = Math.floor(step / 8) % 4;
        const s = step % 8;
        const chord = CHORDS[bar];
        if (s === 0 || s === 4) note(midi(chord[0] - 12), next, beat * 1.6, 'sine', 0.5);
        note(midi(chord[[0, 1, 2, 3, 2, 1, 2, 3][s]]), next, beat * 0.45, 'triangle', 0.22);
        if (s % 2 === 1 && Math.random() < 0.45) note(midi(PENTA[Math.floor(Math.random() * PENTA.length)]), next, beat * 0.6, 'sine', 0.16);
        next += beat / 2;
        step++;
      }
    };
    tick();
    setInterval(tick, 150);
  }

  // ---- building blocks ----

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

  // Animal babble: one quick pitched blip per syllable of the text.
  babble(text, base = 420) {
    if (!this.ok) return;
    const c = this.ctx;
    const letters = text.replace(/[^a-z]/gi, '').length;
    const n = Math.max(2, Math.min(9, Math.ceil(letters / 2)));
    const ratios = [1, 1.125, 1.25, 1.5, 1.667, 2];
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.072;
      const o = c.createOscillator();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      o.type = 'square';
      const fr = base * ratios[Math.floor(Math.random() * ratios.length)];
      o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * 0.85, t + 0.06);
      f.type = 'bandpass';
      f.frequency.value = 1400;
      f.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(f).connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.08);
    }
  }

  // ---- game sounds ----

  dribble(v = 1) {
    this.tone({ freq: 150, to: 65, dur: 0.08, gain: 0.3 * v });
    this.noise({ type: 'lowpass', freq: 600, dur: 0.035, gain: 0.1 * v });
  }

  bounce(power) {
    const v = Math.min(1, power / 6);
    this.tone({ freq: 140, to: 60, dur: 0.1, gain: 0.32 * v + 0.05 });
  }

  rim(power = 3) {
    const v = Math.min(1, power / 5) * 0.6 + 0.25;
    this.tone({ type: 'triangle', freq: 620, to: 560, dur: 0.38, gain: 0.15 * v });
    this.tone({ type: 'triangle', freq: 931, to: 890, dur: 0.28, gain: 0.09 * v });
    this.tone({ type: 'square', freq: 1480, dur: 0.07, gain: 0.035 * v });
  }

  board(power = 3) {
    const v = Math.min(1, power / 5) * 0.7 + 0.3;
    this.tone({ freq: 220, to: 130, dur: 0.12, gain: 0.24 * v });
    this.noise({ type: 'lowpass', freq: 1200, dur: 0.08, gain: 0.18 * v });
  }

  swish() {
    this.noise({ freq: 5200, to: 2400, q: 0.9, dur: 0.36, attack: 0.05, gain: 0.3 });
    this.tone({ type: 'triangle', freq: 880, dur: 0.12, gain: 0.07, delay: 0.05 });
    this.tone({ type: 'triangle', freq: 1320, dur: 0.18, gain: 0.07, delay: 0.12 });
  }

  dunk() {
    this.board(6);
    this.rim(6);
    this.tone({ freq: 90, to: 40, dur: 0.32, gain: 0.45 });
    this.cheer(1.2);
  }

  boom() {
    this.noise({ type: 'lowpass', freq: 900, to: 120, dur: 0.9, attack: 0.005, gain: 0.55 });
    this.tone({ freq: 90, to: 30, dur: 0.6, gain: 0.5 });
  }

  release() {
    this.noise({ freq: 900, to: 1800, q: 1.2, dur: 0.14, gain: 0.07 });
  }

  hop() {
    this.tone({ freq: 320, to: 620, dur: 0.12, gain: 0.08 });
  }

  boing() {
    this.tone({ freq: 220, to: 760, dur: 0.22, gain: 0.12 });
  }

  squeak(v = 1) {
    this.tone({ freq: 2300 + Math.random() * 500, to: 3200, dur: 0.08, gain: 0.07 * v });
  }

  pass() {
    this.noise({ freq: 1300, to: 700, q: 1.5, dur: 0.12, gain: 0.12 });
  }

  catch() {
    this.tone({ freq: 190, to: 95, dur: 0.06, gain: 0.24 });
  }

  steal() {
    this.tone({ freq: 900, to: 300, dur: 0.09, gain: 0.14 });
    this.tone({ freq: 160, to: 80, dur: 0.07, gain: 0.22, delay: 0.03 });
  }

  // A swipe at the ball that hits nothing.
  whiff() {
    this.noise({ type: 'bandpass', freq: 1800, to: 600, q: 1.4, dur: 0.12, gain: 0.12 });
  }

  levelUp() {
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(72 + n), dur: 0.16, gain: 0.09, delay: i * 0.045 }));
    this.tone({ type: 'square', freq: midi(96), dur: 0.3, gain: 0.03, delay: 0.32 });
  }

  block() {
    this.tone({ freq: 160, to: 70, dur: 0.12, gain: 0.4 });
    this.noise({ type: 'lowpass', freq: 900, dur: 0.1, gain: 0.25 });
    this.ooh(0.8);
  }

  // One step of the score count-up; each step a little higher, Balatro style.
  scoreTick(step, kind) {
    const base = kind === 'hand' ? 392 : kind === 'chips' ? 523 : kind === 'mult' ? 659 : 784;
    const f = base * 2 ** (step / 14);
    this.tone({ type: 'square', freq: f, to: f * 1.02, dur: 0.07, gain: 0.05 });
    this.tone({ type: 'triangle', freq: f * 2, dur: 0.09, gain: 0.05, delay: 0.01 });
    if (kind === 'x') this.tone({ freq: 140, to: 70, dur: 0.14, gain: 0.3 });
  }

  coin() {
    this.tone({ type: 'square', freq: 988, dur: 0.06, gain: 0.05 });
    this.tone({ type: 'square', freq: 1319, dur: 0.12, gain: 0.05, delay: 0.06 });
  }

  reelTick() {
    this.noise({ type: 'highpass', freq: 3500, dur: 0.018, gain: 0.05 });
  }

  reelStop() {
    this.tone({ type: 'square', freq: 260, to: 130, dur: 0.06, gain: 0.06 });
    this.noise({ type: 'lowpass', freq: 900, dur: 0.04, gain: 0.12 });
  }

  slotWin() {
    [0, 4, 7, 12].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(72 + n), dur: 0.14, gain: 0.1, delay: i * 0.06 }));
  }

  slotLose() {
    [0, -1, -2, -6].forEach((n, i) => this.tone({ type: 'sawtooth', freq: midi(60 + n), dur: 0.2, gain: 0.04, delay: i * 0.13 }));
  }

  sting() {
    [0, 4, 7, 12, 16].forEach((n, i) => this.tone({ type: 'square', freq: midi(67 + n), dur: 0.1, gain: 0.05, delay: i * 0.05 }));
  }

  fireOn() {
    this.noise({ freq: 400, to: 3000, q: 0.8, dur: 0.7, attack: 0.2, gain: 0.25 });
    this.sting();
  }

  whistleUp() {
    this.tone({ freq: 500, to: 1900, dur: 0.9, gain: 0.07 });
  }

  whistleDown() {
    this.tone({ freq: 1900, to: 420, dur: 1.0, gain: 0.07 });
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
    this.tone({ type: 'sawtooth', freq: 196, dur: 0.7, gain: 0.06, attack: 0.02 });
    this.tone({ type: 'square', freq: 199, dur: 0.7, gain: 0.04, attack: 0.02 });
  }

  cheer(level = 1) {
    const v = Math.min(1.3, level);
    this.noise({ freq: 1100, q: 0.5, dur: 1.6 * v + 0.4, attack: 0.18, gain: 0.2 * v });
    this.noise({ freq: 2400, q: 0.7, dur: 1.2 * v + 0.3, attack: 0.1, gain: 0.09 * v });
  }

  ooh(level = 1) {
    this.noise({ freq: 520, to: 380, q: 3, dur: 0.9, attack: 0.15, gain: 0.28 * level });
    this.noise({ freq: 900, to: 650, q: 4, dur: 0.8, attack: 0.15, gain: 0.11 * level });
  }

  groan(level = 1) {
    this.noise({ freq: 420, to: 260, q: 2, dur: 0.9, attack: 0.2, gain: 0.16 * level });
  }
}
