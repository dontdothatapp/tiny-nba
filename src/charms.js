// Charms are the jokers of Tiny Hoops: you keep up to five, and each one
// bends the shot maths. Pure data and hooks, no DOM, so the scoring engine
// can be tested on its own.
//
// Hooks (all optional):
//   symbol(sym, ctx, state) -> { chips, mult, xmult } | null   per landed reel
//   score(ctx, state)       -> { chips, mult, xmult } | null   once per shot
//   strip(counts)           -> adds symbols to your reels
//   onMake(state)           -> grows a scaling charm
//   flags: reelSpeed, slip, jinxSlow, jinxRange, stealBonus, speed,
//          overkill, kaboomScores, retriggerFirst

export const CHARMS = [
  {
    id: 'ball_hog',
    name: 'Ball Hog',
    icon: 'pig',
    rarity: 'common',
    price: 3,
    text: 'Every ball gives +8 chips',
    symbol: (s) => (s === 'ball' ? { chips: 8 } : null),
  },
  {
    id: 'star_gazer',
    name: 'Star Gazer',
    icon: 'star',
    rarity: 'common',
    price: 3,
    text: 'Every star gives +2 mult',
    symbol: (s) => (s === 'star' ? { mult: 2 } : null),
  },
  {
    id: 'lucky_cat',
    name: 'Lucky Cat',
    icon: 'cat',
    rarity: 'common',
    price: 4,
    text: '+4 mult if a bell lands',
    score: (c) => (c.syms.includes('bell') ? { mult: 4 } : null),
  },
  {
    id: 'pair_a_dise',
    name: 'Pair-a-dise',
    icon: 'pear',
    rarity: 'common',
    price: 3,
    text: 'Pairs get +3 mult',
    score: (c) => (c.hand.hand === 'pair' ? { mult: 3 } : null),
  },
  {
    id: 'deep_diver',
    name: 'Deep Diver',
    icon: 'whale',
    rarity: 'common',
    price: 4,
    text: '2-pointers get +40 chips',
    score: (c) => (c.two ? { chips: 40 } : null),
  },
  {
    id: 'paint_brush',
    name: 'Paint Brush',
    icon: 'brush',
    rarity: 'common',
    price: 3,
    text: 'Shots inside the arc get +3 mult',
    score: (c) => (!c.two ? { mult: 3 } : null),
  },
  {
    id: 'buzzer_beater',
    name: 'Buzzer Beater',
    icon: 'clock',
    rarity: 'common',
    price: 3,
    text: 'x2 mult with under 5 seconds on the shot clock',
    score: (c) => (c.clock < 5 ? { xmult: 2 } : null),
  },
  {
    id: 'slowpoke',
    name: 'Slowpoke',
    icon: 'snail',
    rarity: 'common',
    price: 4,
    text: 'Your reels spin 25% slower',
    reelSpeed: 0.75,
  },
  {
    id: 'clover_patch',
    name: 'Clover Patch',
    icon: 'clover',
    rarity: 'common',
    price: 4,
    text: 'Adds 2 lucky leaves to your reels (wild, +6 chips +1 mult)',
    strip: (c) => {
      c.leaf = (c.leaf || 0) + 2;
    },
  },
  {
    id: 'zoom_shoes',
    name: 'Zoom Shoes',
    icon: 'shoe',
    rarity: 'common',
    price: 3,
    text: 'You run 12% faster',
    speed: 1.12,
  },
  {
    id: 'pickpocket',
    name: 'Pickpocket',
    icon: 'glove',
    rarity: 'common',
    price: 3,
    text: 'Steals work more often and pay 1 bell',
    stealBonus: 0.2,
  },
  {
    id: 'hot_streak',
    name: 'Hot Streak',
    icon: 'flame',
    rarity: 'uncommon',
    price: 5,
    text: '+2 mult for each basket in your current streak',
    score: (c) => (c.streak > 0 ? { mult: 2 * c.streak } : null),
  },
  {
    id: 'snowball',
    name: 'Snowball',
    icon: 'snowball',
    rarity: 'uncommon',
    price: 5,
    text: 'Grows +4 chips every time you score',
    score: (c, st) => (st.chips ? { chips: st.chips } : null),
    onMake: (st) => {
      st.chips = (st.chips || 0) + 4;
    },
    status: (st) => `+${st.chips || 0} chips`,
  },
  {
    id: 'underdog',
    name: 'Underdog',
    icon: 'dog',
    rarity: 'uncommon',
    price: 5,
    text: 'x2 mult while you are behind',
    score: (c) => (c.behind ? { xmult: 2 } : null),
  },
  {
    id: 'fireworks',
    name: 'Fireworks',
    icon: 'rocket',
    rarity: 'uncommon',
    price: 6,
    text: 'Bombs give +4 mult instead of halving it, and a kaboom goes in',
    kaboomScores: true,
  },
  {
    id: 'piggy_bank',
    name: 'Piggy Bank',
    icon: 'piggy',
    rarity: 'uncommon',
    price: 5,
    text: '+3 chips for every bell you are holding',
    score: (c) => (c.bells > 0 ? { chips: 3 * c.bells } : null),
  },
  {
    id: 'magnet',
    name: 'Magnet',
    icon: 'magnet',
    rarity: 'uncommon',
    price: 5,
    text: 'Your reels slide 1 more cell to land a match',
    slip: 1,
  },
  {
    id: 'echo_shell',
    name: 'Echo Shell',
    icon: 'shell',
    rarity: 'uncommon',
    price: 6,
    text: 'Your first reel scores twice',
    retriggerFirst: true,
  },
  {
    id: 'jinx_fox',
    name: 'Jinx Fox',
    icon: 'fox',
    rarity: 'uncommon',
    price: 5,
    text: 'Jinx from further away, and the jinx reel spins 40% slower',
    jinxSlow: 0.6,
    jinxRange: 1.2,
  },
  {
    id: 'golden_hoop',
    name: 'Golden Hoop',
    icon: 'hoop',
    rarity: 'rare',
    price: 8,
    text: 'x1.5 mult on every shot',
    score: () => ({ xmult: 1.5 }),
  },
  {
    id: 'showboat',
    name: 'Showboat',
    icon: 'sparkle',
    rarity: 'rare',
    price: 7,
    text: 'A shot with 3x the power it needs scores +1 point',
    overkill: true,
  },
  {
    id: 'twin_stars',
    name: 'Twin Stars',
    icon: 'twinstars',
    rarity: 'rare',
    price: 7,
    text: 'Triples get x2 mult',
    score: (c) => (c.hand.hand === 'triple' ? { xmult: 2 } : null),
  },
];

