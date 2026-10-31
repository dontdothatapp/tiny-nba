import { SLOT, clamp } from './config.js';
import { iconURL } from './icons.js';
import { symbolValue, wantedNext } from './scoring.js';

export { iconURL };

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// The small value tag on a reel symbol, with the shooter's bonuses in: chips
// blue and mult red like the count under the reels, a bell's +1 for the
// level bar gold, and WILD on the wilds.
function tagHTML(sym, charms) {
  const v = symbolValue(sym, charms);
  let parts = '';
  if (v.chips) parts += `<b class="c">+${fmt(v.chips)}</b>`;
  if (v.mult) parts += `<b class="m">+${fmt(v.mult)}</b>`;
  if (v.xmult !== 1) parts += `<b class="m">×${v.xmult === 0.5 ? '½' : fmt(v.xmult)}</b>`;
  if (sym === 'bell') parts += '<b class="l">+1</b>';
  const wild = sym === 'flame' || sym === 'leaf' ? '<i class="wild">WILD</i>' : '';
  return `<span class="vt">${wild}${parts}</span>`;
}

// The slot machine over the shooter's head. Phase 1: three reels, stopped one
// by one. Phase 2: the shot's maths counted up step by step, Balatro style.
export class SlotMachine {
  constructor(parent, audio) {
    this.audio = audio;
    this.el = document.createElement('div');
    this.el.className = 'slot';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="slot-head"><span class="slot-title"></span><span class="slot-need">NEED <b></b></span></div>
      <div class="slot-window">
        <div class="reel"><div class="strip"></div></div>
        <div class="reel"><div class="strip"></div></div>
        <div class="reel"><div class="strip"></div></div>
        <div class="slot-line"></div>
        <div class="slot-hand"></div>
      </div>
      <div class="slot-calc"><span class="chips">0</span><i>×</i><span class="mult">0</span></div>
      <div class="slot-bar"><div class="fill"></div><div class="mark"></div><span class="power"></span></div>
      <div class="slot-hint"></div>`;
    parent.appendChild(this.el);
    const q = (s) => this.el.querySelector(s);
    this.titleEl = q('.slot-title');
    this.needEl = q('.slot-need b');
    this.hintEl = q('.slot-hint');
    this.handEl = q('.slot-hand');
    this.chipsEl = q('.chips');
    this.multEl = q('.mult');
    this.fillEl = q('.fill');
    this.powerEl = q('.power');
    this.reelEls = [...this.el.querySelectorAll('.reel')];
    this.open_ = false;
  }

  get isOpen() {
    return this.open_;
  }

  // opts: { mode: 'shoot' | 'jinx', title, need, hint, strips, speeds, slip,
  //   preset: [sym|null x3] (reels the CPU stops), aiSlip, charms (the
  //   shooter's bonuses, for the value tags),
  //   score(syms) -> result from scoreShot, onCharm(charm, step), onDone(syms, result) }
  open(opts) {
    this.opts = opts;
    this.open_ = true;
    // One symbol's height in px, from the CSS (it changes with screen size).
    this.cell = parseFloat(getComputedStyle(this.el).getPropertyValue('--cell')) || 60;
    this.seq = null;
    this.doneT = -1;
    this.activeT = 0;
    this.t = 0;
    const tags = {};
    this.reels = opts.strips.map((strip, i) => {
      const el = this.reelEls[i];
      const stripEl = el.querySelector('.strip');
      stripEl.innerHTML = '';
      for (let k = 0; k < strip.length * 3; k++) {
        const sym = strip[k % strip.length];
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.backgroundImage = `url(${iconURL(sym)})`;
        if (!tags[sym]) tags[sym] = tagHTML(sym, opts.charms);
        cell.innerHTML = tags[sym];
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
    // Momentum lowers the NEED: show the old one struck out (numbers only).
    this.needEl.innerHTML = opts.needFrom > opts.need ? `<s>${opts.needFrom}</s> ${opts.need}` : opts.need;
    this.hintEl.textContent = opts.hint;
    this.handEl.textContent = '';
    this.handEl.className = 'slot-hand';
    this.chips = 0;
    this.mult = 0;
    this.shownPower = 0;
    this.chipsEl.textContent = '0';
    this.multEl.textContent = '0';
    this.fillEl.style.width = '0%';
    this.fillEl.className = 'fill';
    this.powerEl.textContent = '';
    this.el.classList.toggle('jinx', opts.mode === 'jinx');
    this.el.classList.remove('win', 'lose', 'counting');
    for (const f of this.el.querySelectorAll('.float')) f.remove();
    this.el.hidden = false;
    this.markActive();
  }

  close() {
    this.open_ = false;
    this.seq = null;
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

  // What a stopping reel would like to slip onto, for the shooter.
  wanted(i) {
    return wantedNext(this.reels.slice(0, i).map((r) => r.result));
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

  // The player pressed the button: stop their reel, or hurry the count.
  press() {
    if (this.seq) {
      this.seq.fast = true;
      return;
    }
    const reel = this.activeReel();
    if (!reel) return;
    const i = this.reels.indexOf(reel);
    if (this.opts.mode === 'jinx') {
      const first = [this.reels[0].result, this.reels[1].result].find((s) => s !== 'flame' && s !== 'leaf');
      this.stopReel(reel, { aiSlipAgainst: first });
    } else {
      this.stopReel(reel, { slip: this.opts.slip, want: this.wanted(i) });
    }
  }

  float(text, cls, reel = 1) {
    const f = document.createElement('div');
    f.className = `float ${cls}`;
    f.textContent = text;
    const r = this.reelEls[reel];
    f.style.left = `${r.offsetLeft + r.offsetWidth / 2}px`;
    this.el.querySelector('.slot-window').appendChild(f);
    setTimeout(() => f.remove(), 900);
  }

  setCalc(chips, mult) {
    const bump = (el, v) => {
      el.textContent = fmt(v);
      el.classList.remove('num-pop');
      void el.offsetWidth;
      el.classList.add('num-pop');
    };
    if (chips !== this.chips) bump(this.chipsEl, chips);
    if (mult !== this.mult) bump(this.multEl, mult);
    this.chips = chips;
    this.mult = mult;
  }

  setPower(power, need) {
    this.shownPower = power;
    this.powerEl.textContent = `${power} / ${need}`;
    this.fillEl.style.width = `${(clamp(power / need, 0, 2) / 2) * 100}%`;
    this.fillEl.classList.toggle('over', power >= need);
  }

  // Phase 1: each time a reel lands, count up the reels stopped so far, so
  // you can see what the next one needs. The bar is striped until the real
  // count, which recounts chips x mult and slides the bar on from here.
  preview() {
    const syms = [];
    for (const r of this.reels) {
      if (r.state !== 'done') break;
      syms.push(r.result);
    }
    if (!syms.length || syms.length === this.reels.length) return;
    const res = this.opts.score(syms);
    this.setCalc(res.chips, res.mult);
    this.setPower(res.power, res.need);
    this.fillEl.classList.add('preview');
  }

  startScoring() {
    const syms = this.reels.map((r) => r.result);
    const result = this.opts.score(syms);
    this.seq = { syms, result, i: -1, t: 0, fast: false, n: 0, final: null };
    this.el.classList.add('counting');
    this.hintEl.textContent = '';
    for (const r of this.reels) r.el.classList.remove('active');
  }

  // Run one step of the count-up; returns how long it holds.
  runStep(st) {
    const s = this.seq;
    s.n++;
    const pitch = Math.min(s.n, 14);
    if (st.kind === 'hand') {
      this.handEl.textContent = st.label;
      this.handEl.className = `slot-hand show${st.label === 'HIGH ROLL' ? ' meh' : ''}`;
      st.match.forEach((i) => this.reels[i].el.classList.add('hit'));
      this.setCalc(st.chips, st.mult);
      this.audio.scoreTick(pitch, 'hand');
      return 0.34;
    }
    if (st.kind === 'final') {
      s.final = { t: 0, from: this.shownPower, ...st };
      this.fillEl.classList.remove('preview');
      return 0;
    }
    let chips = this.chips + (st.chips || 0);
    let mult = this.mult + (st.mult || 0);
    if (st.xmult) mult = Math.round(mult * st.xmult * 10) / 10;
    this.setCalc(chips, mult);
    const reel = st.kind === 'reel' ? st.reel : 1;
    if (st.kind === 'reel') {
      const el = this.reels[st.reel].el;
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
    } else {
      this.opts.onCharm?.(st.charm, st);
      this.float(st.charm.def.name, 'n', 1);
    }
    const parts = [];
    if (st.chips) parts.push([`+${st.chips}`, 'c']);
    if (st.mult) parts.push([`+${fmt(st.mult)} mult`, 'm']);
    if (st.xmult) parts.push([`×${fmt(st.xmult)}`, 'x']);
    parts.forEach(([t, c], k) => setTimeout(() => this.float(t, c, reel), k * 70));
    this.audio.scoreTick(pitch, st.xmult ? 'x' : st.mult ? 'mult' : 'chips');
    return Math.max(0.1, 0.24 - s.n * 0.012);
  }

  // avoid: the on-screen buttons' rect on touch screens, kept clear.
  update(dt, anchor, vw, vh, below = false, avoid = null) {
    if (!this.open_) return;
    this.t += dt;
    this.activeT += dt;
    let landed = false;
    for (const [i, r] of this.reels.entries()) {
      if (r.state === 'spin') {
        r.p -= r.speed * dt;
        const tick = Math.floor(r.p);
        if (tick !== r.lastTick) {
          r.lastTick = tick;
          if (r === this.activeReel()) this.audio.reelTick();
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
          landed = true;
        }
      }
      const pm = ((r.p % r.L) + r.L) % r.L;
      r.stripEl.style.transform = `translateY(${((1 - r.L - pm) * this.cell).toFixed(1)}px)`;
    }
    const active = this.activeReel();
    if (active && this.activeT > SLOT.autoStop) this.stopReel(active, {});
    if (landed && !this.seq) this.preview();
    if (!this.seq && this.reels.every((r) => r.state === 'done')) this.startScoring();

    const s = this.seq;
    if (s && this.doneT < 0) {
      const sdt = dt * (s.fast ? 4 : 1);
      if (s.final) {
        const f = s.final;
        f.t += sdt;
        const k = clamp(f.t / 0.45, 0, 1);
        this.setPower(Math.round(f.from + (f.power - f.from) * k * (2 - k)), f.need);
        if (k >= 1) this.finish(f);
      } else {
        s.t -= sdt;
        while (s.t <= 0 && !s.final) s.t += this.runStep(s.result.steps[++s.i]);
      }
    }
    if (this.doneT >= 0) {
      this.doneT += dt * (s.fast ? 2 : 1);
      if (this.doneT > 0.65) {
        const cb = this.opts.onDone;
        this.close();
        cb(s.syms, s.result);
        return;
      }
    }

    // Float above the shooter (or under them in portrait), kept on screen
    // and clear of the touch buttons.
    const w = this.el.offsetWidth || 280;
    const h = this.el.offsetHeight || 340;
    let maxX = vw - w - 8;
    let maxY = vh - h - 8;
    if (avoid) {
      if (below) maxY = Math.min(maxY, avoid.top - h - 8);
      else maxX = Math.min(maxX, avoid.left - w - 8);
    }
    const x = clamp(anchor.x - w / 2, 8, Math.max(8, maxX));
    let y = anchor.headY - h - 12;
    if (below && anchor.footY + 20 + h < maxY) y = anchor.footY + 20;
    y = clamp(y, 70, Math.max(70, maxY));
    this.el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }

  finish(f) {
    this.doneT = 0;
    const jinx = this.opts.mode === 'jinx';
    const good = jinx ? !f.made : f.made;
    this.el.classList.add(good ? 'win' : 'lose');
    let label;
    if (f.special === 'kaboom') label = 'KABOOM!';
    else if (f.special === 'moonshot') label = 'MOONSHOT!';
    else if (f.special === 'jackpot') label = 'JACKPOT!';
    else if (f.special === 'fireworks') label = 'FIREWORKS!';
    else if (jinx) label = f.made ? 'NICE TRY' : 'JINXED!';
    else label = f.made ? (f.power >= f.need * 3 ? 'OVERKILL!' : 'IN!') : 'SHORT';
    this.handEl.textContent = f.bonus ? `${label} +${f.bonus}` : label;
    this.handEl.className = `slot-hand show stamp ${good ? 'good' : 'bad'}`;
    if (good) this.audio.slotWin();
    else this.audio.slotLose();
    if (f.power >= f.need * 3 && f.made) this.audio.fireOn();
  }
}
