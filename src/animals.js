import { paintTexture, rng } from './voxel.js';

// Blocky animal villagers: a big rounded head on a small body. Sizes are
// metres for a player-sized animal; the crowd reuses the same parts at a
// smaller scale.
export const HEAD = { w: 0.94, h: 0.72, d: 0.84 };

const PINK = '#ff9fb0';
const DARK = '#2a1c1e';
const BAND = '#fbf6ee'; // sweatbands

// Extra blocks per species, positioned relative to the head's centre
// (the face is at z = HEAD.d / 2, the top at y = HEAD.h / 2).
// color: 'fur' | 'light' (lighter fur) | 'dark' | 'line' (dark, or light on dark fur) | hex
// `eye` parts wear an eye (it follows the expression), `muzzle` parts the
// mouth, `inner` paints an inner ear of that colour on the front, and a
// `jaw` part opens with the expression. `crowd` parts stand in for those on
// the crowd, which has no expressions. `round` overrides how rounded a block is.
//
// `gear` is what only the players wear, on 'head' (relative to the head's
// centre), 'torso' (relative to the bottom of the chest) or 'arms', 'arm0',
// 'arm1' (relative to the shoulder). Gear can also be coloured 'team' or
// 'trim', `stripes` paints two thin lines round it, and `hat: 'cap'` is a
// whole baseball cap.
//
// `kit` is what they wear: it's streetball, so no two dress alike, but the
// tops are always in the team's colour.
//   top: 'tank' | 'tee' | 'hoodie'; pattern: 'stripes' | 'panels';
//   art on the chest: 'number' | 'star' | 'bolt'; sleeves: 'team' | 'trim' | colour
//   (a tank's sleeves are a tee underneath); shorts: 'team' | colour;
//   socks: 'white' | 'team'; shoes: { upper, accent } (accent: the side swoosh).
//
// `tail` blocks hang off the back of the shorts; a `chain` tail is that many
// segments, each bent `bend` further (`lean` swings it out to one side), and
// it sways.
//
// `face` places the features, in head units: eyes at (±eyeX, eyeY) (or none,
// `eyes: false`), the mouth at mouthY (or on the muzzle), a nose at noseY.
// Cute faces sit low. `rest` swaps the normal eyes for another look.
// `mouths` are [shape, width, height] per expression.
export const SPECIES = {
  cat: {
    furs: ['#f59a45', '#b7aec4', '#f5ede2', '#827992'],
    face: { eyeX: 0.2, eyeY: -0.085, rest: 'happy', noseY: -0.15, mouthY: -0.185, mouths: { normal: ['w', 0.12, 0.03], happy: ['open', 0.11, 0.075] } },
    kit: { top: 'tank', pattern: 'stripes', art: 'number', shorts: 'team', socks: 'white', shoes: { accent: 'team' } },
    parts: [
      { size: [0.24, 0.24, 0.16], at: [-0.3, 0.42, 0.04], rotZ: 0.22, color: 'fur', ear: -1 },
      { size: [0.24, 0.24, 0.16], at: [0.3, 0.42, 0.04], rotZ: -0.22, color: 'fur', ear: 1 },
      { size: [0.12, 0.13, 0.02], at: [-0.3, 0.41, 0.125], rotZ: 0.22, color: PINK, ear: -1 },
      { size: [0.12, 0.13, 0.02], at: [0.3, 0.41, 0.125], rotZ: -0.22, color: PINK, ear: 1 },
    ],
    tail: [{ chain: 5, size: [0.1, 0.13, 0.1], at: [0.06, 0, -0.03], rotX: -1.1, bend: 0.3, lean: -0.75, color: 'fur' }],
    gear: [-1, 1].flatMap((s) =>
      [0.03, 0, -0.03].map((dy, i) => ({ on: 'head', size: [0.2, 0.011, 0.011], at: [s * 0.52, -0.2 + dy, 0.43], rotZ: s * [0.16, 0, -0.14][i], color: 'line' })),
    ),
  },
  bear: {
    furs: ['#a86a3e', '#d39a5c', '#8a6450'],
    face: { eyeX: 0.19, eyeY: -0.02, muzzle: true, mouths: { normal: ['frown', 0.11, 0.03] } },
    kit: { top: 'tee', sleeves: 'team', art: 'number', shorts: 'team', shoes: {} },
    parts: [
      { size: [0.24, 0.22, 0.16], at: [-0.33, 0.39, -0.08], color: 'fur', ear: -1 },
      { size: [0.24, 0.22, 0.16], at: [0.33, 0.39, -0.08], color: 'fur', ear: 1 },
      { size: [0.13, 0.11, 0.02], at: [-0.33, 0.38, 0.005], color: 'light', ear: -1 },
      { size: [0.13, 0.11, 0.02], at: [0.33, 0.38, 0.005], color: 'light', ear: 1 },
      { size: [0.36, 0.23, 0.1], at: [0, -0.185, 0.46], color: 'light', muzzle: true },
      { size: [0.14, 0.08, 0.06], at: [0, -0.1, 0.53], color: DARK, round: 0.025 },
    ],
    tail: [{ size: [0.14, 0.14, 0.12], at: [0, 0.02, -0.04], color: 'fur' }],
    gear: [
      { on: 'head', size: [HEAD.w + 0.04, 0.15, HEAD.d + 0.04], at: [0, 0.14, 0], color: BAND, stripes: 'team', round: [0.12, 0.035, 0.12] },
      { on: 'arms', size: [0.24, 0.08, 0.24], at: [0, -0.16, 0], color: BAND },
    ],
  },
  rabbit: {
    furs: ['#fbf5ec', '#f3cdbd', '#dcc3a3'],
    face: { eyeX: 0.19, eyeY: -0.1, noseY: -0.16, mouthY: -0.205, mouths: { normal: ['open', 0.085, 0.05], happy: ['open', 0.12, 0.08] } },
    kit: { top: 'tee', sleeves: 'trim', art: 'star', shorts: '#4b4550', socks: 'team', shoes: { upper: '#3f3946', accent: '#fffaf2' } },
    // Tall pill-shaped ears, leaning back a little, the pink painted in.
    parts: [
      { size: [0.17, 0.46, 0.12], at: [-0.18, 0.53, -0.06], rotZ: 0.1, rotX: -0.12, color: 'fur', ear: -1, inner: PINK, round: [0.085, 0.085, 0.05] },
      { size: [0.17, 0.46, 0.12], at: [0.18, 0.53, -0.06], rotZ: -0.1, rotX: -0.12, color: 'fur', ear: 1, inner: PINK, round: [0.085, 0.085, 0.05] },
      { size: [0.09, 0.34, 0.02], at: [-0.18, 0.52, 0.005], rotZ: 0.1, color: PINK, crowd: true },
      { size: [0.09, 0.34, 0.02], at: [0.18, 0.52, 0.005], rotZ: -0.1, color: PINK, crowd: true },
    ],
    tail: [{ size: [0.18, 0.18, 0.16], at: [0, 0.02, -0.06], color: '#ffffff' }],
    gear: [{ on: 'arm1', size: [0.24, 0.08, 0.24], at: [0, -0.16, 0], color: '#ff6f8a' }],
  },
  frog: {
    furs: ['#76c24e', '#5fb890', '#a6d25a'],
    // Its eyes are up on the bumps, so the face is a blush and a big smile.
    face: {
      eyes: false,
      blushX: 0.27,
      blushY: -0.06,
      mouthY: -0.11,
      mouths: { normal: ['open', 0.2, 0.085], happy: ['open', 0.26, 0.12], shock: ['o', 0.06, 0.07], sad: ['frown', 0.16, 0.04], dizzy: ['wave', 0.16, 0.025] },
    },
    kit: { top: 'tank', sleeves: '#f2913f', art: 'number', shorts: 'team', shoes: {} },
    parts: [
      { size: [0.34, 0.25, 0.3], at: [-0.23, 0.4, 0.27], color: 'fur', eye: true, round: 0.08 },
      { size: [0.34, 0.25, 0.3], at: [0.23, 0.4, 0.27], color: 'fur', eye: true, round: 0.08 },
      { size: [0.12, 0.13, 0.03], at: [-0.23, 0.41, 0.425], color: DARK, crowd: true },
      { size: [0.12, 0.13, 0.03], at: [0.23, 0.41, 0.425], color: DARK, crowd: true },
    ],
    // A little backpack, its straps buckled over the jersey.
    gear: [
      { on: 'torso', size: [0.42, 0.36, 0.16], at: [0, 0.21, -0.28], color: '#f2913f' },
      { on: 'torso', size: [0.44, 0.12, 0.18], at: [0, 0.35, -0.28], color: '#d9742e' },
      { on: 'torso', size: [0.26, 0.12, 0.05], at: [0, 0.1, -0.375], color: '#ffb066' },
      { on: 'torso', size: [0.07, 0.4, 0.025], at: [-0.17, 0.22, 0.22], color: '#9c5a2e' },
      { on: 'torso', size: [0.07, 0.4, 0.025], at: [0.17, 0.22, 0.22], color: '#9c5a2e' },
      { on: 'torso', size: [0.09, 0.05, 0.03], at: [-0.17, 0.13, 0.235], color: '#ecc76a' },
      { on: 'torso', size: [0.09, 0.05, 0.03], at: [0.17, 0.13, 0.235], color: '#ecc76a' },
      { on: 'arm0', size: [0.24, 0.08, 0.24], at: [0, -0.16, 0], color: '#4fae8f' },
    ],
  },
  duck: {
    furs: ['#fff0a8', '#fffaf0', '#f6e4c0'],
    // The mouth inside the beak shows when the lower half opens.
    face: { eyeX: 0.2, eyeY: -0.07, mouthY: -0.19, mouths: { normal: ['inside', 0.26, 0.08] }, sameMouth: true },
    kit: { top: 'tank', pattern: 'panels', art: 'number', shorts: '#c8a46e', socks: 'white', shoes: { accent: '#ff9f2e' } },
    parts: [
      { size: [0.4, 0.075, 0.25], at: [0, -0.145, 0.5], color: '#ffa236', round: 0.035 },
      { size: [0.34, 0.055, 0.21], at: [0, -0.21, 0.48], color: '#ee8420', round: 0.025, jaw: true },
      { size: [0.07, 0.17, 0.07], at: [0, 0.44, 0.08], color: '#ffb43c', ear: 1 },
      { size: [0.06, 0.13, 0.06], at: [-0.07, 0.41, 0.08], rotZ: 0.5, color: '#ffb43c', ear: -1 },
      { size: [0.06, 0.13, 0.06], at: [0.07, 0.41, 0.08], rotZ: -0.5, color: '#ffb43c', ear: 1 },
    ],
    tail: [{ size: [0.24, 0.06, 0.16], at: [0, 0.08, -0.06], rotX: -0.6, color: 'fur' }],
    gear: [{ on: 'arms', size: [0.24, 0.08, 0.24], at: [0, -0.16, 0], color: '#9a6a44' }],
  },
  pig: {
    furs: ['#ffadbe', '#f7bea8'],
    face: { eyeX: 0.22, eyeY: -0.04, mouthY: -0.27, mouths: { normal: null, happy: ['open', 0.08, 0.045], sad: ['frown', 0.07, 0.02] } },
    kit: { top: 'tee', sleeves: 'team', art: 'bolt', shorts: '#5b7299', shoes: { accent: 'team' } },
    parts: [
      { size: [0.32, 0.18, 0.1], at: [0, -0.14, 0.46], color: '#f58fa6', round: 0.04 },
      { size: [0.045, 0.065, 0.02], at: [-0.065, -0.14, 0.515], color: '#8e3a50' },
      { size: [0.045, 0.065, 0.02], at: [0.065, -0.14, 0.515], color: '#8e3a50' },
      { size: [0.22, 0.17, 0.1], at: [-0.46, 0.26, 0], rotZ: -0.6, color: 'fur', ear: -1 },
      { size: [0.22, 0.17, 0.1], at: [0.46, 0.26, 0], rotZ: 0.6, color: 'fur', ear: 1 },
      { size: [0.12, 0.08, 0.02], at: [-0.46, 0.26, 0.055], rotZ: -0.6, color: '#f58fa6', ear: -1 },
      { size: [0.12, 0.08, 0.02], at: [0.46, 0.26, 0.055], rotZ: 0.6, color: '#f58fa6', ear: 1 },
    ],
    tail: [{ size: [0.08, 0.08, 0.12], at: [0, 0.06, -0.05], color: '#f58fa6' }],
    // A baseball cap in the team's colours, worn at a slight angle.
    gear: [{ on: 'head', hat: 'cap', at: [0, 0.38, -0.02] }],
  },
  dog: {
    furs: ['#dba66c', '#c4844e', '#f2dcbc'],
    face: { eyeX: 0.2, eyeY: -0.03, muzzle: true, mouths: { normal: ['w', 0.12, 0.03] } },
    kit: { top: 'hoodie', art: 'number', shorts: '#4b4550', socks: 'white', shoes: {} },
    parts: [
      { size: [0.14, 0.42, 0.3], at: [-0.53, 0, -0.04], color: 'dark', ear: -1 },
      { size: [0.14, 0.42, 0.3], at: [0.53, 0, -0.04], color: 'dark', ear: 1 },
      { size: [0.36, 0.24, 0.12], at: [0, -0.2, 0.47], color: 'light', muzzle: true },
      { size: [0.14, 0.08, 0.06], at: [0, -0.115, 0.55], color: DARK, round: 0.025 },
    ],
    tail: [{ chain: 2, size: [0.1, 0.16, 0.1], at: [0, 0.02, -0.04], rotX: -0.8, bend: -0.15, color: 'fur' }],
    // The hood, bunched up behind the neck.
    gear: [{ on: 'torso', size: [0.48, 0.17, 0.15], at: [0, 0.34, -0.27], color: 'outfit' }],
  },
};

