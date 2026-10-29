import { SLOT, clamp } from './config.js';
import { pixelCanvas } from './voxel.js';

// Three reels of pixel icons. Three of a kind scores; bombs blow the ball up.
export const OUTCOMES = {
  bucket: { label: 'BUCKET!', make: true },
  moonshot: { label: 'MOONSHOT!', make: true, bonus: 1 },
  jackpot: { label: 'JACKPOT!', make: true },
  boom: { label: 'KABOOM!', make: false },
  brick: { label: 'BRICK', make: false },
};

export function evaluate(syms) {
  if (syms.filter((s) => s === 'bomb').length >= 2) return 'boom';
  const core = syms.filter((s) => s !== 'flame'); // flames are wild
  if (!core.length) return 'jackpot';
  const first = core[0];
  if (first !== 'bomb' && core.every((s) => s === first)) {
    return first === 'ball' ? 'bucket' : first === 'star' ? 'moonshot' : 'jackpot';
  }
  return 'brick';
}

export function shuffledStrip(counts) {
  const strip = [];
  for (const [sym, n] of Object.entries(counts)) for (let i = 0; i < n; i++) strip.push(sym);
  for (let i = strip.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [strip[i], strip[j]] = [strip[j], strip[i]];
  }
  return strip;
}

// ------------------------------------------------------------ pixel icons --

const MAPS = {
  star: [
    '.....YY.....',
    '.....YY.....',
    '....YWYY....',
    'YYYYYWYYYYYY',
    '.YYYYYYYYYO.',
    '..YYYYYYYO..',
    '...YYYYYY...',
    '...YYYYYYO..',
    '..YYYO.YYYO.',
    '..YYO...YYO.',
    '.YYO.....YO.',
    '............',
  ],
  bell: [
    '.....BB.....',
    '....BYYB....',
    '...BYYYYB...',
    '..BYYWYYYB..',
    '..BYWYYYYB..',
    '..BYYYYYYB..',
    '.BYYYYYYYYB.',
    '.BYYYYYYYOB.',
    'BYYYYYYYYYOB',
    'BBBBBBBBBBBB',
    '....BOOB....',
    '.....BB.....',
  ],
  bomb: [
    '........FS..',
    '.......F.SS.',
    '......F..S..',
    '....DDDD....',
    '..DDDDDDDD..',
    '.DDWDDDDDDD.',
    '.DWDDDDDDDD.',
    '.DDDDDDDDDD.',
    '.DDDDDDDDDD.',
    '..DDDDDDDD..',
    '...DDDDDD...',
    '............',
  ],
  flame: [
    '.....R......',
    '....RR......',
    '....RYR..R..',
    '...RYYR.RR..',
    '..RYYYYRRR..',
    '..RYYWYYYR..',
    '.RYYWWWYYR..',
    '.RYWWWWWYYR.',
    '.RYWWWWWWYR.',
    '.RYYWWWWYYR.',
    '..RYYYYYYR..',
    '...RRRRRR...',
  ],
};
const COLORS = {
  Y: '#ffd23f',
  W: '#fff3b0',
  O: '#e0a000',
  B: '#a86b00',
  D: '#2b2230',
  F: '#a0784a',
  S: '#ffb02e',
  R: '#ff5a2e',
};

const iconCache = {};
export function iconURL(sym) {
  if (iconCache[sym]) return iconCache[sym];
  const c = pixelCanvas(12, 12, ({ px }) => {
    if (sym === 'ball') {
      for (let y = 0; y < 12; y++) {
        for (let x = 0; x < 12; x++) {
          const d = Math.hypot(x - 5.5, y - 5.5);
          if (d > 5.6) continue;
          let col = d > 4.7 ? '#8a3d10' : '#f28a2e';
          if (d <= 4.7 && (Math.abs(x - 5.5) < 0.6 || Math.abs(y - 5.5) < 0.6 || Math.abs(d - 3.6) < 0.45)) col = '#6b2c0c';
          if (x === 3 && y === 3) col = '#ffc27a';
          px(x, y, col);
        }
      }
      return;
    }
    MAPS[sym].forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && px(x, y, COLORS[ch])));
  });
  iconCache[sym] = c.toDataURL();
  return iconCache[sym];
}

