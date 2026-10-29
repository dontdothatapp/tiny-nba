import { pixelTexture } from './voxel.js';

// Blocky animal villagers. Sizes are metres for a player-sized animal; the
// crowd reuses the same parts at a smaller scale.
export const HEAD = { w: 0.86, h: 0.76, d: 0.78 };

const PINK = '#ff9fb0';
const DARK = '#2b2230';

// Extra blocks per species, positioned relative to the head's centre.
// color: 'fur' | 'light' (lighter fur) | 'dark' | hex
export const SPECIES = {
  cat: {
    furs: ['#f6a55a', '#b9b3c9', '#f3eee6', '#6a6675'],
    mouth: 'cat',
    parts: [
      { size: [0.2, 0.22, 0.14], at: [-0.27, 0.47, 0.02], rotZ: 0.3, color: 'fur', ear: -1 },
      { size: [0.2, 0.22, 0.14], at: [0.27, 0.47, 0.02], rotZ: -0.3, color: 'fur', ear: 1 },
      { size: [0.1, 0.11, 0.02], at: [-0.27, 0.46, 0.09], rotZ: 0.3, color: PINK, ear: -1 },
      { size: [0.1, 0.11, 0.02], at: [0.27, 0.46, 0.09], rotZ: -0.3, color: PINK, ear: 1 },
    ],
    tail: [{ size: [0.09, 0.42, 0.09], at: [0, 0.18, -0.06], rotX: -0.55, color: 'fur' }],
  },
  bear: {
    furs: ['#b07a4f', '#d9a066', '#8b6a55'],
    mouth: 'none',
    parts: [
      { size: [0.22, 0.2, 0.16], at: [-0.34, 0.42, -0.04], color: 'fur', ear: -1 },
      { size: [0.22, 0.2, 0.16], at: [0.34, 0.42, -0.04], color: 'fur', ear: 1 },
      { size: [0.34, 0.22, 0.1], at: [0, -0.15, 0.43], color: 'light' },
      { size: [0.14, 0.08, 0.04], at: [0, -0.09, 0.49], color: DARK },
    ],
    tail: [{ size: [0.14, 0.14, 0.12], at: [0, 0.02, -0.04], color: 'fur' }],
  },
  rabbit: {
    furs: ['#f7f3ee', '#f1cfc2', '#dcc6ab'],
    mouth: 'rabbit',
    parts: [
      { size: [0.14, 0.5, 0.12], at: [-0.18, 0.62, -0.05], rotZ: 0.08, color: 'fur', ear: -1 },
      { size: [0.14, 0.5, 0.12], at: [0.18, 0.62, -0.05], rotZ: -0.08, color: 'fur', ear: 1 },
      { size: [0.07, 0.36, 0.02], at: [-0.18, 0.62, 0.02], rotZ: 0.08, color: PINK, ear: -1 },
      { size: [0.07, 0.36, 0.02], at: [0.18, 0.62, 0.02], rotZ: -0.08, color: PINK, ear: 1 },
    ],
    tail: [{ size: [0.18, 0.18, 0.16], at: [0, 0.02, -0.06], color: '#ffffff' }],
  },
  frog: {
    furs: ['#8fd16a', '#6fc1a0', '#b4d86a'],
    mouth: 'frog',
    parts: [
      { size: [0.26, 0.22, 0.26], at: [-0.24, 0.46, 0.16], color: 'fur' },
      { size: [0.26, 0.22, 0.26], at: [0.24, 0.46, 0.16], color: 'fur' },
      { size: [0.1, 0.1, 0.03], at: [-0.24, 0.47, 0.3], color: DARK },
      { size: [0.1, 0.1, 0.03], at: [0.24, 0.47, 0.3], color: DARK },
    ],
  },
  duck: {
    furs: ['#fff1b8', '#ffffff', '#f6e7c8'],
    mouth: 'none',
    parts: [
      { size: [0.36, 0.12, 0.22], at: [0, -0.12, 0.48], color: '#ff9f2e' },
      { size: [0.08, 0.16, 0.08], at: [0, 0.45, 0], color: 'fur', ear: 1 },
    ],
    tail: [{ size: [0.24, 0.06, 0.16], at: [0, 0.08, -0.06], rotX: -0.6, color: 'fur' }],
  },
  pig: {
    furs: ['#ffb7c5', '#f6c3b0'],
    mouth: 'none',
    parts: [
      { size: [0.3, 0.2, 0.1], at: [0, -0.12, 0.43], color: '#f58fa6' },
      { size: [0.05, 0.07, 0.02], at: [-0.06, -0.12, 0.485], color: '#b8566c' },
      { size: [0.05, 0.07, 0.02], at: [0.06, -0.12, 0.485], color: '#b8566c' },
      { size: [0.22, 0.16, 0.1], at: [-0.3, 0.42, 0.05], rotZ: 0.5, color: 'fur', ear: -1 },
      { size: [0.22, 0.16, 0.1], at: [0.3, 0.42, 0.05], rotZ: -0.5, color: 'fur', ear: 1 },
    ],
    tail: [{ size: [0.08, 0.08, 0.12], at: [0, 0.06, -0.05], color: '#f58fa6' }],
  },
  dog: {
    furs: ['#e2b07a', '#c98d5a', '#f3e2c7'],
    mouth: 'none',
    parts: [
      { size: [0.14, 0.38, 0.26], at: [-0.5, 0.02, -0.02], color: 'dark', ear: -1 },
      { size: [0.14, 0.38, 0.26], at: [0.5, 0.02, -0.02], color: 'dark', ear: 1 },
      { size: [0.34, 0.22, 0.12], at: [0, -0.15, 0.44], color: 'light' },
      { size: [0.14, 0.08, 0.04], at: [0, -0.09, 0.51], color: DARK },
    ],
    tail: [{ size: [0.1, 0.3, 0.1], at: [0, 0.12, -0.05], rotX: -0.7, color: 'fur' }],
  },
};