export const SPECIES_NAMES = Object.keys(SPECIES);

// What each animal is good at: Sniper, Dribble and Defend, 1 to 5 pips.
// Every animal has 9 in all, so none is simply the best. What a pip does
// is PROFILE in config.js.
export const PROFILES = {
  cat: { sniper: 3, dribble: 4, defend: 2 },
  bear: { sniper: 2, dribble: 2, defend: 5 },
  rabbit: { sniper: 2, dribble: 5, defend: 2 },
  frog: { sniper: 3, dribble: 2, defend: 4 },
  duck: { sniper: 5, dribble: 2, defend: 2 },
  pig: { sniper: 4, dribble: 2, defend: 3 },
  dog: { sniper: 3, dribble: 3, defend: 3 },
};
export const SCORES = [
  { key: 'sniper', label: 'Sniper', what: 'Jump shots: a lower NEED, slower reels' },
  { key: 'dribble', label: 'Dribble', what: 'Jukes, keeping the ball, speed with it' },
  { key: 'defend', label: 'Defend', what: 'Steals, blocks and jinxes' },
];

// One of a player's scores as a multiplier: 1 at 3 pips, moved by `spread`
// for every pip above or below.
export function rating(p, score, spread) {
  return 1 + ((PROFILES[p.species]?.[score] ?? 3) - 3) * spread;
}

