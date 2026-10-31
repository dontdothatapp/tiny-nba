// Shot maths, Balatro style: the reels make a hand, the hand and each symbol
// add chips and mult, bonuses join in, and chips x mult has to beat the
// shot's NEED. Pure functions: no DOM, no three.js.

import { flagOf } from './charms.js';
import { MOMENTUM } from './config.js';

export const SYMBOLS = {
  ball: { chips: 12 },
  star: { mult: 2 },
  bell: { chips: 4 },
  bomb: { xmult: 0.5 },
  flame: { chips: 10, xmult: 1.5 }, // wild, only while on fire
  leaf: { chips: 6, mult: 1 }, // wild, from the Lucky Clover bonus
};
const WILD = new Set(['flame', 'leaf']);

export const HANDS = {
  triple: { label: 'TRIPLE', chips: 20, mult: 4, up: { chips: 10, mult: 2 } },
  pair: { label: 'PAIR', chips: 10, mult: 2, up: { chips: 5, mult: 1 } },
  high: { label: 'HIGH ROLL', chips: 5, mult: 1, up: { chips: 5, mult: 1 } },
};

export const BASE_STRIP = { ball: 5, star: 2, bell: 3, bomb: 2 };

// Momentum's count-up line: named and drawn like a bonus.
const MOMENTUM_DEF = { id: 'momentum', name: 'Momentum', icon: 'sparkle' };

// Which hand three symbols make. Wilds join the biggest group; bombs never
// pair up.
export function handOf(syms) {
  const counts = {};
  let wilds = 0;
  for (const s of syms) {
    if (WILD.has(s)) wilds++;
    else if (s !== 'bomb') counts[s] = (counts[s] || 0) + 1;
  }
  let sym = null;
  let n = 0;
  for (const [s, c] of Object.entries(counts)) {
    // Ties go to the more valuable symbol.
    if (c > n || (c === n && s === 'star')) {
      sym = s;
      n = c;
    }
  }
  n += wilds;
  if (!sym && wilds) sym = 'wild';
  const hand = n >= 3 ? 'triple' : n >= 2 ? 'pair' : 'high';
  const match = hand === 'high' ? [] : syms.map((s, i) => (s === sym || WILD.has(s) ? i : -1)).filter((i) => i >= 0);
  return { hand, sym, match };
}

// ctx: { charms: [{ def, level }], need, two, behind, makes }
export function scoreShot(syms, ctx) {
  const charms = ctx.charms || [];
  const flag = (f) => charms.reduce((v, c) => flagOf(c, f) ?? v, undefined);
  const hand = handOf(syms);
  let chips = HANDS[hand.hand].chips;
  let mult = HANDS[hand.hand].mult;
  const steps = [{ kind: 'hand', label: HANDS[hand.hand].label, chips, mult, match: hand.match }];
  const apply = (d) => {
    chips += d.chips || 0;
    mult += d.mult || 0;
    if (d.xmult) mult *= d.xmult;
  };
  const bombMult = flag('bombMult');
  const fireworks = bombMult !== undefined;
  const info = { ...ctx, syms, hand };
  syms.forEach((s, i) => {
    const d = s === 'bomb' && fireworks ? { mult: bombMult } : { ...SYMBOLS[s] };
    apply(d);
    steps.push({ kind: 'reel', reel: i, sym: s, ...d });
    for (const c of charms) {
      const e = c.def.symbol?.(s, info, c.level);
      if (!e) continue;
      apply(e);
      steps.push({ kind: 'charm', charm: c, ...e });
    }
  });
  for (const c of charms) {
    const e = c.def.score?.(info, c.level);
    if (!e) continue;
    apply(e);
    steps.push({ kind: 'charm', charm: c, ...e });
  }
  // Momentum comes last, shaped like a bonus so the count-up names it.
  if (ctx.momentum) {
    const e = { xmult: MOMENTUM.xmult[ctx.momentum] };
    apply(e);
    steps.push({ kind: 'charm', charm: { def: MOMENTUM_DEF, level: ctx.momentum }, ...e });
  }
  mult = Math.round(mult * 10) / 10;
  const power = Math.floor(chips * mult);
  const bombs = syms.filter((s) => s === 'bomb').length;
  let special = null;
  if (bombs >= 2) special = fireworks ? 'fireworks' : 'kaboom';
  else if (hand.hand === 'triple' && hand.sym === 'star') special = 'moonshot';
  else if (hand.hand === 'triple' && hand.sym === 'bell') special = 'jackpot';
  // Special triples always go in; a kaboom never does (unless Fireworks).
  const made = special !== 'kaboom' && (special !== null || power >= ctx.need);
  let bonus = 0;
  if (made && special === 'moonshot') bonus++;
  const overkill = flag('overkill');
  if (made && overkill && power >= ctx.need * overkill) bonus++;
  steps.push({ kind: 'final', power, need: ctx.need, made, special, bonus });
  return { steps, chips, mult, power, need: ctx.need, made, hand, special, bonus, bells: syms.filter((s) => s === 'bell').length };
}

