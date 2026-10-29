// Shot maths, Balatro style: the reels make a hand, the hand and each symbol
// add chips and mult, charms join in, and chips x mult has to beat the
// shot's NEED. Pure functions: no DOM, no three.js.

export const SYMBOLS = {
  ball: { chips: 12 },
  star: { mult: 2 },
  bell: { chips: 4 },
  bomb: { xmult: 0.5 },
  flame: { chips: 10, xmult: 1.5 }, // wild, only while on fire
  leaf: { chips: 6, mult: 1 }, // wild, from the Clover Patch charm
};
const WILD = new Set(['flame', 'leaf']);

export const HANDS = {
  triple: { label: 'TRIPLE', chips: 20, mult: 4, up: { chips: 10, mult: 2 } },
  pair: { label: 'PAIR', chips: 10, mult: 2, up: { chips: 5, mult: 1 } },
  high: { label: 'HIGH ROLL', chips: 5, mult: 1, up: { chips: 5, mult: 1 } },
};

export const BASE_STRIP = { ball: 5, star: 2, bell: 3, bomb: 2 };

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

export function handStats(hand, level = 1) {
  const h = HANDS[hand];
  return { chips: h.chips + h.up.chips * (level - 1), mult: h.mult + h.up.mult * (level - 1) };
}

// ctx: { charms: [{ def, state }], levels, need, two, clock, behind, streak,
//        bells }
export function scoreShot(syms, ctx) {
  const charms = ctx.charms || [];
  const has = (flag) => charms.some((c) => c.def[flag]);
  const hand = handOf(syms);
  const base = handStats(hand.hand, ctx.levels?.[hand.hand] || 1);
  let chips = base.chips;
  let mult = base.mult;
  const steps = [{ kind: 'hand', label: HANDS[hand.hand].label, level: ctx.levels?.[hand.hand] || 1, chips, mult, match: hand.match }];
  const apply = (d) => {
    chips += d.chips || 0;
    mult += d.mult || 0;
    if (d.xmult) mult *= d.xmult;
  };
  const fireworks = has('kaboomScores');
  const order = has('retriggerFirst') ? [0, 0, 1, 2] : [0, 1, 2];
  const info = { ...ctx, syms, hand };
  order.forEach((i, k) => {
    const s = syms[i];
    const d = s === 'bomb' && fireworks ? { mult: 4 } : { ...SYMBOLS[s] };
    apply(d);
    steps.push({ kind: 'reel', reel: i, sym: s, again: k > 0 && order[k - 1] === i, ...d });
    for (const c of charms) {
      const e = c.def.symbol?.(s, info, c.state);
      if (!e) continue;
      apply(e);
      steps.push({ kind: 'charm', charm: c, ...e });
    }
  });
  for (const c of charms) {
    const e = c.def.score?.(info, c.state);
    if (!e) continue;
    apply(e);
    steps.push({ kind: 'charm', charm: c, ...e });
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
  if (made && has('overkill') && power >= ctx.need * 3) bonus++;
  steps.push({ kind: 'final', power, need: ctx.need, made, special, bonus });
  return { steps, chips, mult, power, need: ctx.need, made, hand, special, bonus, bells: syms.filter((s) => s === 'bell').length };
}

// What a shot from here needs: longer and more contested shots need more,
// and the defence tightens every timeout.
export function needFor({ d, two, contest, hoop = 1, round = 0 }) {
  const base = d < 4.5 ? 75 : !two ? 100 : d < 8.5 ? 140 : 200;
  const v = base * (1 + 0.9 * contest) * (hoop > 1 ? 0.6 : 1) * (1 + 0.1 * round);
  return Math.max(5, Math.round(v / 5) * 5);
}

export function stripCounts(charms = [], { fire = false } = {}) {
  const c = { ...BASE_STRIP };
  for (const ch of charms) ch.def.strip?.(c);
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