export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  const r = f(n >> 16);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const luma = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

export function partColor(role, fur) {
  if (role === 'fur') return fur;
  if (role === 'light') return shade(fur, 0.45);
  if (role === 'dark') return shade(fur, -0.3);
  if (role === 'line') return luma(fur) < 0.45 ? '#fff6e9' : '#5a3d30';
  return role;
}

const texCache = new Map();
const cachedTex = (key, make) => {
  if (!texCache.has(key)) texCache.set(key, make());
  return texCache.get(key);
};

// A block side: lighter at the top, a touch darker at the bottom (like soft
// shadow under a rounded block), with a faint grain.
export function soften(ctx, w, h, color) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(color, 0.05));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.1));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(parseInt(color.slice(1), 16));
  for (let i = 0; i < (w * h) / 24; i++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,20,10,0.04)';
    ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2, 2);
  }
}

export function furTexture(fur) {
  return cachedTex(`fur|${fur}`, () => paintTexture(64, 64, ({ ctx }) => soften(ctx, 64, 64, fur)));
}

// Draw in a block side's own units: origin in the middle, y up.
const units = (ctx, px, py, w, h) => ctx.setTransform(px / w, 0, 0, -py / h, px / 2, py / 2);

const MOUTH = '#4a2229';
const TONGUE = '#ff8a9a';
const NOSE = '#f2849a';
const BLUSH = '255, 138, 154';

