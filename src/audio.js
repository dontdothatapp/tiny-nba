// Every sound comes from sounds/, made with ElevenLabs by `npm run sounds`
// (tools/make-sounds.js): the announcer, effects, crowd, player voices,
// ambience and music. sounds/index.json lists them. Until a clip has loaded,
// or if it was never made, a WebAudio synth stands in for it.

const STORE_KEY = 'tiny-hoops-audio';
// Next to the page rather than this file, so it still works with the game
// bundled into one page.
const CLIPS = new URL('sounds/', document.baseURI);

// Clips are levelled to this loudness (RMS) as they load, so a gain of 1 in
// this file means the same loudness for every clip.
// Some generated hits come out very quiet, hence the big boost allowed.
const LOUDNESS = 0.1;
const MAX_BOOST = 12;

// Ambience levels [in menus, in play] and the music level.
const AMBIENCE = [0.08, 0.25];
const MUSIC = 0.3;

// The announcer speaks up now and then, not on every play. Each line has
// odds of being said (everyday plays get CALL_ODDS), half that when it was
// also his last line, and after any line he stays quiet for CALL_GAP
// seconds. Lines with odds of 1 are always said.
const CALL_ODDS = 0.25;
const CALL_GAP = 12;
const CALL_RARE = 0.6;
const CALL_LINES = {
  'TIP OFF': 1,
  'YOU WIN': 1,
  'CPU WINS': 1,
  'MOONSHOT!': CALL_RARE,
  'JACKPOT!': CALL_RARE,
  'FIREWORKS!': CALL_RARE,
  'KABOOM!': CALL_RARE,
  'OVERKILL!': CALL_RARE,
  "YOU'RE ON FIRE": CALL_RARE,
  'CPU ON FIRE': CALL_RARE,
  'LEVEL UP!': CALL_RARE,
  'MOON GRAVITY': CALL_RARE,
  'MEGA HOOP': CALL_RARE,
  'BOUNCY COURT': CALL_RARE,
  ZOOMIES: CALL_RARE,
};

// The synth stand-ins' music: Fmaj7, Em7, Dm7, G7 (MIDI note numbers).
const CHORDS = [
  [53, 57, 60, 64],
  [52, 55, 59, 62],
  [50, 53, 57, 60],
  [55, 59, 62, 65],
];
const PENTA = [72, 74, 76, 79, 81, 84];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// iPhones, and iPads (which call themselves Macs but have touch).
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const vary = (amt) => 1 + (Math.random() * 2 - 1) * amt;

// A tenth of a second of silence as a WAV data URL (the fallback when
// sounds/silence.wav is missing).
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

// Downloads every clip in sounds/index.json as { kind, key, bytes }, kind
// being 'call' (the announcer) or 'sound', and bytes one ArrayBuffer per
// take. Decoding has to wait for unlock().
async function fetchClips() {
  try {
    const res = await fetch(new URL('index.json', CLIPS));
    if (!res.ok) return [];
    const { clips = [] } = await res.json();
    const get = async (file) => {
      const r = await fetch(new URL(file, CLIPS));
      return r.ok ? r.arrayBuffer() : null;
    };
    return await Promise.all(clips.map(async (c) => ({ kind: c.kind, key: c.key, bytes: (await Promise.all(c.files.map(get))).filter(Boolean) })));
  } catch {
    return [];
  }
}