// What a shot from here needs: longer and more contested shots need more.
export function needFor({ d, two, contest, hoop = 1 }) {
  const base = d < 4.5 ? 75 : !two ? 100 : d < 8.5 ? 140 : 200;
  const v = base * (1 + 0.9 * contest) * (hoop > 1 ? 0.6 : 1);
  return Math.max(5, Math.round(v / 5) * 5);
}

// Momentum stacks lower the NEED a little more each.
export function momentumNeed(need, stacks = 0) {
  if (!stacks) return need;
  return Math.max(5, Math.round((need * MOMENTUM.need[stacks]) / 5) * 5);
}

export function stripCounts(charms = [], { fire = false } = {}) {
  const c = { ...BASE_STRIP };
  for (const ch of charms) ch.def.strip?.(c, ch.level);
  if (fire) {
    c.flame = 2;
    c.bomb = Math.max(1, c.bomb - 1);
    c.bell = Math.max(1, c.bell - 1);
  }
  return c;
}

export function shuffledStrip(counts, rnd = Math.random) {
  const strip = [];
  for (const [sym, n] of Object.entries(counts)) for (let i = 0; i < n; i++) strip.push(sym);
  for (let i = strip.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [strip[i], strip[j]] = [strip[j], strip[i]];
  }
  return strip;
}

// How the CPU stops its reels: it aims for a triple of what its first reel
// lands, and hits what it aims for with probability `skill`.
export function aiReels(skill, counts, rnd = Math.random) {
  const pool = shuffledStrip(counts, rnd);
  const pickAny = () => pool[Math.floor(rnd() * pool.length)];
  const first = rnd() < skill ? (rnd() < 0.3 && counts.star ? 'star' : 'ball') : pickAny();
  const want = first === 'bomb' || first === 'bell' ? 'ball' : first;
  const syms = [first];
  for (let i = 1; i < 3; i++) syms.push(rnd() < skill ? (counts[want] ? want : 'ball') : pickAny());
  return syms;
}

// ---- rating symbols and bonuses (value tags on the reels, level-up cards)

// What one landed symbol adds with the team's bonuses: the same sums
// scoreShot makes for it. { chips, mult, xmult }
export function symbolValue(sym, charms = []) {
  const bombMult = charms.reduce((v, c) => flagOf(c, 'bombMult') ?? v, undefined);
  const v = { chips: 0, mult: 0, xmult: 1 };
  const add = (d) => {
    if (!d) return;
    v.chips += d.chips || 0;
    v.mult += d.mult || 0;
    if (d.xmult) v.xmult *= d.xmult;
  };
  add(sym === 'bomb' && bombMult !== undefined ? { mult: bombMult } : SYMBOLS[sym]);
  for (const c of charms) add(c.def.symbol?.(sym, { charms, syms: [sym] }, c.level));
  return v;
}

