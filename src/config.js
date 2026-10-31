// All distances are metres. The court is a full-size FIBA court (28 x 15):
// our baseline is z = 0 with hoop 0 near it, the half-court line is z = 14
// and hoop 1 is at the far end. 1 on 1 is played on our half only; 3 on 3
// uses the whole court. The ball and rim are scaled up a little so they read
// on a phone screen.

export const G = 13; // gravity, a bit stronger than real life for snappier arcs

export const COURT = {
  halfW: 7.5,
  depth: 14, // our half, baseline to the half-court line
  length: 28, // the whole court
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

// Both hoops. dir points from a hoop's baseline out into the court, so
// "in front of the hoop" is +dir in z; board is the backboard's z.
export const HOOPS = [
  { idx: 0, x: 0, y: COURT.hoop.y, z: COURT.hoop.z, dir: 1, board: COURT.board.z },
  { idx: 1, x: 0, y: COURT.hoop.y, z: COURT.length - COURT.hoop.z, dir: -1, board: COURT.length - COURT.board.z },
];

export const BALL_R = 0.15;

// Blocky animals are drawn 1.58 m to the top of the head (big head, short
// body) and scaled by BODY.
export const BODY = 1.05;
const TOP = 1.58;
export const HEIGHTS = {
  top: TOP * BODY,
  release: (TOP + 0.24) * BODY, // ball held over the head for a jump shot
  slam: (TOP + 0.3) * BODY, // ball in hand at the top of a dunk
  handsUp: 2.06, // how high a player reaches, for blocks (a rule, not drawn)
  hang: 1.15 * BODY, // feet to raised hands, hanging on the rim
  chest: 0.66 * BODY,
  dribble: 0.38 * BODY,
  head: (TOP + 0.4) * BODY, // popups float about here
};

export const PLAYER = {
  radius: 0.34,
  speed: 5.8,
  ballSpeed: 5.5,
  accel: 32,
  shotJumpV: 4.9,
  blockJumpV: 5.6,
  reach: 2.15, // standing grab height
  dunkRange: 2.5,
  grabRadius: 0.85, // a loose ball this close (and low enough) is yours
  airControl: 0.4, // how much you can steer in a jump
  dashSpeed: 10, // the dash: a burst of speed to get back into the play
  dashTime: 0.3,
  dashCool: 1.2,
};

export const SHOT_CLOCK = 12;
export const SHOT_CLOCK_FULL = 20; // full court: time to bring it up

// Court events tweak these for a few possessions. Everything that moves reads
// them, so an event only has to change numbers here.
export const MODS = {
  gravity: 1, // multiplies G for players and the ball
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

// Defence. A steal works when the ball is on your side of the dribbler (the
// ring under them turns green); a block works when you're in the air next to
// the ball as it goes up.
export const DEFENSE = {
  stealRange: 1.6, // how close to the dribbler a steal can reach
  stealReach: 1.25, // how close the ball itself has to be
  stealMargin: 0.22, // ...and how much nearer to you than the dribbler's body
  stealGood: 0.88, // success chance with the ball on your side
  stealBad: 0.06, // ...and with the ball shielded
  stealCool: 0.75, // seconds before you can swipe again
  whiffSlow: 0.45, // seconds you're off balance after a miss
  blockRange: 1.15, // horizontal reach of a block
  blockHeight: 0.6, // how far below the ball your hands may be
  blockAlert: 3.2, // CPU shots and dunks this close flash BLOCK
  // Win a jinx close to the shooter and it can be a block instead of a miss:
  // likelier the closer you are, and if you're already in the air.
  jinxBlockRange: 2.1,
  jinxBlockNear: 0.85,
  jinxBlockFar: 0.25,
  jinxBlockAir: 0.2,
};

// Levels: bells fill your level bar, and each full bar lets you pick a
// bonus. You hold at most MAX_BONUSES; after that a level-up powers one up.
export const LEVELS = {
  first: 5, // bells for the first level-up
  step: 3, // each level after that needs this many more
  maxBonuses: 3,
  maxBonusLevel: 2,
};
export const bellsForLevel = (lv) => LEVELS.first + LEVELS.step * (lv - 1);

// Momentum: good plays on defence or with the ball give the team stacks that
// make its next jump shot easier. A new play restarts the clock; the next jump
// shot spends them all, and they're gone when the other team scores.
export const MOMENTUM = {
  max: 3,
  last: 15, // seconds of game time after the last play that earned some
  block: 2, // stacks per play
  pickoff: 2,
  steal: 1,
  jinx: 1,
  ankles: 1,
  // By stack count: the NEED is multiplied by this, and the shot gets this
  // ×mult. Hands score in steps, so on an open 1-pointer (NEED 100) at Pro, a
  // shot that goes in 47% of the time goes in 66% with 1 stack, 74% with 2
  // and 76% with 3.
  need: [1, 0.9, 0.8, 0.7],
  xmult: [1, 1.2, 1.3, 1.4],
};

export const DIFFICULTY = {
  rookie: {
    label: 'Rookie',
    reelSpeed: 0.8, // your reels spin this much slower/faster
    slip: 2, // how many cells your reel may slide to land a match
    aiReel: 0.4, // chance a CPU reel lands where it wants
    shieldLag: 0.4, // how long a CPU dribbler takes to move the ball away from you
    jinxLoad: 1, // extra copies of its symbol the CPU sneaks onto a jinx reel
    aiSlip: 0.15, // chance the CPU nudges your jinx reel back into a match
    aiSpeed: 0.82, // movement speed multiplier
    lag: 0.32, // defender reaction lag (s)
    gap: 1.45, // on-ball defending distance
    contest: 0.35, // chance to jump at a shot
    stealRate: 0.6, // steal attempts per second while your ball is on their side
    stealSkill: 0.2, // chance to pick off a pass
    shotBar: 0.5, // expected points a shot must be worth before the CPU takes it
    jukeRate: 0.15,
    ankleResist: 0.3, // chance a CPU defender ignores a juke
  },
  pro: {
    label: 'Pro',
    reelSpeed: 1,
    slip: 1,
    aiReel: 0.48,
    shieldLag: 0.24,
    jinxLoad: 1,
    aiSlip: 0.45,
    aiSpeed: 0.9,
    lag: 0.22,
    gap: 1.2,
    contest: 0.6,
    stealRate: 1.0,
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
    shieldLag: 0.15,
    jinxLoad: 2,
    aiSlip: 0.65,
    aiSpeed: 0.97,
    lag: 0.14,
    gap: 1.0,
    contest: 0.82,
    stealRate: 1.5,
    stealSkill: 0.32,
    shotBar: 0.66,
    jukeRate: 0.45,
    ankleResist: 0.68,
  },
};

// Each player's Sniper, Dribble and Defend (PROFILES in animals.js), for
// CPU players too. 3 pips plays like a player with no scores; each pip above
// or below moves a number by this much (0.05 = 5%; minus means it goes down
// as the score goes up), so 5 pips is about 10% better and 2 pips about 5%
// worse.
export const PROFILE = {
  sniper: {
    need: -0.05, // the NEED of their jump shots
    reelSpeed: -0.05, // how fast your reels spin
    aiReel: 0.06, // chance a CPU reel lands where it wants
  },
  dribble: {
    jukeCool: -0.06, // seconds between jukes
    ankles: 0.06, // chance a juke drops a defender
    shielded: -0.06, // chance a shielded ball still gets stolen from them
    shieldLag: -0.06, // how long they take to move the ball away from a defender
    ballSpeed: 0.04, // running speed with the ball
  },
  defend: {
    stealReach: 0.05, // how far a steal reaches
    stealGood: 0.05, // steal success with the ball on your side
    blockRange: 0.06, // horizontal reach of a block
    jinxRange: 0.06, // how far away you can jinx a shot
    jinxBlock: 0.06, // chance a won jinx is a block
    contest: 0.06, // chance a CPU defender jumps at a shot
  },
};

export const PALETTE = {
  teams: [
    { name: 'YOU', jersey: '#ffd23f', trim: '#6b4423', shorts: '#6b4423', ring: '#fff07a', icon: 'sun' },
    { name: 'CPU', jersey: '#ff6f91', trim: '#fff6e9', shorts: '#fff6e9', ring: '#ffb3c6', icon: 'berry' },
  ],
};

// Where players may stand: a little past the lines so a loose ball is always
// reachable. The ball's invisible walls sit just outside this. The game sets
// the far end for half or full court.
export const BOUNDS = { x: 8.1, z0: -0.6, z1: 14.6 };
export const BALL_WALLS = { x: 8.3, z0: -0.8, z1: 14.8 };
export function setCourtSize(full) {
  BOUNDS.z1 = full ? COURT.length + 0.6 : COURT.depth + 0.6;
  BALL_WALLS.z1 = BOUNDS.z1 + 0.2;
}

// Floor spots used by off-ball players, around hoop 0 (spotAt() maps them to
// either hoop). Perimeter spots sit beyond the arc.
export const SPOTS = [
  { x: -5.6, z: 6.1 },
  { x: 5.6, z: 6.1 },
  { x: -6.95, z: 1.5 },
  { x: 6.95, z: 1.5 },
  { x: 0, z: 9.4 },
  { x: -3.8, z: 8.7 },
  { x: 3.8, z: 8.7 },
  { x: -2.8, z: 3.2 },
  { x: 2.8, z: 3.2 },
  { x: -1.3, z: 2.0 },
  { x: 1.3, z: 2.0 },
];

// z measured from a hoop's own baseline, as if it were hoop 0.
export const localZ = (z, h = HOOPS[0]) => (h.dir > 0 ? z : COURT.length - z);

export function spotAt(s, h = HOOPS[0]) {
  return { x: s.x, z: h.dir > 0 ? s.z : COURT.length - s.z };
}

export function distToHoop(x, z, h = HOOPS[0]) {
  return Math.hypot(x - h.x, z - h.z);
}

export function isBeyondArc(x, z, h = HOOPS[0]) {
  const lz = localZ(z, h);
  if (lz < COURT.arcCornerZ) return Math.abs(x) > COURT.cornerX;
  return Math.hypot(x - COURT.hoop.x, lz - COURT.hoop.z) > COURT.arcR;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// Frame-rate independent smoothing factor.
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
