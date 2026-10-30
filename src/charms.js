// Bonuses: bells fill your level bar, and every level-up lets you pick one.
// You hold up to three; picking one you already have powers it up to LV2.
// Pure data and hooks, no DOM, so the scoring engine can be tested alone.
//
// Hooks (all optional; lv is the bonus level, 1 or 2):
//   symbol(sym, ctx, lv) -> { chips, mult, xmult } | null   per landed reel
//   score(ctx, lv)       -> { chips, mult, xmult } | null   once per shot
//   strip(counts, lv)    -> adds symbols to your reels
//   flags: a value per level, read with flagOf(): reelSpeed, speed, jinxSlow,
//          jinxRange, stealReach, stealBonus, overkill, bombMult

export const CHARMS = [
  {
    id: 'golden_hoop',
    name: 'Golden Hoop',
    icon: 'hoop',
    weight: 0.6,
    text: (lv) => `Every shot gets ×${[1.5, 2][lv - 1]} mult`,
    score: (c, lv) => ({ xmult: [1.5, 2][lv - 1] }),
  },
  {
    id: 'ball_hog',
    name: 'Ball Hog',
    icon: 'pig',
    text: (lv) => `Each ball gives +${10 * lv} more chips`,
    symbol: (s, c, lv) => (s === 'ball' ? { chips: 10 * lv } : null),
  },
  {
    id: 'star_gazer',
    name: 'Star Gazer',
    icon: 'star',
    text: (lv) => `Each star gives +${2 * lv} more mult`,
    symbol: (s, c, lv) => (s === 'star' ? { mult: 2 * lv } : null),
  },
  {
    id: 'deep_range',
    name: 'Deep Range',
    icon: 'whale',
    text: (lv) => `2-pointers get ×${lv + 1} mult`,
    score: (c, lv) => (c.two ? { xmult: lv + 1 } : null),
  },
  {
    id: 'snowball',
    name: 'Snowball',
    icon: 'snowball',
    text: (lv) => `+${4 * lv} chips for every basket you've made`,
    score: (c, lv) => (c.makes ? { chips: 4 * lv * c.makes } : null),
  },
  {
    id: 'underdog',
    name: 'Underdog',
    icon: 'dog',
    text: (lv) => `×${lv + 1} mult while you're behind`,
    score: (c, lv) => (c.behind ? { xmult: lv + 1 } : null),
  },
  {
    id: 'lucky_clover',
    name: 'Lucky Clover',
    icon: 'clover',
    text: (lv) => `Adds ${2 * lv} wild clovers to each reel (they match anything)`,
    strip: (counts, lv) => {
      counts.leaf = (counts.leaf || 0) + 2 * lv;
    },
  },
  {
    id: 'slowpoke',
    name: 'Slowpoke',
    icon: 'snail',
    text: (lv) => `Your reels spin ${[30, 50][lv - 1]}% slower`,
    reelSpeed: [0.7, 0.5],
  },
  {
    id: 'fireworks',
    name: 'Fireworks',
    icon: 'rocket',
    text: (lv) => `Bombs give +${4 * lv} mult instead of halving it, and two bombs still go in`,
    bombMult: [4, 8],
  },
  {
    id: 'showboat',
    name: 'Showboat',
    icon: 'sparkle',
    text: (lv) => `+1 point when you beat the NEED ${[3, 2][lv - 1]} times over`,
    overkill: [3, 2],
  },
  {
    id: 'sticky_paws',
    name: 'Sticky Paws',
    icon: 'glove',
    text: (lv) => (lv === 1 ? 'Longer steal reach, and a shielded ball gets stolen 1 time in 3' : 'Even longer reach, and a shielded ball gets stolen half the time'),
    stealReach: [0.45, 0.8],
    stealBonus: [0.27, 0.44],
  },
  {
    id: 'jinx_fox',
    name: 'Jinx Fox',
    icon: 'fox',
    text: (lv) => (lv === 1 ? 'Jinx from twice as far, and their reel spins 35% slower' : 'Jinx from three times as far, and their reel spins 55% slower'),
    jinxRange: [2.3, 4.6],
    jinxSlow: [0.65, 0.45],
  },
  {
    id: 'zoom_shoes',
    name: 'Zoom Shoes',
    icon: 'shoe',
    text: (lv) => `You run ${12 * lv}% faster`,
    speed: [1.12, 1.24],
  },
];

export const CHARM = Object.fromEntries(CHARMS.map((c) => [c.id, c]));

// A bonus's value for a flag at its current level (undefined if it has none).
export function flagOf(charm, flag) {
  const v = charm.def[flag];
  return Array.isArray(v) ? v[charm.level - 1] : v;
}

// Three choices for a level-up: new bonuses while you have room, and
// upgrades for the ones you hold.
export function rollOffers(owned, { maxBonuses, maxBonusLevel }, n = 3, rnd = Math.random) {
  const ups = owned.filter((c) => c.level < maxBonusLevel).map((c) => ({ def: c.def, level: c.level + 1, upgrade: true }));
  const fresh = owned.length < maxBonuses ? CHARMS.filter((d) => !owned.some((c) => c.def === d)).map((def) => ({ def, level: 1, upgrade: false })) : [];
  const pool = [...fresh, ...ups.map((u) => ({ ...u, w: 0.8 }))];
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((a, o) => a + (o.w ?? o.def.weight ?? 1), 0);
    let r = rnd() * total;
    const i = pool.findIndex((o) => (r -= o.w ?? o.def.weight ?? 1) < 0);
    out.push(pool.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

// Apply a picked offer to a team's bonuses.
export function takeOffer(owned, offer) {
  const have = owned.find((c) => c.def === offer.def);
  if (have) have.level = offer.level;
  else owned.push({ def: offer.def, level: 1, state: {} });
}
