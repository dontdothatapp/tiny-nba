// All distances are metres. The court is a FIBA 3x3 half court: baseline at
// z = 0, the hoop near it, half-court line at z = 11. The ball and rim are
// scaled up a little so they read on a phone screen.

export const G = 13; // gravity, a bit stronger than real life for snappier arcs

export const COURT = {
  halfW: 7.5,
  depth: 11,
  hoop: { x: 0, y: 3.05, z: 1.575 },
  rimR: 0.27,
  rimTube: 0.03,
  board: { z: 1.2, halfW: 0.9, bottom: 2.9, top: 3.95 },
  arcR: 6.75,
  cornerX: 6.6,
  keyHalfW: 2.45,
  keyDepth: 5.8,
  ftR: 1.8,
  restrictedR: 1.25,
};
COURT.arcCornerZ = COURT.hoop.z + Math.sqrt(COURT.arcR ** 2 - COURT.cornerX ** 2);

export const BALL_R = 0.15;

// Blocky animals are drawn about 2.06 m tall and scaled by BODY.
export const BODY = 1.12;
export const HEIGHTS = {
  release: 2.55, // ball held over the head for a jump shot
  slam: 2.62, // ball in hand at the top of a dunk
  handsUp: 2.45, // highest point of a player reaching up
  chest: 1.12,
  dribble: 0.85,
  head: 2.75, // popups float about here
};

export const PLAYER = {
  radius: 0.4,
  speed: 5.6,
  ballSpeed: 5.4,
  accel: 32,
  shotJumpV: 4.9,
  blockJumpV: 5.2,
  reach: 2.4, // standing grab height
  dunkRange: 2.5,
};

export const SHOT_CLOCK = 12;

// Court events tweak these for a few possessions. Everything that moves reads
// them, so an event only has to change numbers here.
export const MODS = {
  gravity: 1, // multiplies G for players and the ball
  heads: 1, // head scale (looks only)
  hoop: 1, // rim radius multiplier
  bounce: 0.68, // ball restitution off the floor
  speed: 1, // player run speed
  jump: 1, // player jump speed
};

export function rimR() {
  return COURT.rimR * MODS.hoop;
}

export const MODES = {
  '1v1': { size: 1, label: '1 on 1' },
  '3v3': { size: 3, label: '3 on 3' },
};

export const TARGETS = [7, 11, 21];

// Slot-machine shooting. Reels are strips of symbols; three of a kind scores.
export const SLOT = {
  slowmo: 0.07, // world speed while reels spin
  autoStop: 1.7, // seconds before an untouched reel stops by itself
  jinxRange: 2.3, // a defender this close to a CPU shooter gets the jinx reel
};

export const DIFFICULTY = {
  rookie: {
    label: 'Rookie',
    reelSpeed: 0.8, // your reels spin this much slower/faster
    slip: 2, // how many cells your reel may slide to land a match
    aiReel: 0.4, // chance a CPU reel lands where it wants
    cpuFruit: 0.15, // chance the CPU also buys fruit at a timeout
    jinxLoad: 1, // extra copies of its symbol the CPU sneaks onto a jinx reel
    aiSlip: 0.15, // chance the CPU nudges your jinx reel back into a match
    aiSpeed: 0.82, // movement speed multiplier
    lag: 0.32, // defender reaction lag (s)
    gap: 1.45, // on-ball defending distance
    contest: 0.35, // chance to jump at a shot
    stealRate: 0.08, // steal attempts per second when close
    stealSkill: 0.2,
    shotBar: 0.5, // expected points a shot must be worth before the CPU takes it
    jukeRate: 0.15,
    ankleResist: 0.3, // chance a CPU defender ignores a juke
  },
  pro: {
    label: 'Pro',
    reelSpeed: 1,
    slip: 1,
    aiReel: 0.48,
    cpuFruit: 0.35,
    jinxLoad: 1,
    aiSlip: 0.45,
    aiSpeed: 0.9,
    lag: 0.22,
    gap: 1.2,
    contest: 0.6,
    stealRate: 0.14,
    stealSkill: 0.26,
    shotBar: 0.58,
    jukeRate: 0.3,
    ankleResist: 0.5,
  },
  legend: {
    label: 'Legend',
    reelSpeed: 1.18,
    slip: 1,
    aiReel: 0.58,
    cpuFruit: 0.6,
    jinxLoad: 2,
    aiSlip: 0.65,
    aiSpeed: 0.97,
    lag: 0.14,
    gap: 1.0,
    contest: 0.82,
    stealRate: 0.2,
    stealSkill: 0.32,
    shotBar: 0.66,
    jukeRate: 0.45,
    ankleResist: 0.68,
  },
};

export const PALETTE = {
  teams: [
    { name: 'YOU', jersey: '#ffd23f', trim: '#6b4423', shorts: '#6b4423', ring: '#fff07a', icon: 'sun' },
    { name: 'CPU', jersey: '#ff6f91', trim: '#fff6e9', shorts: '#fff6e9', ring: '#ffb3c6', icon: 'berry' },
  ],
};

// Where players may stand: a little past the lines so a loose ball is always
// reachable. The ball's invisible walls sit just outside this.
export const BOUNDS = { x: 8.1, z0: -0.6, z1: 11.8 };
export const BALL_WALLS = { x: 8.3, z0: -0.8, z1: 12.0 };

// Floor spots used by off-ball players. Perimeter spots sit beyond the arc.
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