// -------------------------------------------------------------- machine ---

const CELL = 40;

export class SlotMachine {
  constructor(parent, audio) {
    this.audio = audio;
    this.el = document.createElement('div');
    this.el.className = 'slot';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="slot-title"></div>
      <div class="slot-window">
        <div class="reel"><div class="strip"></div></div>
        <div class="reel"><div class="strip"></div></div>
        <div class="reel"><div class="strip"></div></div>
        <div class="slot-line"></div>
      </div>
      <div class="slot-hint"></div>`;
    parent.appendChild(this.el);
    this.titleEl = this.el.querySelector('.slot-title');
    this.hintEl = this.el.querySelector('.slot-hint');
    this.reelEls = [...this.el.querySelectorAll('.reel')];
    this.open_ = false;
  }

  get isOpen() {
    return this.open_;
  }

  // opts: { mode: 'shoot' | 'jinx', title, hint, strips, speeds, slip,
  //         preset: [sym|null x3] (reels the CPU stops), aiSlip, onDone }
  open(opts) {
    this.opts = opts;
    this.open_ = true;
    this.doneT = -1;
    this.result = null;
    this.activeT = 0;
    this.reels = opts.strips.map((strip, i) => {
      const el = this.reelEls[i];
      const stripEl = el.querySelector('.strip');
      stripEl.innerHTML = '';
      for (let k = 0; k < strip.length * 3; k++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.backgroundImage = `url(${iconURL(strip[k % strip.length])})`;
        stripEl.appendChild(cell);
      }
      el.className = 'reel';
      return {
        strip,
        L: strip.length,
        p: Math.random() * strip.length,
        speed: opts.speeds[i],
        state: 'spin',
        preset: opts.preset?.[i] ?? null,
        presetAt: 0.3 + i * 0.28,
        el,
        stripEl,
        lastTick: 0,
      };
    });
    this.titleEl.textContent = opts.title;
    this.hintEl.textContent = opts.hint;
    this.el.classList.toggle('jinx', opts.mode === 'jinx');
    this.el.classList.remove('win', 'lose', 'closing');
    this.el.hidden = false;
    this.t = 0;
    this.markActive();
  }

  close() {
    this.open_ = false;
    this.el.hidden = true;
  }

  sym(reel, idx) {
    return reel.strip[((idx % reel.L) + reel.L) % reel.L];
  }

  // The reel the player stops next: the first one still spinning, unless
  // that one belongs to the CPU.
  activeReel() {
    const r = this.reels?.find((q) => q.state === 'spin');
    return r && !r.preset ? r : null;
  }

  markActive() {
    const a = this.activeReel();
    for (const r of this.reels) r.el.classList.toggle('active', r === a);
    this.activeT = 0;
  }

  // The symbol a stopping reel would like to slip onto, for the shooter.
  wanted(i) {
    const done = this.reels.slice(0, i).filter((r) => r.state !== 'spin').map((r) => r.result);
    const core = done.filter((s) => s !== 'flame' && s !== 'bomb');
    if (core.length) return [core[0], 'flame'];
    return ['ball', 'star', 'bell', 'flame'];
  }

  stopReel(reel, { slip = 0, want = null, aiSlipAgainst = null, exact = null } = {}) {
    let target = Math.floor(reel.p);
    if (exact) {
      // Roll a little further and land on the preset symbol.
      target -= 2;
      for (let k = 0; k < reel.L && this.sym(reel, target) !== exact; k++) target--;
    } else if (want) {
      for (let k = 0; k <= slip; k++) {
        if (want.includes(this.sym(reel, target - k))) {
          target -= k;
          break;
        }
      }
    }
    if (aiSlipAgainst && this.sym(reel, target) !== aiSlipAgainst && Math.random() < this.opts.aiSlip) {
      if (this.sym(reel, target - 1) === aiSlipAgainst) target -= 1;
    }
    reel.state = 'settle';
    reel.from = reel.p;
    reel.to = target;
    reel.t = 0;
    reel.result = this.sym(reel, target);
    reel.el.classList.add('stopped');
    this.audio.reelStop();
    this.markActive();
  }

  // The player pressed the button: stop the reel they control.
  press() {
    const reel = this.activeReel();
    if (!reel) return;
    const i = this.reels.indexOf(reel);
    if (this.opts.mode === 'jinx') {
      const first = this.reels[0].result === 'flame' ? this.reels[1].result : this.reels[0].result;
      this.stopReel(reel, { aiSlipAgainst: first });
    } else {
      this.stopReel(reel, { slip: this.opts.slip, want: this.wanted(i) });
    }
  }

  // anchor: screen positions of the shooter's head and feet. In portrait the
  // machine sits under the shooter so it never hides the hoop.
  update(dt, anchor, vw, vh, below = false) {
    if (!this.open_) return;
    this.t += dt;
    this.activeT += dt;
    for (const [i, r] of this.reels.entries()) {
      if (r.state === 'spin') {
        r.p -= r.speed * dt;
        const tick = Math.floor(r.p);
        if (tick !== r.lastTick) {
          r.lastTick = tick;
          if (i === this.reels.indexOf(this.activeReel())) this.audio.reelTick();
        }
        if (r.preset && this.t > r.presetAt && this.reels.slice(0, i).every((q) => q.state !== 'spin')) {
          this.stopReel(r, { exact: r.preset });
        }
      } else if (r.state === 'settle') {
        r.t += dt;
        const k = clamp(r.t / 0.18, 0, 1);
        // Ease out with a small overshoot, like a reel clunking into place.
        const e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
        r.p = r.from + (r.to - r.from) * e;
        if (k >= 1) {
          r.p = r.to;
          r.state = 'done';
        }
      }
      const pm = ((r.p % r.L) + r.L) % r.L;
      r.stripEl.style.transform = `translateY(${((1 - r.L - pm) * CELL).toFixed(1)}px)`;
    }
    const active = this.activeReel();
    if (active && this.activeT > SLOT.autoStop) {
      // Too slow: the reel stops wherever it is.
      this.stopReel(active, {});
    }
    if (this.doneT < 0 && this.reels.every((r) => r.state === 'done')) {
      this.doneT = 0;
      const syms = this.reels.map((r) => r.result);
      const outcome = evaluate(syms);
      this.result = { syms, outcome };
      const made = OUTCOMES[outcome].make;
      const good = this.opts.mode === 'jinx' ? !made : made;
      this.el.classList.add(good ? 'win' : 'lose');
      this.titleEl.textContent = this.opts.mode === 'jinx' ? (made ? 'NICE TRY' : 'JINXED!') : OUTCOMES[outcome].label;
      this.hintEl.textContent = '';
      if (good) this.audio.slotWin();
      else this.audio.slotLose();
    }
    if (this.doneT >= 0) {
      this.doneT += dt;
      if (this.doneT > 0.55) {
        const res = this.result;
        const cb = this.opts.onDone;
        this.close();
        cb(res.syms, res.outcome);
        return;
      }
    }
    const w = this.el.offsetWidth || 180;
    const h = this.el.offsetHeight || 120;
    const x = clamp(anchor.x - w / 2, 8, vw - w - 8);
    let y = anchor.headY - h - 10;
    if (below && anchor.footY + 24 + h < vh - 210) y = anchor.footY + 24;
    y = clamp(y, 70, vh - h - 8);
    this.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }
}
