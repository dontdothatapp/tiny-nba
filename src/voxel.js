import * as THREE from 'three';

// Small pixel-art toolkit: every texture is a tiny canvas drawn pixel by pixel
// and sampled with nearest filtering, so blocks stay crisp up close.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pixelCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const px = (x, y, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  const rect = (x, y, rw, rh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
  };
  draw({ ctx, px, rect, w, h });
  return c;
}

export function toTexture(canvas, { repeat = null } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function pixelTexture(w, h, draw, opts) {
  return toTexture(pixelCanvas(w, h, draw), opts);
}

// Fill with a random mix of colours (a Minecraft-style speckle).
export function speckle({ px, w, h }, colors, seed, y0 = 0, y1 = h) {
  const r = rng(seed);
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) px(x, y, colors[Math.floor(r() * colors.length)]);
}

// 3x5 pixel digits for jersey numbers and the like.
const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001001001001',
  '111101111101111',
  '111101111001111',
];

export function drawNumber({ rect }, n, cx, top, scale, color) {
  const s = String(n);
  const w = s.length * 4 * scale - scale;
  let x0 = Math.round(cx - w / 2);
  for (const ch of s) {
    const bits = DIGITS[+ch];
    for (let i = 0; i < 15; i++) {
      if (bits[i] === '1') rect(x0 + (i % 3) * scale, top + Math.floor(i / 3) * scale, scale, scale, color);
    }
    x0 += 4 * scale;
  }
}

const cache = new Map();
function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

export const BLOCK = {
  grassTop: () =>
    cached('grassTop', () => pixelTexture(16, 16, (g) => speckle(g, ['#86d466', '#7bcb5c', '#92dc72', '#74c257', '#8ad86a'], 11))),
  grassSide: () =>
    cached('grassSide', () =>
      pixelTexture(16, 16, (g) => {
        speckle(g, ['#b8875a', '#a97a4f', '#c39463', '#9d7047'], 12);
        const r = rng(13);
        for (let x = 0; x < 16; x++) {
          const depth = 3 + Math.floor(r() * 3);
          for (let y = 0; y < depth; y++) g.px(x, y, ['#86d466', '#7bcb5c', '#92dc72'][Math.floor(r() * 3)]);
        }
      }),
    ),
  dirt: () => cached('dirt', () => pixelTexture(16, 16, (g) => speckle(g, ['#b8875a', '#a97a4f', '#c39463', '#9d7047'], 14))),
  clay: () => cached('clay', () => pixelTexture(16, 16, (g) => speckle(g, ['#a0715a', '#946650', '#ab7c63', '#8a5f4b', '#b38a6d'], 15))),
  leaves: () =>
    cached('leaves', () => pixelTexture(16, 16, (g) => speckle(g, ['#5fbf5a', '#4fae4c', '#6ccc63', '#58b553', '#7ad66c'], 16))),
  log: () =>
    cached('log', () =>
      pixelTexture(16, 16, (g) => {
        const r = rng(17);
        for (let x = 0; x < 16; x++) {
          const base = x % 4 === 0 ? '#7a5434' : '#93673f';
          for (let y = 0; y < 16; y++) g.px(x, y, r() < 0.15 ? '#a77a4c' : base);
        }
      }),
    ),
  planks: () =>
    cached('planks', () =>
      pixelTexture(16, 16, (g) => {
        const r = rng(18);
        const tones = ['#e6b98a', '#dcae7d', '#e9c093'];
        for (let row = 0; row < 4; row++) {
          const tone = tones[row % 3];
          for (let y = row * 4; y < row * 4 + 4; y++) {
            for (let x = 0; x < 16; x++) g.px(x, y, r() < 0.1 ? '#d4a370' : tone);
          }
          for (let x = 0; x < 16; x++) g.px(x, row * 4 + 3, '#c4925f');
          const seam = (row * 7 + 3) % 16;
          for (let y = row * 4; y < row * 4 + 3; y++) g.px(seam, y, '#c4925f');
        }
      }),
    ),
  whitePlanks: () =>
    cached('whitePlanks', () =>
      pixelTexture(16, 16, (g) => {
        g.rect(0, 0, 16, 16, '#fbf6ec');
        for (let row = 0; row < 4; row++) for (let x = 0; x < 16; x++) g.px(x, row * 4 + 3, '#eadfcb');
      }),
    ),
};

export function lambert(map, extra = {}) {
  return new THREE.MeshLambertMaterial({ map, ...extra });
}

export function flat(color, extra = {}) {
  return new THREE.MeshLambertMaterial({ color, ...extra });
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