// Where a clip really starts (generated effects can open with a little
// silence) and the gain that brings it to LOUDNESS.
function measure(buf) {
  const d = buf.getChannelData(0);
  let start = 0;
  while (start < d.length && Math.abs(d[start]) < 0.01) start++;
  let sum = 0;
  let n = 0;
  for (let i = start; i < d.length; i++) {
    if (Math.abs(d[i]) < 0.003) continue;
    sum += d[i] * d[i];
    n++;
  }
  const rms = n ? Math.sqrt(sum / n) : 0;
  return {
    buf,
    lead: Math.max(0, start / buf.sampleRate - 0.005),
    norm: rms ? Math.min(MAX_BOOST, LOUDNESS / rms) : 1,
  };
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicOn = true;
    this.musicLevel = 0.12;
    this.ambLevels = [0.006, 0.022];
    this.clips = { call: {}, sound: {} };
    this.quietUntil = 0;
    this.clipBytes = fetchClips();
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      this.muted = !!s.muted;
      this.musicOn = s.music !== false;
    } catch {
      /* storage blocked */
    }
    // Open the game with ?mute on the address for no sound or music (handy
    // while working on it). The saved settings stay as they are.
    if (new URLSearchParams(location.search).has('mute')) {
      this.muted = true;
      this.musicOn = false;
    }
    // Let go of the audio session in the background; the next tap takes it back.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.silentLoop?.pause();
    });
  }

  // True until audio is really playing: no context yet, a suspended or
  // (on iOS) interrupted one, or the silent-mode loop stopped.
  get asleep() {
    return !this.ctx || this.ctx.state !== 'running' || !!this.silentLoop?.paused;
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
      // A limiter, so a dunk, a roaring crowd and the announcer at once
      // don't clip.
      const limit = this.ctx.createDynamicsCompressor();
      limit.threshold.value = -8;
      limit.knee.value = 0;
      limit.ratio.value = 20;
      limit.attack.value = 0.003;
      limit.release.value = 0.15;
      limit.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(limit);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // The beds wait for the clips, so the synth versions don't start
      // and then get swapped out a moment later.
      this.decodeClips().then(() => {
        this.startAmbience();
        this.startMusic();
      });
    }
    const resume = () => {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    };
    resume();
    // Starting the loop can interrupt Web Audio on iOS, so resume after it too.
    if (this.silentLoop?.paused) this.silentLoop.play().then(resume, () => {});
  }

  // iPhones in silent mode mute Web Audio unless the page asks for a
  // "playback" audio session, the way a video does. Safari 16.4+ has an API
  // for that, but inside an embedded page (an artifact, an app's web view)
  // iOS can ignore it, so on iPhones and iPads we also loop a silent clip:
  // while an <audio> element plays, iOS lets Web Audio through. The clip is
  // a file next to the others, since an embedded page may not be allowed to
  // play a data URL.
  allowInSilentMode() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {
      /* not allowed here */
    }
    if (!IOS) return;
    const el = document.createElement('audio');
    el.loop = true;
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.addEventListener('error', () => {
      if (!el.src.startsWith('data:')) el.src = silentWav();
    });
    el.src = new URL('silence.wav', CLIPS).href;
    this.silentLoop = el;
  }

  // What the sound is doing, for the #sound check on a phone.
  status() {
    const n = Object.keys(this.clips.sound).length + Object.keys(this.clips.call).length;
    const loop = !this.silentLoop ? 'none' : this.silentLoop.paused ? 'stopped' : 'playing';
    let session = 'n/a';
    try {
      session = navigator.audioSession?.type ?? 'n/a';
    } catch {
      /* not allowed here */
    }
    return `audio ${this.ctx?.state ?? 'not started'} · clips ${n} · silent loop ${loop} · session ${session}${this.muted ? ' · MUTED' : ''}`;
  }

  setMuted(m) {
    this.muted = m;
    this.save();
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    this.save();
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(on ? this.musicLevel : 0, this.ctx.currentTime, 0.2);
  }

  // Quiet the game while menus are up.
  setDucked(d) {
    this.ducked = d;
    if (this.ambGain) this.ambGain.gain.setTargetAtTime(this.ambLevels[d ? 0 : 1], this.ctx.currentTime, 0.3);
  }

  get ok() {
    return this.ctx && !this.muted && !this.ducked && this.ctx.state === 'running';
  }

  // ---- clips ----

  // Resolves once every clip has decoded (or failed to).
  async decodeClips() {
    // The callback form, because older Safari doesn't return a promise.
    const decode = (bytes) => new Promise((done) => this.ctx.decodeAudioData(bytes, (buf) => done(measure(buf)), () => done(null)));
    const all = await this.clipBytes;
    await Promise.all(
      all.map(async ({ kind, key, bytes }) => {
        const takes = (await Promise.all(bytes.map(decode))).filter(Boolean);
        if (takes.length) this.clips[kind][key] = takes;
      }),
    );
  }

  // Plays a random take of a clip. `gain` is on top of the levelling, `rate`
  // pitches it, `dur` cuts it short with a quick fade. Returns the source,
  // or null when the clip isn't loaded or sound is off, so the caller can
  // fall back to the synth.
  play(name, { gain = 1, rate = 1, dur = 0, delay = 0, kind = 'sound' } = {}) {
    const takes = this.clips[kind][name];
    if (!takes || !this.ok) return null;
    const { buf, lead, norm } = takes[Math.floor(Math.random() * takes.length)];
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain * norm;
    src.connect(g).connect(this.master);
    src.start(t, lead);
    if (dur) {
      g.gain.setValueAtTime(gain * norm, t + dur * 0.6);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.stop(t + dur + 0.02);
    }
    return src;
  }

  // The announcer, keyed by the popup or banner text, when he feels like it
  // (see CALL_LINES). Each line cuts off the one before, so a steal into a
  // dunk doesn't turn into a pile-up.
  call(label) {
    if (!this.ok) return;
    let odds = CALL_LINES[label] ?? CALL_ODDS;
    if (odds < 1) {
      if (this.ctx.currentTime < this.quietUntil) return;
      if (label === this.lastCall) odds /= 2;
      if (Math.random() >= odds) return;
    }
    const src = this.play(label, { kind: 'call', gain: 1.5 });
    if (!src) return;
    this.voice?.stop();
    this.voice = src;
    this.lastCall = label;
    this.quietUntil = this.ctx.currentTime + CALL_GAP;
  }

  startAmbience() {
    const c = this.ctx;
    const amb = this.clips.sound.ambience?.[0];
    const src = c.createBufferSource();
    src.loop = true;
    this.ambGain = c.createGain();
    if (amb) {
      // The ambience is made to loop, so it plays whole, lead-in and all.
      src.buffer = amb.buf;
      this.ambLevels = AMBIENCE.map((v) => v * amb.norm);
      src.connect(this.ambGain);
    } else {
      src.buffer = this.noiseBuf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 650;
      f.Q.value = 0.4;
      src.connect(f).connect(this.ambGain);
    }
    this.ambGain.gain.value = this.ambLevels[this.ducked ? 0 : 1];
    this.ambGain.connect(this.master);
    src.start();
  }

  startMusic() {
    const track = this.clips.sound.music?.[0];
    if (track) {
      this.musicLevel = MUSIC;
      this.loopTrack(track);
    } else this.startSequencer();
    this.musicGain.gain.setTargetAtTime(this.musicOn ? this.musicLevel : 0, this.ctx.currentTime, 0.2);
  }

  // The music track on repeat, each pass crossfading into the next.
  loopTrack({ buf, lead, norm }) {
    const fade = 3;
    const len = buf.duration - lead;
    let next = this.ctx.currentTime + 0.05;
    const tick = () => {
      while (next < this.ctx.currentTime + fade + 1) {
        const t = next;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(norm, t + fade);
        g.gain.setValueAtTime(norm, t + len - fade);
        g.gain.linearRampToValueAtTime(0, t + len);
        src.connect(g).connect(this.musicGain);
        src.start(t, lead);
        src.stop(t + len);
        next += len - fade;
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  // ---- synth stand-ins: a tiny look-ahead sequencer, tones and noise ----

  startSequencer() {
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

  // ---- game sounds: the clip, or its synth stand-in ----

  // Animal babble, pitched to the speaker and as long as the text.
  babble(text, base = 420) {
    if (!this.ok) return;
    const letters = text.replace(/[^a-z]/gi, '').length;
    const dur = Math.max(0.35, Math.min(0.9, letters * 0.07));
    if (this.play('babble', { gain: 0.6, rate: (base / 440) * vary(0.05), dur })) return;
    const c = this.ctx;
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

  // Player voices.
  yay() {
    this.play('yay', { gain: 0.55, rate: vary(0.12), delay: 0.15 });
  }

  oof() {
    this.play('oof', { gain: 0.6, rate: vary(0.12) });
  }

  giggle() {
    if (this.play('giggle', { gain: 0.6, rate: vary(0.08) })) return;
    this.babble('hehehe', 600);
  }

  dribble(v = 1) {
    if (this.play('dribble', { gain: 0.5 * v, rate: vary(0.06), dur: 0.3 })) return;
    this.tone({ freq: 150, to: 65, dur: 0.08, gain: 0.3 * v });
    this.noise({ type: 'lowpass', freq: 600, dur: 0.035, gain: 0.1 * v });
  }

  bounce(power) {
    const v = Math.min(1, power / 6);
    if (this.play('dribble', { gain: 0.6 * v + 0.1, rate: vary(0.08), dur: 0.35 })) return;
    this.tone({ freq: 140, to: 60, dur: 0.1, gain: 0.32 * v + 0.05 });
  }

  rim(power = 3) {
    const v = Math.min(1, power / 5) * 0.6 + 0.25;
    if (this.play('rim', { gain: 0.9 * v, rate: vary(0.04) })) return;
    this.tone({ type: 'triangle', freq: 620, to: 560, dur: 0.38, gain: 0.15 * v });
    this.tone({ type: 'triangle', freq: 931, to: 890, dur: 0.28, gain: 0.09 * v });
    this.tone({ type: 'square', freq: 1480, dur: 0.07, gain: 0.035 * v });
  }

  board(power = 3) {
    const v = Math.min(1, power / 5) * 0.7 + 0.3;
    if (this.play('board', { gain: 0.8 * v })) return;
    this.tone({ freq: 220, to: 130, dur: 0.12, gain: 0.24 * v });
    this.noise({ type: 'lowpass', freq: 1200, dur: 0.08, gain: 0.18 * v });
  }

  swish() {
    if (this.play('swish', { gain: 0.9 })) return;
    this.noise({ freq: 5200, to: 2400, q: 0.9, dur: 0.36, attack: 0.05, gain: 0.3 });
    this.tone({ type: 'triangle', freq: 880, dur: 0.12, gain: 0.07, delay: 0.05 });
    this.tone({ type: 'triangle', freq: 1320, dur: 0.18, gain: 0.07, delay: 0.12 });
  }

  dunk() {
    if (!this.play('dunk', { gain: 1.1 })) {
      this.board(6);
      this.rim(6);
      this.tone({ freq: 90, to: 40, dur: 0.32, gain: 0.45 });
    }
    this.cheer(1.2);
  }

  boom() {
    if (this.play('boom', { gain: 1.1 })) return;
    this.noise({ type: 'lowpass', freq: 900, to: 120, dur: 0.9, attack: 0.005, gain: 0.55 });
    this.tone({ freq: 90, to: 30, dur: 0.6, gain: 0.5 });
  }

  release() {
    if (this.play('release', { gain: 0.45 })) return;
    this.noise({ freq: 900, to: 1800, q: 1.2, dur: 0.14, gain: 0.07 });
  }

  hop() {
    if (this.play('hop', { gain: 0.5, rate: vary(0.06) })) return;
    this.tone({ freq: 320, to: 620, dur: 0.12, gain: 0.08 });
  }

  boing() {
    if (this.play('boing', { gain: 0.7 })) return;
    this.tone({ freq: 220, to: 760, dur: 0.22, gain: 0.12 });
  }

  squeak(v = 1) {
    if (this.play('squeak', { gain: 0.5 * v, rate: vary(0.06) })) return;
    this.tone({ freq: 2300 + Math.random() * 500, to: 3200, dur: 0.08, gain: 0.07 * v });
  }

  pass() {
    if (this.play('pass', { gain: 0.55 })) return;
    this.noise({ freq: 1300, to: 700, q: 1.5, dur: 0.12, gain: 0.12 });
  }

  catch() {
    if (this.play('catch', { gain: 0.6 })) return;
    this.tone({ freq: 190, to: 95, dur: 0.06, gain: 0.24 });
  }

  steal() {
    if (this.play('steal', { gain: 0.8 })) return;
    this.tone({ freq: 900, to: 300, dur: 0.09, gain: 0.14 });
    this.tone({ freq: 160, to: 80, dur: 0.07, gain: 0.22, delay: 0.03 });
  }

  // A swipe at the ball that hits nothing.
  whiff() {
    if (this.play('whiff', { gain: 0.5 })) return;
    this.noise({ type: 'bandpass', freq: 1800, to: 600, q: 1.4, dur: 0.12, gain: 0.12 });
  }

  levelUp() {
    if (this.play('level-up', { gain: 0.8 })) return;
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(72 + n), dur: 0.16, gain: 0.09, delay: i * 0.045 }));
    this.tone({ type: 'square', freq: midi(96), dur: 0.3, gain: 0.03, delay: 0.32 });
  }

  block() {
    if (!this.play('block', { gain: 1 })) {
      this.tone({ freq: 160, to: 70, dur: 0.12, gain: 0.4 });
      this.noise({ type: 'lowpass', freq: 900, dur: 0.1, gain: 0.25 });
    }
    this.ooh(0.8);
  }

  // One step of the score count-up; each step a little higher, Balatro style.
  scoreTick(step, kind) {
    const base = kind === 'hand' ? 392 : kind === 'chips' ? 523 : kind === 'mult' ? 659 : 784;
    const rate = Math.min(4, (base / 523) * 2 ** (step / 14));
    if (this.play('count', { gain: 0.45, rate, dur: 0.16 })) {
      if (kind === 'x') this.play('mult-hit', { gain: 0.9 });
      return;
    }
    const f = base * 2 ** (step / 14);
    this.tone({ type: 'square', freq: f, to: f * 1.02, dur: 0.07, gain: 0.05 });
    this.tone({ type: 'triangle', freq: f * 2, dur: 0.09, gain: 0.05, delay: 0.01 });
    if (kind === 'x') this.tone({ freq: 140, to: 70, dur: 0.14, gain: 0.3 });
  }

  coin() {
    if (this.play('coin', { gain: 0.5 })) return;
    this.tone({ type: 'square', freq: 988, dur: 0.06, gain: 0.05 });
    this.tone({ type: 'square', freq: 1319, dur: 0.12, gain: 0.05, delay: 0.06 });
  }

  reelTick() {
    if (this.play('reel-tick', { gain: 0.3, rate: vary(0.05), dur: 0.08 })) return;
    this.noise({ type: 'highpass', freq: 3500, dur: 0.018, gain: 0.05 });
  }

  reelStop() {
    if (this.play('reel-stop', { gain: 0.6 })) return;
    this.tone({ type: 'square', freq: 260, to: 130, dur: 0.06, gain: 0.06 });
    this.noise({ type: 'lowpass', freq: 900, dur: 0.04, gain: 0.12 });
  }

  slotWin() {
    if (this.play('slot-win', { gain: 0.7 })) return;
    [0, 4, 7, 12].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(72 + n), dur: 0.14, gain: 0.1, delay: i * 0.06 }));
  }

  slotLose() {
    if (this.play('slot-lose', { gain: 0.6 })) return;
    [0, -1, -2, -6].forEach((n, i) => this.tone({ type: 'sawtooth', freq: midi(60 + n), dur: 0.2, gain: 0.04, delay: i * 0.13 }));
  }

  sting() {
    if (this.play('sting', { gain: 0.7 })) return;
    [0, 4, 7, 12, 16].forEach((n, i) => this.tone({ type: 'square', freq: midi(67 + n), dur: 0.1, gain: 0.05, delay: i * 0.05 }));
  }

  fireOn() {
    if (!this.play('fire-on', { gain: 0.9 })) this.noise({ freq: 400, to: 3000, q: 0.8, dur: 0.7, attack: 0.2, gain: 0.25 });
    this.sting();
  }

  whistleUp() {
    if (this.play('slide-up', { gain: 0.55 })) return;
    this.tone({ freq: 500, to: 1900, dur: 0.9, gain: 0.07 });
  }

  whistleDown() {
    if (this.play('slide-down', { gain: 0.55 })) return;
    this.tone({ freq: 1900, to: 420, dur: 1.0, gain: 0.07 });
  }

  clear() {
    if (this.play('clear', { gain: 0.5 })) return;
    this.tone({ freq: 880, dur: 0.07, gain: 0.06 });
  }

  deny() {
    if (this.play('deny', { gain: 0.5 })) return;
    this.tone({ type: 'square', freq: 180, dur: 0.12, gain: 0.05 });
  }

  click() {
    if (this.play('click', { gain: 0.5 })) return;
    this.tone({ freq: 900, to: 600, dur: 0.05, gain: 0.07 });
  }

  whistle() {
    if (this.play('whistle', { gain: 0.6 })) return;
    this.tone({ freq: 2950, to: 2800, dur: 0.32, gain: 0.08 });
    this.tone({ freq: 3010, to: 2860, dur: 0.32, gain: 0.05 });
  }

  buzzer() {
    if (this.play('buzzer', { gain: 0.6 })) return;
    this.tone({ type: 'sawtooth', freq: 196, dur: 0.7, gain: 0.06, attack: 0.02 });
    this.tone({ type: 'square', freq: 199, dur: 0.7, gain: 0.04, attack: 0.02 });
  }

  cheer(level = 1) {
    const v = Math.min(1.3, level);
    if (this.play(level >= 1 ? 'cheer-big' : 'cheer', { gain: 0.55 * v })) return;
    this.noise({ freq: 1100, q: 0.5, dur: 1.6 * v + 0.4, attack: 0.18, gain: 0.2 * v });
    this.noise({ freq: 2400, q: 0.7, dur: 1.2 * v + 0.3, attack: 0.1, gain: 0.09 * v });
  }

  ooh(level = 1) {
    if (this.play('ooh', { gain: 0.6 * level })) return;
    this.noise({ freq: 520, to: 380, q: 3, dur: 0.9, attack: 0.15, gain: 0.28 * level });
    this.noise({ freq: 900, to: 650, q: 4, dur: 0.8, attack: 0.15, gain: 0.11 * level });
  }

  groan(level = 1) {
    if (this.play('groan', { gain: 0.5 * level })) return;
    this.noise({ freq: 420, to: 260, q: 2, dur: 0.9, attack: 0.2, gain: 0.16 * level });
  }
}