// A rounded rectangle centred on (x, y).
function rrect(ctx, x, y, w, h, r) {
  const x0 = x - w / 2;
  const y0 = y - h / 2;
  ctx.moveTo(x0 + r, y0);
  ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
  ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  ctx.arcTo(x0, y0 + h, x0, y0, r);
  ctx.arcTo(x0, y0, x0 + w, y0, r);
  ctx.closePath();
}

// Eyes are tall rounded rectangles with a square glint.
function drawEye(ctx, expr, x, y, s, right) {
  const w = 0.08 * s;
  const h = 0.1 * s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = DARK;
  ctx.fillStyle = DARK;
  ctx.beginPath();
  if (expr === 'happy' || expr === 'blink') {
    // ^ when happy, a closed curve when blinking.
    const up = expr === 'happy' ? 1 : -0.55;
    ctx.lineWidth = 0.021 * s;
    ctx.moveTo(x - w * 0.6, y - h * 0.12 * up);
    ctx.quadraticCurveTo(x, y + h * 0.7 * up, x + w * 0.6, y - h * 0.12 * up);
    ctx.stroke();
  } else if (expr === 'dizzy') {
    ctx.lineWidth = 0.019 * s;
    const a = w * 0.5;
    const b = h * 0.4;
    ctx.moveTo(x - a, y - b);
    ctx.lineTo(x + a, y + b);
    ctx.moveTo(x - a, y + b);
    ctx.lineTo(x + a, y - b);
    ctx.stroke();
  } else if (expr === 'shock') {
    rrect(ctx, x, y, w * 1.3, h * 1.15, w * 0.35);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 0.014 * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = DARK;
    rrect(ctx, x, y - h * 0.05, w * 0.48, h * 0.52, w * 0.16);
    ctx.fill();
  } else {
    const sad = expr === 'sad';
    ctx.save();
    if (sad) {
      // Lids half down, under a worried brow (inner end up).
      ctx.rect(x - w, y - h, w * 2, h * 1.05);
      ctx.clip();
      ctx.beginPath();
    }
    rrect(ctx, x, y, w, h, w * 0.3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const g = w * 0.34;
    rrect(ctx, x - w * 0.14, y + h * (sad ? -0.16 : 0.18), g, g, g * 0.3);
    ctx.fill();
    ctx.beginPath();
    rrect(ctx, x + w * 0.2, y - h * 0.25, g * 0.42, g * 0.42, g * 0.12);
    ctx.fill();
    ctx.restore();
    if (sad) {
      const d = right ? -1 : 1;
      ctx.lineWidth = 0.015 * s;
      ctx.beginPath();
      ctx.moveTo(x - d * w * 0.7, y + h * 0.55);
      ctx.lineTo(x + d * w * 0.6, y + h * 0.85);
      ctx.stroke();
    }
  }
}

function drawMouth(ctx, [shape, w, h], x, y) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = DARK;
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  if (shape === 'w') {
    ctx.moveTo(x - w / 2, y + h * 0.3);
    ctx.quadraticCurveTo(x - w / 4, y - h, x, y + h * 0.1);
    ctx.quadraticCurveTo(x + w / 4, y - h, x + w / 2, y + h * 0.3);
    ctx.stroke();
  } else if (shape === 'frown') {
    ctx.moveTo(x - w / 2, y - h / 2);
    ctx.quadraticCurveTo(x, y + h * 1.1, x + w / 2, y - h / 2);
    ctx.stroke();
  } else if (shape === 'wave') {
    ctx.moveTo(x - w / 2, y);
    for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(x - w / 2 + (i + 0.5) * (w / 4), y + (i % 2 ? -h : h), x - w / 2 + (i + 1) * (w / 4), y);
    ctx.stroke();
  } else if (shape === 'o') {
    ctx.fillStyle = MOUTH;
    ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'inside') {
    ctx.fillStyle = MOUTH;
    rrect(ctx, x, y, w, h, h * 0.45);
    ctx.fill();
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(x, y - h * 0.2, w * 0.25, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'open') {
    // A happy D: a nearly flat top, a round bottom, a tongue inside.
    const top = y + h * 0.35;
    ctx.moveTo(x - w / 2, top);
    ctx.quadraticCurveTo(x, top + h * 0.12, x + w / 2, top);
    ctx.bezierCurveTo(x + w * 0.45, top - h * 1.25, x - w * 0.45, top - h * 1.25, x - w / 2, top);
    ctx.closePath();
    ctx.fillStyle = MOUTH;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(x, top - h * 0.98, w * 0.3, h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

const COMMON_MOUTHS = { shock: ['o', 0.04, 0.05], sad: ['frown', 0.08, 0.025], dizzy: ['wave', 0.09, 0.018] };
const mouthFor = (species, expr) => {
  const f = SPECIES[species].face;
  if (f.sameMouth) return f.mouths.normal;
  const m = { ...COMMON_MOUTHS, ...f.mouths };
  const key = expr === 'blink' ? 'normal' : expr;
  return key in m ? m[key] : m.normal;
};

// Face on the front of the head. A white fur base lets the crowd tint one
// texture per species with instance colours.
export function faceTexture(species, expr = 'normal', fur = '#ffffff') {
  return cachedTex(`face|${species}|${expr}|${fur}`, () => {
    const f = SPECIES[species].face;
    const W = 192;
    const H = Math.round((W * HEAD.h) / HEAD.w);
    return paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, fur);
      units(ctx, W, H, HEAD.w, HEAD.h);
      const eyes = f.rest && (expr === 'normal' || expr === 'blink') ? f.rest : expr;
      if (f.eyes !== false) {
        drawEye(ctx, eyes, -f.eyeX, f.eyeY, 1, false);
        drawEye(ctx, eyes, f.eyeX, f.eyeY, 1, true);
      }
      // Soft blush under the outer corners of the eyes.
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * (f.blushX ?? f.eyeX + 0.07), f.blushY ?? f.eyeY - 0.075);
        ctx.scale(1, 0.5);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.06);
        g.addColorStop(0, `rgba(${BLUSH}, 0.75)`);
        g.addColorStop(0.6, `rgba(${BLUSH}, 0.55)`);
        g.addColorStop(1, `rgba(${BLUSH}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(-0.07, -0.07, 0.14, 0.14);
        ctx.restore();
      }
      if (expr === 'sad' && f.eyes !== false) {
        ctx.fillStyle = '#8fd3ff';
        ctx.beginPath();
        ctx.ellipse(f.eyeX + 0.05, f.eyeY - 0.08, 0.012, 0.02, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (f.noseY !== undefined) {
        const y = f.noseY;
        ctx.fillStyle = NOSE;
        ctx.strokeStyle = NOSE;
        ctx.lineWidth = 0.01;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-0.022, y + 0.012);
        ctx.lineTo(0.022, y + 0.012);
        ctx.lineTo(0, y - 0.012);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      const mouth = f.mouthY !== undefined && mouthFor(species, expr);
      if (mouth) {
        if (f.noseY !== undefined && mouth[0] === 'w') {
          ctx.strokeStyle = DARK;
          ctx.lineWidth = 0.012;
          ctx.beginPath();
          ctx.moveTo(0, f.noseY - 0.012);
          ctx.lineTo(0, f.mouthY + 0.003);
          ctx.stroke();
        }
        drawMouth(ctx, mouth, 0, f.mouthY);
      }
    });
  });
}

// The front of an ear with the inside painted in: a soft-edged pink
// lozenge, darker at the rim, so it reads as set into the ear.
export function earTexture(fur, inner, w, h) {
  return cachedTex(`ear|${fur}|${inner}|${w}|${h}`, () => {
    const W = 48;
    const H = Math.round((W * h) / w);
    return paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, fur);
      units(ctx, W, H, w, h);
      ctx.beginPath();
      rrect(ctx, 0, -h * 0.04, w * 0.52, h * 0.78, w * 0.26);
      ctx.fillStyle = shade(inner, -0.12);
      ctx.fill();
      ctx.beginPath();
      rrect(ctx, 0, -h * 0.05, w * 0.4, h * 0.72, w * 0.2);
      ctx.fillStyle = inner;
      ctx.fill();
    });
  });
}

// A big eye on its own block (the frog's), w x h units. side < 0 is the left one.
export function eyeTexture(expr = 'normal', fur = '#ffffff', side = -1, w = 0.34, h = 0.25) {
  return cachedTex(`eye|${expr}|${fur}|${side}|${w}|${h}`, () => {
    const W = 128;
    const H = Math.round((W * h) / w);
    return paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, fur);
      units(ctx, W, H, w, h);
      drawEye(ctx, expr, 0, 0.005, 1.55, side > 0);
    });
  });
}

// The front of a muzzle, w x h units: the nose block sits on the top half
// and the mouth hangs under it.
export function muzzleTexture(species, expr = 'normal', color = '#ffffff', w = 0.36, h = 0.23) {
  return cachedTex(`muzzle|${species}|${expr}|${color}|${w}|${h}`, () => {
    const W = 112;
    const H = Math.round((W * h) / w);
    return paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, color);
      units(ctx, W, H, w, h);
      const mouth = mouthFor(species, expr);
      const y = -0.035;
      ctx.strokeStyle = DARK;
      ctx.lineWidth = 0.013;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0.05);
      ctx.lineTo(0, mouth[0] === 'open' || mouth[0] === 'o' ? y + 0.01 : y + 0.003);
      ctx.stroke();
      drawMouth(ctx, mouth, 0, y);
    });
  });
}