export const CHARM = Object.fromEntries(CHARMS.map((c) => [c.id, c]));

// Fruit is used up as soon as you buy it.
export const FRUIT = [
  { id: 'apple', name: 'Apple', icon: 'apple', price: 2, text: 'Level up Pair (+5 chips, +1 mult)', hand: 'pair' },
  { id: 'peach', name: 'Peach', icon: 'peach', price: 3, text: 'Level up Triple (+10 chips, +2 mult)', hand: 'triple' },
  { id: 'cherry', name: 'Cherries', icon: 'cherry', price: 2, text: 'Level up High Roll (+5 chips, +1 mult)', hand: 'high' },
  { id: 'coconut', name: 'Coconut', icon: 'coconut', price: 6, text: '+1 charm slot', slot: true },
];

export const RARITY_WEIGHT = { common: 60, uncommon: 30, rare: 10 };

export function rollCharms(n, exclude = [], rnd = Math.random) {
  const pool = CHARMS.filter((c) => !exclude.includes(c.id));
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((a, c) => a + RARITY_WEIGHT[c.rarity], 0);
    let r = rnd() * total;
    const i = pool.findIndex((c) => (r -= RARITY_WEIGHT[c.rarity]) < 0);
    out.push(pool.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

export function rollFruit(n, rnd = Math.random) {
  const pool = [...FRUIT];
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