// What the shooter's next reel slips towards, given the reels stopped so
// far: more of the first ball or star, or a wild.
export function wantedNext(done) {
  const core = done.find((s) => s !== 'flame' && s !== 'leaf' && s !== 'bomb' && s !== 'bell');
  if (core) return [core, 'flame', 'leaf'];
  return ['ball', 'star', 'flame', 'leaf'];
}

// How a person stops one reel, roughly: at a random cell, then the reel
// slips up to `slip` cells on to the first symbol it wants (the way
// SlotMachine.stopReel() does). On a shuffled strip the cells from the stop
// on are a random draw, so the odds come out exact: the first wanted symbol
// in those slip + 1 cells if there is one, else whatever it stopped on.
function reelOdds(counts, want, slip) {
  const L = Object.values(counts).reduce((a, n) => a + n, 0);
  const nWant = want.reduce((a, s) => a + (counts[s] || 0), 0);
  let none = 1;
  for (let k = 0; k <= slip; k++) none *= Math.max(0, L - nWant - k) / (L - k);
  const out = [];
  for (const [s, n] of Object.entries(counts)) {
    if (n > 0) out.push([s, want.includes(s) ? ((1 - none) * n) / nWant : (none * n) / (L - nWant)]);
  }
  return out;
}

// A shot's chance to go in, and to earn a bonus point, with the stops above.
// It walks every way the three reels can land (a few hundred), so it's the
// limit of a Monte Carlo: no noise, and well under a millisecond.
export function shotOdds(counts, ctx, slip) {
  let made = 0;
  let extra = 0;
  const walk = (syms, p) => {
    if (syms.length === 3) {
      const r = scoreShot(syms, ctx);
      if (r.made) made += p;
      if (r.bonus) extra += p;
      return;
    }
    for (const [s, q] of reelOdds(counts, wantedNext(syms), slip)) walk([...syms, s], p * q);
  };
  walk([], 1);
  return { made, extra };
}

// Shots a level-up card rates a bonus on, easiest first.
const RATE_SHOTS = [
  { name: 'Open 1-pointer', d: 6, two: false, contest: 0 },
  { name: 'Open 2-pointer', d: 7, two: true, contest: 0 },
  { name: 'Deep 2-pointer', d: 9, two: true, contest: 0 },
  { name: 'Guarded 2-pointer', d: 7, two: true, contest: 1 },
  { name: 'Guarded deep 2-pointer', d: 9, two: true, contest: 1 },
];

// A level-up card's effect on a typical shot: the chance without and with
// the offer, over the team's own reels and bonuses (fire left out, it only
// lasts three shots). It rates an open 1-pointer (NEED 100), and moves on to
// harder shots while the team already makes that one 4 times in 5, so the
// gain still shows. The bonus's `odds`: { two } starts at the 2-pointer,
// { behind } assumes you're behind, { makes } rates Snowball at one basket
// at least, { points } rates the bonus-point chance instead of the make.
// team: { charms, slip, behind, makes }. Null for bonuses the maths can't see.
export function offerOdds(offer, { charms = [], slip = 1, behind = false, makes = 0 } = {}) {
  const o = offer.def.odds;
  if (!o) return null;
  const now = charms.map((c) => ({ def: c.def, level: c.level }));
  const held = now.find((c) => c.def === offer.def);
  const next = held ? now.map((c) => (c === held ? { def: c.def, level: offer.level } : c)) : [...now, { def: offer.def, level: offer.level }];
  const state = { behind: !!o.behind || behind, makes: o.makes ? Math.max(1, makes) : makes };
  const rate = (list, shot) => {
    const r = shotOdds(stripCounts(list), { ...state, two: shot.two, need: shot.need, charms: list }, slip);
    return o.points ? r.extra : r.made;
  };
  for (let i = o.two ? 1 : 0; ; i++) {
    const shot = { ...RATE_SHOTS[i], need: needFor(RATE_SHOTS[i]) };
    const before = rate(now, shot);
    if (o.points || before < 0.8 || i === RATE_SHOTS.length - 1) {
      return { ...state, shot: shot.name, two: shot.two, need: shot.need, points: !!o.points, before, after: rate(next, shot) };
    }
  }
}
