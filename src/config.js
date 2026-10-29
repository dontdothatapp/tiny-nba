// All distances are metres. The court is a FIBA 3x3 half court: baseline at
// z = 0, the hoop near it, half-court line at z = 11 (towards the camera).
// The ball and rim are scaled up a little so they read on a phone screen, and
// the rim sits higher than 3.05 m to suit the big-headed players.

export const G = 13; // gravity, a bit stronger than real life for snappier arcs

export const COURT = {
  halfW: 7.5,
  depth: 11,
  hoop: { x: 0, y: 3.35, z: 1.575 },
  rimR: 0.27,
  rimTube: 0.022,
  board: { z: 1.2, halfW: 0.9, bottom: 3.2, top: 4.25 },
  arcR: 6.75,
  cornerX: 6.6,
  keyHalfW: 2.45,
  keyDepth: 5.8,
  ftR: 1.8,
  restrictedR: 1.25,
};
COURT.arcCornerZ = COURT.hoop.z + Math.sqrt(COURT.arcR ** 2 - COURT.cornerX ** 2);

export const BALL_R = 0.15;

// Character scale and the body heights that depend on it.
export const BODY = 1.15;
export const HEIGHTS = {
  release: 2.42 * BODY, // ball at a jump-shot release
  slam: 2.75 * BODY, // ball in hand at the top of a dunk
  handsUp: 2.62 * BODY, // fingertips with arms raised
  chest: 1.15 * BODY,
  dribble: 0.95 * BODY,
  head: 2.5 * BODY, // popups float about here
};

export const PLAYER = {
  radius: 0.4,
  speed: 5.6,
  ballSpeed: 5.4,
  accel: 32,
  shotJumpV: 4.9,
  blockJumpV: 5.2,
  reach: 2.25 * BODY, // standing grab height
  dunkRange: 2.5,
};

export const SHOT_CLOCK = 12;

// Shot meter: fill goes 0 -> 1 over METER_TIME seconds; the sweet spot sits at
// METER_PERFECT. Release past 1 (or never) counts as late.
export const METER_TIME = 0.55;
export const METER_PERFECT = 0.8;
export const METER_PERFECT_WINDOW = 0.06;
export const METER_GOOD_WINDOW = 0.16;
export const METER_AUTO_RELEASE = 1.08;

export const MODES = {
  '1v1': { size: 1, label: '1 on 1' },
  '3v3': { size: 3, label: '3 on 3' },
};

export const TARGETS = [7, 11, 21];

export const DIFFICULTY = {
  rookie: {
    label: 'Rookie',
    window: 1.4, // your shot-meter sweet spot is this much wider
    aiSpeed: 0.82, // movement speed multiplier
    lag: 0.32, // defender reaction lag (s)
    gap: 1.45, // on-ball defending distance
    perfect: 0.12, // chance an AI release is perfect
    good: 0.48, // chance it is good (otherwise early/late)
    contest: 0.35, // chance to jump at a shot
    stealRate: 0.08, // steal attempts per second when close
    stealSkill: 0.2,
    shotBar: 0.55, // expected points a shot must be worth before the AI takes it
    jukeRate: 0.15,
    ankleResist: 0.3, // chance AI defender ignores a juke
  },
  pro: {
    label: 'Pro',
    window: 1,
    aiSpeed: 0.9,
    lag: 0.22,
    gap: 1.2,
    perfect: 0.26,
    good: 0.5,
    contest: 0.6,
    stealRate: 0.14,
    stealSkill: 0.26,
    shotBar: 0.62,
    jukeRate: 0.3,
    ankleResist: 0.5,
  },
  legend: {
    label: 'Legend',
    window: 0.8,
    aiSpeed: 0.97,
    lag: 0.14,
    gap: 1.0,
    perfect: 0.4,
    good: 0.45,
    contest: 0.82,
    stealRate: 0.2,
    stealSkill: 0.32,
    shotBar: 0.7,
    jukeRate: 0.45,
    ankleResist: 0.68,
  },
};

export const PALETTE = {
  courtOuter: '#2462a8',
  courtInner: '#3a8ad6',
  key: '#15305a',
  apron: '#f07a3e',
  lines: '#f8f5ee',
  slab: '#1b2740',
  slabSide: '#131c30',
  teams: [
    { name: 'YOU', jersey: '#ffd23f', trim: '#1b2a4a', shorts: '#1b2a4a', ring: '#ffe680' },
    { name: 'CPU', jersey: '#ff4d6d', trim: '#ffffff', shorts: '#fbe9ec', ring: '#ff9aae' },
  ],
};

// Floor spots used by off-ball players. Perimeter spots sit beyond the arc.
// Where players may stand: a little past the lines so a loose ball is always
// reachable. The ball's invisible walls sit just outside this.
export const BOUNDS = { x: 8.1, z0: -0.6, z1: 11.8 };
export const BALL_WALLS = { x: 8.3, z0: -0.8, z1: 12.0 };

export const SPOTS = [
  { x: -5.6, z: 6.1 },
  { x: 5.6, z: 6.1 },
  { x: -6.95, z: 1.5 },
  { x: 6.95, z: 1.5 },
  { x: 0, z: 9.0 },
  { x: -3.6, z: 8.3 },
  { x: 3.6, z: 8.3 },
  { x: -2.8, z: 3.2 },
  { x: 2.8, z: 3.2 },
  { x: -1.3, z: 2.0 },
  { x: 1.3, z: 2.0 },
];

export function distToHoop(x, z) {
  return Math.hypot(x - COURT.hoop.x, z - COURT.hoop.z);
}

export function isBeyondArc(x, z) {
  if (z < COURT.arcCornerZ) return Math.abs(x) > COURT.cornerX;
  return distToHoop(x, z) > COURT.arcR;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// Frame-rate independent smoothing factor.
export const damp = (k, dt) => 1 - Math.exp(-k * dt);

// Chance a jump shot goes in, from distance, release quality and how closely
// it is contested (0 = wide open, 1 = a hand in the face).
export function makeChance(d, quality, contest) {
  let base;
  if (d < 2.5) base = 0.85;
  else if (d < 4.5) base = 0.7;
  else if (d < COURT.arcR) base = 0.6;
  else if (d < 8) base = 0.5;
  else base = Math.max(0.03, 0.5 - (d - 8) * 0.14);
  let p;
  if (quality === 'perfect') p = d < 8.5 ? 0.97 : Math.max(0.15, 0.97 - (d - 8.5) * 0.2);
  else if (quality === 'good') p = base;
  else p = base * 0.35;
  p *= 1 - 0.55 * contest;
  return clamp(p, 0.02, 0.98);
}
