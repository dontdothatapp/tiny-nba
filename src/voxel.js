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

// A mesh with a list of materials draws once per group, and a box has a
// group per side, even when four sides share a material. This regroups the
// sides by material, so [side, side, top, bottom, side, side] draws 3 times,
// not 6. The new geometry shares the box's vertex buffers (only the index is
// new) and is cached by which sides match, not by the materials themselves,
// so every player shares it. Returns { geometry, material } for a mesh.
export function byMaterial(geometry, materials) {
  if (!Array.isArray(materials)) return { geometry, material: materials };
  const unique = [...new Set(materials)];
  if (unique.length === 1) return { geometry, material: unique[0] };
  const slots = materials.map((m) => unique.indexOf(m));
  const regrouped = cached(`groups|${geometry.uuid}|${slots}`, () => {
    const g = new THREE.BufferGeometry();
    for (const name in geometry.attributes) g.setAttribute(name, geometry.attributes[name]);
    const src = geometry.index.array;
    const index = [];
    unique.forEach((_, u) => {
      const start = index.length;
      for (const side of geometry.groups) if (slots[side.materialIndex] === u) index.push(...src.subarray(side.start, side.start + side.count));
      g.addGroup(start, index.length - start, u);
    });
    g.setIndex(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
  return { geometry: regrouped, material: unique };
}

// UVs projected flat onto each side, in BoxGeometry's side order and
// orientation, so a texture covers a whole side, bevel and all.
const SIDE_UV = [
  (x, y, z, w, h, d) => [(d / 2 - z) / d, (y + h / 2) / h],
  (x, y, z, w, h, d) => [(z + d / 2) / d, (y + h / 2) / h],
  (x, y, z, w, h, d) => [(x + w / 2) / w, (d / 2 - z) / d],
  (x, y, z, w, h, d) => [(x + w / 2) / w, (z + d / 2) / d],
  (x, y, z, w, h, d) => [(x + w / 2) / w, (y + h / 2) / h],
  (x, y, z, w, h, d) => [(w / 2 - x) / w, (y + h / 2) / h],
];

// A box with rounded edges: a segmented box whose outer rings of vertices
// are pulled onto a corner of radius r (or [rx, ry, rz]), with smooth
// normals across it. `arc` segments go round each edge (1 is a soft bevel,
// 2 or 3 properly round). `top` gives the top edges their own, bigger
// radius, and `dome` bulges the top up (it needs `mid` segments across the
// flat middle to bend).
export function softBox(w, h, d, r, { arc = 1, mid = 1, top, dome = 0 } = {}) {
  const size = [w, h, d];
  const rad = (Array.isArray(r) ? r : [r, r, r]).map((v, a) => Math.min(v, size[a] / 2));
  const radTop = Math.min(top ?? rad[1], h / 2);
  return cached(`soft|${size}|${rad}|${radTop}|${arc}|${mid}|${dome}`, () => {
    const segs = arc * 2 + mid;
    const g = new THREE.BoxGeometry(1, 1, 1, segs, segs, segs);
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const flat = mid / (2 * segs); // where the flat middle of a side ends, in unit-box coordinates
    const perSide = (segs + 1) ** 2;
    const u = [0, 0, 0];
    const p = [0, 0, 0];
    const n = [0, 0, 0];
    const m = [0, 0, 0];
    const R = [0, 0, 0];
    const inner = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      u[0] = pos.getX(i);
      u[1] = pos.getY(i);
      u[2] = pos.getZ(i);
      R[0] = rad[0];
      R[1] = u[1] > 0 ? radTop : rad[1];
      R[2] = rad[2];
      for (let a = 0; a < 3; a++) {
        // Where it sits on the flat part, and how far round the corner, 0 to 1.
        inner[a] = Math.max(-1, Math.min(1, u[a] / flat)) * (size[a] / 2 - R[a]);
        n[a] = Math.abs(u[a]) > flat + 1e-6 ? (u[a] - Math.sign(u[a]) * flat) / (0.5 - flat) : 0;
      }
      const len = Math.hypot(n[0], n[1], n[2]);
      for (let a = 0; a < 3; a++) {
        p[a] = inner[a] + (n[a] / len) * R[a];
        m[a] = n[a] / len / R[a];
      }
      if (dome && n[1] > 0) {
        // Lift the middle of the top, easing to nothing (and flat) at its edges.
        const ax = w / 2 - R[0];
        const az = d / 2 - R[2];
        const X = inner[0] / ax;
        const Z = inner[2] / az;
        const fx = 1 - X * X;
        const fz = 1 - Z * Z;
        p[1] += dome * fx * fx * fz * fz;
        if (n[0] === 0 && n[2] === 0) {
          m[0] = ((4 * dome * X * fx * fz * fz) / ax) * m[1];
          m[2] = ((4 * dome * Z * fz * fx * fx) / az) * m[1];
        }
      }
      const ml = Math.hypot(m[0], m[1], m[2]);
      pos.setXYZ(i, p[0], p[1], p[2]);
      nor.setXYZ(i, m[0] / ml, m[1] / ml, m[2] / ml);
      const [tu, tv] = SIDE_UV[Math.floor(i / perSide)](p[0], p[1], p[2], w, h, d);
      uv.setXY(i, Math.max(0, Math.min(1, tu)), Math.max(0, Math.min(1, tv)));
    }
    return g;
  });
}

// Boxes that move together, merged into one geometry so they draw as one
// mesh. Each part is { geometry, material, matrix }: one material, or one
// per group of its geometry, and the matrix that puts it in place. Faces
// are grouped by material (one group per distinct material, in the order
// they first appear), so the mesh costs one draw per material. Pass the
// returned materials to the mesh. The geometry is cached by the exact
// parts and which faces share a material, so models built alike share it.
export function mergeParts(parts) {
  const materials = [];
  const slots = parts.map(({ geometry, material }) =>
    geometry.groups.map(({ materialIndex }) => {
      const m = Array.isArray(material) ? material[materialIndex] : material;
      const i = materials.indexOf(m);
      return i < 0 ? materials.push(m) - 1 : i;
    }),
  );
  const key = parts.map((p, i) => `${p.geometry.id}|${p.matrix.elements}|${slots[i]}`).join(';');
  const geometry = cached(`merge|${key}`, () => {
    const count = parts.reduce((n, p) => n + p.geometry.attributes.position.count, 0);
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const bySlot = materials.map(() => []);
    const v = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    let base = 0;
    parts.forEach(({ geometry: g, matrix }, i) => {
      const { position, normal } = g.attributes;
      normalMatrix.getNormalMatrix(matrix);
      for (let j = 0; j < position.count; j++) {
        v.fromBufferAttribute(position, j).applyMatrix4(matrix).toArray(pos, (base + j) * 3);
        v.fromBufferAttribute(normal, j).applyMatrix3(normalMatrix).normalize().toArray(nor, (base + j) * 3);
      }
      uv.set(g.attributes.uv.array, base * 2);
      g.groups.forEach(({ start, count: n }, k) => {
        const out = bySlot[slots[i][k]];
        for (let j = start; j < start + n; j++) out.push(g.index.getX(j) + base);
      });
      base += position.count;
    });
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    let start = 0;
    bySlot.forEach((list, slot) => {
      merged.addGroup(start, list.length, slot);
      start += list.length;
    });
    merged.setIndex(bySlot.flat());
    return merged;
  });
  return { geometry, materials };
}

// A smooth (not pixel-art) canvas texture, for faces and clothes.
export function paintTexture(w, h, draw) {
  const t = new THREE.CanvasTexture(pixelCanvas(w, h, draw));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