export const SPECIES_NAMES = Object.keys(SPECIES);

export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  const r = f(n >> 16);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export function partColor(role, fur) {
  if (role === 'fur') return fur;
  if (role === 'light') return shade(fur, 0.45);
  if (role === 'dark') return shade(fur, -0.3);
  return role;
}

// Face on the front of the head, 16x14 px. A white fur base lets the crowd
// tint one texture per species with instance colours.
const faceCache = new Map();
export function faceTexture(species, expr = 'normal', fur = '#ffffff') {
  const key = `${species}|${expr}|${fur}`;
  if (faceCache.has(key)) return faceCache.get(key);
  const mouth = SPECIES[species].mouth;
  const tex = pixelTexture(16, 14, ({ px, rect }) => {
    rect(0, 0, 16, 14, fur);
    const eye = (x0) => {
      if (expr === 'happy') {
        px(x0 - 1, 7, DARK);
        px(x0, 6, DARK);
        px(x0 + 1, 6, DARK);
        px(x0 + 2, 7, DARK);
      } else if (expr === 'shock') {
        rect(x0, 5, 2, 3, DARK);
        px(x0, 5, '#ffffff');
      } else if (expr === 'dizzy') {
        px(x0 - 1, 5, DARK);
        px(x0 + 1, 5, DARK);
        px(x0, 6, DARK);
        px(x0 - 1, 7, DARK);
        px(x0 + 1, 7, DARK);
      } else if (expr === 'sad') {
        rect(x0, 7, 2, 1, DARK);
        px(x0 + (x0 < 8 ? -1 : 2), 6, DARK);
      } else if (expr === 'blink') {
        rect(x0 - 1, 7, 4, 1, DARK);
      } else {
        rect(x0, 6, 2, 2, DARK);
        px(x0, 6, '#ffffff');
      }
    };
    eye(4);
    eye(10);
    rect(2, 9, 2, 1, PINK);
    rect(12, 9, 2, 1, PINK);
    if (expr === 'happy' || expr === 'shock') {
      if (mouth !== 'none') {
        rect(7, 10, 2, 2, expr === 'happy' ? '#e0475f' : DARK);
      }
    } else if (expr === 'sad') {
      px(14, 3, '#7cc8ff');
      px(14, 4, '#7cc8ff');
      if (mouth !== 'none') rect(7, 11, 2, 1, DARK);
    } else if (mouth === 'cat') {
      rect(7, 9, 2, 1, '#f07a92');
      px(6, 10, DARK);
      px(7, 11, DARK);
      px(8, 11, DARK);
      px(9, 10, DARK);
    } else if (mouth === 'rabbit') {
      rect(7, 10, 2, 1, DARK);
      rect(7, 11, 2, 1, '#ffffff');
    } else if (mouth === 'frog') {
      rect(4, 10, 8, 1, DARK);
    }
  });
  faceCache.set(key, tex);
  return tex;
}
