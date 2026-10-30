import * as THREE from 'three';
import { COURT, HOOPS, MODS, damp } from './config.js';
import { BLOCK, UNIT_BOX, byMaterial, rng, lambert, flat, pixelTexture, toTexture, speckle } from './voxel.js';
import { HEAD, SPECIES, SPECIES_NAMES, faceTexture, partColor } from './animals.js';
import { addLights } from './lighting.js';

const PX = 16; // court texture pixels per metre, like a Minecraft block
const FLOOR = { x0: -8, x1: 8, z0: -0.75, z1: COURT.length + 0.75 };

const hexToRgb = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// The court: a full court of plank boards, pastel painted keys and 1-pixel
// lines, drawn pixel by pixel. Both halves are marked the same way.
function courtCanvas() {
  const W = (FLOOR.x1 - FLOOR.x0) * PX;
  const H = (FLOOR.z1 - FLOOR.z0) * PX;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const r = rng(7);
  const boardTones = ['#e8bd8c', '#e1b37f', '#ebc497', '#dcac77'].map(hexToRgb);
  const seam = hexToRgb('#c99561');
  const frame = hexToRgb('#c98f5a');
  const keyPaint = hexToRgb('#8fcff0');
  const arcPaint = hexToRgb('#f6d9a8');
  const line = hexToRgb('#fff8e6');
  const paw = hexToRgb('#ff9ec7');
  const { hoop, arcR, cornerX, arcCornerZ, halfW, depth, length, keyHalfW, keyDepth } = COURT;
  const s = 1 / PX;
  const ring = (x, z, cx, cz, R) => Math.abs(Math.hypot(x - cx, z - cz) - R) < s * 0.6;
  const boardOffset = [];
  for (let b = 0; b < W / 4; b++) boardOffset.push(Math.floor(r() * 40));

  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const x = FLOOR.x0 + (px + 0.5) * s;
      const zw = FLOOR.z0 + (py + 0.5) * s;
      // The far half is our half mirrored.
      const z = zw > depth ? length - zw : zw;
      const b = Math.floor(px / 4);
      let col = boardTones[(b * 7) % boardTones.length];
      if (px % 4 === 3 || (py + boardOffset[b]) % 40 === 0) col = seam;
      else if (r() < 0.07) col = mix(col, seam, 0.5);

      const inside = Math.abs(x) <= halfW && zw >= 0 && zw <= length;
      if (!inside) col = mix(col, frame, 0.75);
      else {
        const dh = Math.hypot(x - hoop.x, z - hoop.z);
        const inArc = z < arcCornerZ ? Math.abs(x) < cornerX : dh < arcR;
        if (inArc) col = mix(col, arcPaint, 0.35);
        if (Math.abs(x) < keyHalfW && z < keyDepth) col = mix(col, keyPaint, 0.82);
        // A big paw print in the centre circle.
        const pad = ((x / 0.55) ** 2 + ((zw - depth - 0.25) / 0.42) ** 2) < 1;
        const toe = [[-0.56, -0.45], [-0.19, -0.68], [0.19, -0.68], [0.56, -0.45]].some(([tx, tz]) => Math.hypot(x - tx, zw - depth - tz) < 0.19);
        if (pad || toe) col = mix(col, paw, 0.6);
        const lineHit =
          Math.abs(x) > halfW - s ||
          z < s ||
          Math.abs(zw - depth) < s * 0.5 ||
          (Math.abs(Math.abs(x) - keyHalfW) < s * 0.5 && z < keyDepth) ||
          (Math.abs(z - keyDepth) < s * 0.5 && Math.abs(x) < keyHalfW) ||
          ring(x, z, 0, keyDepth, COURT.ftR) ||
          (z > hoop.z && ring(x, z, hoop.x, hoop.z, COURT.restrictedR)) ||
          (z >= arcCornerZ && ring(x, z, hoop.x, hoop.z, arcR)) ||
          (z < arcCornerZ && Math.abs(Math.abs(x) - cornerX) < s * 0.5) ||
          ring(x, zw, 0, depth, 1.8);
        if (lineHit) col = line;
      }
      const i = (py * W + px) * 4;
      img.data[i] = col[0];
      img.data[i + 1] = col[1];
      img.data[i + 2] = col[2];
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// The 2-point line as a flat ribbon, flashed when you need to take it back.
function arcRibbon() {
  const { hoop, arcR, cornerX, arcCornerZ } = COURT;
  const pts = [[-cornerX, 0], [-cornerX, arcCornerZ]];
  const a0 = Math.atan2(arcCornerZ - hoop.z, -cornerX);
  const a1 = Math.atan2(arcCornerZ - hoop.z, cornerX);
  for (let i = 1; i < 48; i++) {
    const a = a0 + ((a1 - a0) * i) / 48;
    pts.push([hoop.x + Math.cos(a) * arcR, hoop.z + Math.sin(a) * arcR]);
  }
  pts.push([cornerX, arcCornerZ], [cornerX, 0]);
  const w = 0.14;
  const pos = [];
  const idx = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    pos.push(p[0] - tz * w, 0.04, p[1] + tx * w, p[0] + tz * w, 0.04, p[1] - tx * w);
    if (i > 0) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ color: '#ffe45c', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.renderOrder = 2;
  return mesh;
}

// An InstancedMesh whose box sides draw once per material, not once per side.
function instancedMesh(geo, mat, count) {
  const { geometry, material } = byMaterial(geo, mat);
  return new THREE.InstancedMesh(geometry, material, count);
}

function instanced(geo, mat, list, { cast = false, receive = true, colors = null } = {}) {
  const m = instancedMesh(geo, mat, Math.max(1, list.length));
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  list.forEach((b, i) => {
    q.setFromEuler(new THREE.Euler(b.rx || 0, b.ry || 0, b.rz || 0));
    mtx.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx ?? 1, b.sy ?? 1, b.sz ?? 1));
    m.setMatrixAt(i, mtx);
    if (colors) m.setColorAt(i, col.set(b.color));
  });
  m.count = list.length;
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// ---------------------------------------------------------------- terrain --

const STONE = () => pixelTexture(16, 16, (g) => speckle(g, ['#8f8a99', '#837e8e', '#9b97a5', '#7a7686', '#a5a1ae'], 19));

function buildIsland(group) {
  const r = rng(42);
  const noise = new Map();
  const n = (i, j) => {
    const k = `${i},${j}`;
    if (!noise.has(k)) noise.set(k, r());
    return noise.get(k);
  };
  // The near side (towards the camera) ends a few steps past the court, so
  // you can see the island's edge and the sky under it; the far side runs
  // on behind the stands and trees.
  const shape = (i, j) => Math.abs(i / (i < 0 ? 10.6 : 17)) ** 3.6 + Math.abs((j - 12.5) / 24.5) ** 3.2;
  const underCourt = (i, j) => Math.abs(i) <= 9 && j >= -2 && j <= COURT.length + 3;
  const cells = new Map();
  for (let i = -12; i <= 18; i++) {
    for (let j = -14; j <= 40; j++) {
      const sh = Math.min(shape(i, j) + n(i, j) * 0.12, underCourt(i, j) ? 0.97 : 9);
      if (sh >= 1) continue;
      // Gentle hills only behind the stands and on the far right, so they
      // never block the camera.
      let h = 0;
      if ((j <= -7 || j >= 35 || i >= 14) && sh > 0.35) h = n(i + 50, j) < 0.55 ? 1 : 0;
      if ((j <= -9 || j >= 36 || i >= 16) && sh > 0.55 && n(i, j + 50) < 0.4) h = 2;
      // Underneath it narrows into a deep, rocky point.
      const depth = Math.max(1, Math.round(1 + (1 - sh) ** 0.8 * 13 + n(i - 50, j) * 2));
      cells.set(`${i},${j}`, { i, j, h, depth });
    }
  }
  // A little pond at the back edge that spills over as a waterfall.
  const pond = { cells: [], falls: [] };
  for (let i = 6; i <= 8; i++) {
    let edge = Infinity;
    for (const c of cells.values()) if (c.i === i) edge = Math.min(edge, c.j);
    for (let j = edge; j <= edge + 2; j++) {
      const c = cells.get(`${i},${j}`);
      if (!c) continue;
      c.h = 0;
      c.pond = true;
      pond.cells.push({ x: i, z: j });
    }
    pond.falls.push({ x: i, z: edge - 0.5 });
  }
  const grass = [];
  const dirt = [];
  const clay = [];
  const stone = [];
  const vines = [];
  const leaves = [];
  const depthAt = (i, j) => cells.get(`${i},${j}`)?.depth ?? 0;
  for (const c of cells.values()) {
    if (!c.pond) for (let y = 0; y <= c.h; y++) (y === c.h ? grass : dirt).push({ x: c.i, y: y - 0.5, z: c.j });
    // Underside: only blocks you could ever see.
    for (let k = 1; k <= c.depth; k++) {
      const exposed =
        k === c.depth ||
        depthAt(c.i + 1, c.j) < k ||
        depthAt(c.i - 1, c.j) < k ||
        depthAt(c.i, c.j + 1) < k ||
        depthAt(c.i, c.j - 1) < k;
      if (!exposed) continue;
      (k <= 2 ? dirt : k <= 6 ? clay : stone).push({ x: c.i, y: -0.5 - k, z: c.j });
    }
    // Vines hanging off the edge into the sky.
    if (c.h || c.pond) continue;
    const out = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([di, dj]) => !cells.has(`${c.i + di},${c.j + dj}`));
    if (!out || n(c.i + 90, c.j) > 0.42) continue;
    const len = 1.2 + n(c.i, c.j - 90) * 3.4;
    const x = c.i + out[0] * 0.54;
    const z = c.j + out[1] * 0.54;
    vines.push({ x, y: -len / 2, z, sx: 0.09, sy: len, sz: 0.09 });
    for (let y = 0.4; y < len; y += 0.55) {
      const s = (y / 0.55) % 2 < 1 ? 1 : -1;
      leaves.push({ x: x + out[1] * 0.1 * s, y: -y, z: z + out[0] * 0.1 * s, sx: 0.2, sy: 0.14, sz: 0.2 });
    }
  }
  const side = lambert(BLOCK.grassSide());
  const grassMats = [side, side, lambert(BLOCK.grassTop()), lambert(BLOCK.dirt()), side, side];
  group.add(instanced(UNIT_BOX, grassMats, grass));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.dirt()), dirt));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.clay()), clay, { receive: false }));
  group.add(instanced(UNIT_BOX, lambert(STONE()), stone, { receive: false }));
  group.add(instanced(UNIT_BOX, flat('#4f9a43'), vines, { receive: false }));
  group.add(instanced(UNIT_BOX, flat('#6cc04a'), leaves, { receive: false }));
  return { cells, pond, top: (i, j) => (cells.get(`${i},${j}`)?.pond ? -1 : cells.get(`${i},${j}`)?.h ?? -99) };
}

function waterTexture(foam) {
  const t = pixelTexture(16, 16, ({ px }) => {
    const r = rng(foam ? 61 : 60);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        let c = ['#6cc3f0', '#7fcff5', '#62b8ea'][Math.floor(r() * 3)];
        if (foam ? (x * 7 + y * 3) % 11 === 0 || r() < 0.08 : (y + Math.floor(x / 4)) % 6 === 0) c = '#e8f8ff';
        px(x, y, c);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function buildWater(group, pond) {
  const surface = waterTexture(false);
  const fall = waterTexture(true);
  fall.repeat.set(1, 10);
  const mat = new THREE.MeshLambertMaterial({ map: surface, transparent: true, opacity: 0.9, emissive: '#2a6f9a', emissiveIntensity: 0.25 });
  const pondMesh = instanced(UNIT_BOX, mat, pond.cells.map((c) => ({ x: c.x, y: -0.56, z: c.z, sy: 0.88 })));
  group.add(pondMesh);
  const fallMat = new THREE.MeshLambertMaterial({ map: fall, transparent: true, opacity: 0.88, emissive: '#2a6f9a', emissiveIntensity: 0.35, side: THREE.DoubleSide });
  for (const f of pond.falls) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 16), fallMat);
    plane.position.set(f.x, -8.1, f.z);
    group.add(plane);
  }
  // Lily pads and foam bubbles where the water tips over.
  const pads = pond.cells.filter((_, i) => i % 3 === 1).map((c) => ({ x: c.x + 0.15, y: -0.1, z: c.z - 0.1, sx: 0.42, sy: 0.04, sz: 0.42, ry: c.x }));
  group.add(instanced(UNIT_BOX, flat('#5fbf5a'), pads));
  const foam = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.4 }), 24);
  group.add(foam);
  const bubbles = Array.from({ length: 24 }, (_, i) => ({ f: pond.falls[i % pond.falls.length], off: Math.random() * 2, dx: Math.random() - 0.5 }));
  const m = new THREE.Matrix4();
  return (t, dt) => {
    surface.offset.x += dt * 0.08;
    fall.offset.y += dt * 1.6;
    bubbles.forEach((b, i) => {
      const k = (t * 0.7 + b.off) % 2;
      const s = 0.18 * (1 - k / 2);
      m.makeScale(s, s, s);
      m.setPosition(b.f.x + b.dx * 0.9, -0.1 - k * 2.2, b.f.z - 0.12 - k * 0.15);
      foam.setMatrixAt(i, m);
    });
    foam.instanceMatrix.needsUpdate = true;
  };
}

// Pennant bunting strung above the stands.
function buildBunting(group) {
  const strings = [
    { a: [-7.4, 5.2, -2.8], b: [7.4, 5.2, -2.8] },
    { a: [9.7, 5.0, -0.6], b: [9.7, 5.0, 13.6] },
    { a: [9.7, 5.0, 13.6], b: [9.7, 5.0, 27.8] },
  ];
  const colors = ['#ff9ec7', '#ffd23f', '#8fcff0', '#9be0a8', '#c9a7ff', '#ffa53b'];
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.42, 0], 3));
  tri.computeVertexNormals();
  const flags = [];
  const poles = [];
  const ropeMat = new THREE.LineBasicMaterial({ color: '#6b4423' });
  for (const st of strings) {
    const n = Math.round(Math.hypot(st.b[0] - st.a[0], st.b[2] - st.a[2]) / 0.75);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const p = new THREE.Vector3(st.a[0] + (st.b[0] - st.a[0]) * k, st.a[1] - Math.sin(k * Math.PI) * 0.8, st.a[2] + (st.b[2] - st.a[2]) * k);
      pts.push(p);
      if (i > 0 && i < n) flags.push({ p, yaw: Math.atan2(st.b[2] - st.a[2], st.b[0] - st.a[0]), color: colors[flags.length % colors.length], ph: i * 0.7 });
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ropeMat));
    for (const e of [st.a, st.b]) poles.push({ x: e[0], y: e[1] / 2, z: e[2], sx: 0.22, sy: e[1], sz: 0.22 });
  }
  group.add(instanced(UNIT_BOX, lambert(BLOCK.log()), poles, { cast: true }));
  const mesh = new THREE.InstancedMesh(tri, new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), flags.length);
  const col = new THREE.Color();
  flags.forEach((f, i) => mesh.setColorAt(i, col.set(f.color)));
  group.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  return (t) => {
    flags.forEach((f, i) => {
      e.set(Math.sin(t * 2.2 + f.ph) * 0.35, -f.yaw, 0, 'YXZ');
      q.setFromEuler(e);
      m.compose(f.p, q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

// Grass that isn't court or stands.
function isFree(island, x, z) {
  const nearCourt = Math.abs(x) < 9 && z > -1.5 && z < COURT.length + 1.5;
  const stands = (z < -2.5 && z > -6.8 && Math.abs(x) < 8) || (x > 9.6 && x < 13.6 && z > 0 && z < COURT.length) || (z > 30.5 && z < 34.8 && Math.abs(x) < 8);
  return !nearCourt && !stands && island.top(Math.round(x), Math.round(z)) === 0;
}

function freeGrass(island, r, tries = 400) {
  for (let k = 0; k < tries; k++) {
    const x = -16 + r() * 32;
    const z = -10 + r() * 47;
    if (isFree(island, x, z)) return { x, z };
  }
  return { x: 0, z: -9 };
}

function buildButterflies(group, island) {
  const r = rng(77);
  const colors = ['#ff9ec7', '#ffd23f', '#8fcff0', '#ffffff', '#c9a7ff', '#ffa53b', '#9be0a8'];
  const flies = colors.map((color, i) => ({ ...freeGrass(island, r), color, ph: i * 1.3, rad: 0.8 + r() * 1.2, sp: 0.5 + r() * 0.5 }));
  const wings = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff', { side: THREE.DoubleSide }), flies.length * 2);
  const col = new THREE.Color();
  flies.forEach((f, i) => {
    wings.setColorAt(i * 2, col.set(f.color));
    wings.setColorAt(i * 2 + 1, col.set(f.color));
  });
  group.add(wings);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(0.2, 0.02, 0.15);
  return (t) => {
    flies.forEach((f, i) => {
      const a = t * f.sp + f.ph;
      v.set(f.x + Math.sin(a) * f.rad, 0.7 + Math.sin(a * 2.3) * 0.35, f.z + Math.cos(a * 1.4) * f.rad);
      const heading = Math.atan2(Math.cos(a) * f.rad, -Math.sin(a * 1.4) * f.rad * 1.4);
      const flap = 0.3 + Math.abs(Math.sin(t * 18 + f.ph)) * 1.0;
      for (const side of [-1, 1]) {
        e.set(0, heading, side * flap, 'YXZ');
        q.setFromEuler(e);
        const off = new THREE.Vector3(side * 0.1, 0, 0).applyQuaternion(q);
        m.compose(off.add(v), q, sc);
        wings.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m);
      }
    });
    wings.instanceMatrix.needsUpdate = true;
  };
}

function buildMushrooms(group, island) {
  const r = rng(88);
  const capTex = pixelTexture(8, 8, ({ rect, px }) => {
    rect(0, 0, 8, 8, '#ff5a5a');
    for (const [x, y] of [[1, 1], [5, 2], [2, 5], [6, 6]]) {
      px(x, y, '#ffffff');
      px(x + 1, y, '#ffffff');
    }
  });
  const stems = [];
  const caps = [];
  for (let k = 0; k < 12; k++) {
    const { x, z } = freeGrass(island, r);
    const s = 0.7 + r() * 0.6;
    stems.push({ x, y: 0.1 * s, z, sx: 0.12 * s, sy: 0.2 * s, sz: 0.12 * s });
    caps.push({ x, y: 0.24 * s, z, sx: 0.32 * s, sy: 0.12 * s, sz: 0.32 * s });
  }
  group.add(instanced(UNIT_BOX, flat('#fff3d6'), stems, { cast: true }));
  group.add(instanced(UNIT_BOX, lambert(capTex), caps, { cast: true }));
}

// Little islands floating in the distance.
function buildSkyIslands(group) {
  const spots = [
    [58, 7, -22, 1],
    [40, 13, -52, 0.8],
    [12, 4, -66, 1.1],
    [72, -3, 12, 0.9],
  ];
  const side = lambert(BLOCK.grassSide());
  const grassMats = [side, side, lambert(BLOCK.grassTop()), lambert(BLOCK.dirt()), side, side];
  const islands = spots.map(([x, y, z, s], n) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    const top = [];
    const under = [];
    const leaves = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) top.push({ x: i, y: -0.5, z: j });
    for (let i = -1; i <= 0; i++) for (let j = -1; j <= 0; j++) under.push({ x: i + 0.5, y: -1.5, z: j + 0.5 });
    under.push({ x: 0, y: -2.5, z: 0 });
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) leaves.push({ x: i * 0.8, y: 2.3, z: j * 0.8, sx: 0.8, sy: 0.8, sz: 0.8 });
    leaves.push({ x: 0, y: 3.0, z: 0, sx: 0.8, sy: 0.8, sz: 0.8 });
    g.add(instanced(UNIT_BOX, grassMats, top));
    g.add(instanced(UNIT_BOX, lambert(BLOCK.dirt()), under));
    g.add(instanced(UNIT_BOX, lambert(BLOCK.log()), [{ x: 0, y: 0.9, z: 0, sx: 0.4, sy: 1.8, sz: 0.4 }]));
    g.add(instanced(UNIT_BOX, lambert(BLOCK.leaves()), leaves));
    group.add(g);
    return { g, y, ph: n * 1.7 };
  });
  return (t) => {
    for (const i of islands) i.g.position.y = i.y + Math.sin(t * 0.4 + i.ph) * 0.6;
  };
}

// Little chunks of island drifting around the edges, bobbing slowly.
function buildFloatingRocks(group) {
  const r = rng(31);
  const spots = [
    [-13.5, -4, -2.5], [-14.5, 6, -5], [-12.8, 13, -3], [-15.5, 20, -6.5], [-13, 27, -2.2], [-14, 34, -4.5],
    [-8, -15, -3.5], [6, -16, -6], [-6, 41, -4], [8, 42, -2.8], [20, 2, -4], [20.5, 22, -5.5],
  ];
  const rocks = spots.map(([x, z, y]) => ({ x, y, z, s: 0.7 + r() * 0.9, ph: r() * 6, spin: r() * Math.PI }));
  const side = lambert(BLOCK.grassSide());
  const tops = instancedMesh(UNIT_BOX, [side, side, lambert(BLOCK.grassTop()), lambert(BLOCK.dirt()), side, side], rocks.length);
  const under = new THREE.InstancedMesh(UNIT_BOX, lambert(BLOCK.clay()), rocks.length * 2);
  group.add(tops, under);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  return (t) => {
    rocks.forEach((k, i) => {
      const y = k.y + Math.sin(t * 0.5 + k.ph) * 0.3;
      q.setFromAxisAngle(Y, k.spin + Math.sin(t * 0.2 + k.ph) * 0.1);
      tops.setMatrixAt(i, m.compose(v.set(k.x, y, k.z), q, sc.set(k.s, k.s * 0.6, k.s)));
      under.setMatrixAt(i * 2, m.compose(v.set(k.x, y - k.s * 0.6, k.z), q, sc.set(k.s * 0.75, k.s * 0.6, k.s * 0.75)));
      under.setMatrixAt(i * 2 + 1, m.compose(v.set(k.x, y - k.s * 1.1, k.z), q, sc.set(k.s * 0.4, k.s * 0.4, k.s * 0.4)));
    });
    tops.instanceMatrix.needsUpdate = true;
    under.instanceMatrix.needsUpdate = true;
  };
}

// A soft floor of cloud far below the island, out to the horizon, turning
// very slowly.
function buildCloudSea(group) {
  const r = rng(77);
  const puffs = [];
  for (let k = 0; k < 320; k++) {
    const a = r() * Math.PI * 2;
    const rad = 4 + r() ** 0.7 * 92;
    puffs.push({ x: Math.cos(a) * rad, y: -17 - r() * 3, z: Math.sin(a) * rad, sx: 4 + r() * 7, sy: 1.2 + r() * 2, sz: 4 + r() * 6 });
  }
  const sea = new THREE.Group();
  sea.position.set(0, 0, 12.5);
  sea.add(instanced(UNIT_BOX, flat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.45 }), puffs, { receive: false }));
  group.add(sea);
  return (dt) => {
    sea.rotation.y += dt * 0.004;
  };
}

function buildTrees(group, island) {
  const spots = [
    [-9, -8],
    [-5, -9],
    [4, -9],
    [10, -8],
    [15, -2],
    [15, 4],
    [14, 10],
    [15, 17],
    [15, 23],
    [13, 30],
    [6, 35],
    [-5, 35],
    [-9, 32],
  ];
  const trunks = [];
  const leaves = [];
  const fruit = [];
  const fruitColors = ['#ff5a5a', '#ffa53b', '#ffd23f', '#c66bff', '#ff7fb0'];
  const r = rng(9);
  spots.forEach(([i, j], t) => {
    const base = Math.max(0, island.top(i, j)); // top surface of the column
    const hgt = 2 + Math.floor(r() * 2);
    for (let y = 0; y < hgt; y++) trunks.push({ x: i, y: base + y + 0.5, z: j, sx: 0.55, sz: 0.55 });
    const top = base + hgt;
    const fc = fruitColors[t % fruitColors.length];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy <= 1; dy++) {
          if (dy === 1 && Math.abs(dx) + Math.abs(dz) === 2) continue;
          leaves.push({ x: i + dx, y: top + dy + 0.5, z: j + dz });
        }
      }
    }
    leaves.push({ x: i, y: top + 2.5, z: j, sx: 0.9, sy: 0.9, sz: 0.9 });
    for (let k = 0; k < 5; k++) {
      const a = r() * Math.PI * 2;
      fruit.push({ x: i + Math.cos(a) * 1.55, y: top + 0.3 + r() * 1.2, z: j + Math.sin(a) * 1.55, sx: 0.28, sy: 0.28, sz: 0.28, color: fc });
    }
  });
  group.add(instanced(UNIT_BOX, lambert(BLOCK.log()), trunks, { cast: true }));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.leaves()), leaves, { cast: true }));
  group.add(instanced(UNIT_BOX, flat('#ffffff'), fruit, { cast: true, colors: true }));
}

function buildFlowers(group, island) {
  const r = rng(5);
  const stems = [];
  const heads = [];
  const bushes = [];
  const colors = ['#ff9ec7', '#ffe46b', '#ffffff', '#c9a7ff', '#ff8a80', '#8fd3ff'];
  const free = (x, z) => isFree(island, x, z);
  for (let k = 0; k < 700 && heads.length < 100; k++) {
    const x = -17 + r() * 34;
    const z = -11 + r() * 49;
    if (!free(x, z)) continue;
    stems.push({ x, y: 0.12, z, sx: 0.06, sy: 0.24, sz: 0.06 });
    heads.push({ x, y: 0.3, z, sx: 0.2, sy: 0.16, sz: 0.2, color: colors[Math.floor(r() * colors.length)] });
  }
  for (let k = 0; k < 500 && bushes.length < 30; k++) {
    const x = Math.round(-17 + r() * 34);
    const z = Math.round(-11 + r() * 49);
    if (!free(x, z)) continue;
    const s = 0.6 + r() * 0.3;
    bushes.push({ x, y: s / 2, z, sx: s, sy: s, sz: s });
  }
  group.add(instanced(UNIT_BOX, flat('#5fb34a'), stems));
  group.add(instanced(UNIT_BOX, flat('#ffffff'), heads, { colors: true }));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.leaves()), bushes, { cast: true }));
}

function buildClouds(group) {
  const r = rng(3);
  const puffs = [];
  const clouds = [];
  for (let c = 0; c < 16; c++) {
    const a = r() * Math.PI * 2;
    const rad = 26 + r() * 22;
    const below = c % 4 === 0;
    const cloud = { x: Math.cos(a) * rad, y: below ? -10 - r() * 6 : 7 + r() * 12, z: 5 + Math.sin(a) * rad, speed: 0.4 + r() * 0.5, parts: [] };
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      cloud.parts.push({ dx: (k - n / 2) * 1.6 + r(), dy: r() * 0.8, dz: (r() - 0.5) * 2, sx: 2 + r() * 2, sy: 1 + r() * 0.8, sz: 2 + r() * 1.5 });
    }
    clouds.push(cloud);
    for (const p of cloud.parts) puffs.push(p);
  }
  const mesh = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.35 }), puffs.length);
  group.add(mesh);
  const m = new THREE.Matrix4();
  // view: { camera, look, realDt }. A cloud nearer to the camera than the
  // court (plus a margin for the far end of the court) could hide the game,
  // so it shrinks away; clouds behind the court stay as scenery.
  const update = (dt, view) => {
    let i = 0;
    const cam = view?.camera.position;
    const reach = cam ? cam.distanceTo(view.look) + 12 : 0;
    const k = view ? Math.min(1, view.realDt * 5) : 1;
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > 55) c.x = -55;
      let want = 1;
      if (cam && c.y > 0 && Math.hypot(c.x - cam.x, c.y - cam.y, c.z - cam.z) < reach) want = 0;
      c.vis = c.vis === undefined ? want : c.vis + (want - c.vis) * k;
      const s = c.vis;
      for (const p of c.parts) {
        m.makeScale(p.sx * s, p.sy * s, p.sz * s);
        m.setPosition(c.x + p.dx, c.y + p.dy, c.z + p.dz);
        mesh.setMatrixAt(i++, m);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  update.clouds = clouds;
  return update;
}

function buildHoop() {
  const g = new THREE.Group();
  const { board, hoop } = COURT;
  const logMat = lambert(BLOCK.log());
  const plankMat = lambert(BLOCK.planks());
  const pole = new THREE.Mesh(UNIT_BOX, logMat);
  pole.scale.set(0.42, 3.75, 0.42);
  pole.position.set(0, 3.75 / 2, -1.55);
  const arm = new THREE.Mesh(UNIT_BOX, plankMat);
  arm.scale.set(0.3, 0.3, 2.6);
  arm.position.set(0, 3.55, -1.55 + 1.3 - 0.05);
  const base = new THREE.Mesh(UNIT_BOX, lambert(BLOCK.planks()));
  base.scale.set(1.2, 0.4, 1.2);
  base.position.set(0, 0.2, -1.55);

  const bh = board.top - board.bottom;
  const boardTex = pixelTexture(29, 17, ({ rect }) => {
    rect(0, 0, 29, 17, '#fbf6ec');
    for (let y = 3; y < 17; y += 4) rect(0, y, 29, 1, '#efe4d0');
    rect(0, 0, 29, 1, '#f07a3e');
    rect(0, 16, 29, 1, '#f07a3e');
    rect(0, 0, 1, 17, '#f07a3e');
    rect(28, 0, 1, 17, '#f07a3e');
    // Shooter's square above the rim.
    rect(10, 6, 9, 1, '#f07a3e');
    rect(10, 6, 1, 8, '#f07a3e');
    rect(18, 6, 1, 8, '#f07a3e');
  });
  const white = lambert(BLOCK.whitePlanks());
  const { geometry, material } = byMaterial(UNIT_BOX, [white, white, white, white, lambert(boardTex), white]);
  const boardMesh = new THREE.Mesh(geometry, material);
  boardMesh.scale.set(board.halfW * 2, bh, 0.1);
  boardMesh.position.set(0, board.bottom + bh / 2, board.z - 0.05);
  for (const m of [pole, arm, base, boardMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }

  // Rim made of little cubes, hinged at the board so a dunk can bend it.
  const rimGroup = new THREE.Group();
  rimGroup.position.set(hoop.x, hoop.y, board.z);
  const ringPivot = new THREE.Group();
  ringPivot.position.z = hoop.z - board.z;
  const rimMat = flat('#ff7a2e', { emissive: '#5a1d00', emissiveIntensity: 0.3 });
  const cubes = new THREE.InstancedMesh(UNIT_BOX, rimMat, 18);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    mtx.makeRotationY(-a);
    mtx.scale(new THREE.Vector3(0.09, 0.07, 0.09));
    mtx.setPosition(Math.cos(a) * COURT.rimR, 0, Math.sin(a) * COURT.rimR);
    cubes.setMatrixAt(i, mtx);
  }
  cubes.castShadow = true;
  const bracket = new THREE.Mesh(UNIT_BOX, rimMat);
  bracket.scale.set(0.16, 0.06, 0.12);
  bracket.position.z = 0.06;
  const netTex = pixelTexture(16, 8, ({ px }) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) if ((x + y) % 4 === 0 || (x - y + 16) % 4 === 0 || y === 0) px(x, y, '#ffffff');
  });
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.repeat.set(2, 1);
  const net = new THREE.Mesh(
    new THREE.CylinderGeometry(COURT.rimR * 0.97, COURT.rimR * 0.6, 0.5, 8, 1, true),
    new THREE.MeshLambertMaterial({ map: netTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
  );
  net.position.y = -0.25;
  const netPivot = new THREE.Group();
  netPivot.add(net);
  ringPivot.add(cubes, netPivot);
  rimGroup.add(ringPivot, bracket);
  g.add(base, pole, arm, boardMesh, rimGroup);

  const springs = { net: 0, netV: 0, rim: 0, rimV: 0, sway: 0, swayV: 0 };
  // The stand and board can turn see-through when the camera is behind them.
  const solid = [pole, arm, base, boardMesh].flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material]));
  let seeThrough = 1;
  return {
    group: g,
    fade(want, dt) {
      seeThrough += (want - seeThrough) * damp(8, dt);
      for (const m of solid) {
        m.transparent = seeThrough < 0.99;
        m.opacity = seeThrough;
        m.depthWrite = seeThrough > 0.9;
      }
    },
    swish(strength = 1) {
      springs.netV -= 6 * strength;
      springs.swayV += (Math.random() - 0.5) * 3 * strength;
    },
    bend(strength = 1) {
      springs.rimV += 4.5 * strength;
      springs.netV -= 4 * strength;
    },
    rattle() {
      springs.rimV += 0.8;
      springs.swayV += (Math.random() - 0.5) * 2;
    },
    update(dt) {
      const spring = (x, v, k, c) => {
        springs[v] += (-k * springs[x] - c * springs[v]) * dt;
        springs[x] += springs[v] * dt;
      };
      spring('net', 'netV', 120, 9);
      spring('rim', 'rimV', 260, 14);
      spring('sway', 'swayV', 80, 6);
      const stretch = THREE.MathUtils.clamp(springs.net, -0.6, 0.6);
      ringPivot.scale.set(MODS.hoop, 1, MODS.hoop);
      netPivot.scale.set(1 + stretch * 0.25, 1 - stretch, 1 + stretch * 0.25);
      netPivot.rotation.z = springs.sway * 0.25;
      rimGroup.rotation.x = Math.max(-0.05, springs.rim * 0.12);
    },
  };
}

// ------------------------------------------------------------ stands/crowd --

function buildStands(group) {
  const steps = [];
  const seats = [];
  for (let row = 0; row < 3; row++) {
    const z = -3.5 - row;
    for (let x = -6; x <= 6; x++) for (let y = 0; y <= row; y++) steps.push({ x, y: y + 0.5, z });
    for (let x = -6; x <= 6; x++) seats.push({ x, y: row + 1, z, face: 0 });
  }
  for (let row = 0; row < 3; row++) {
    const x = 10.5 + row;
    for (let z = 1; z <= COURT.length - 1; z++) for (let y = 0; y <= row; y++) steps.push({ x, y: y + 0.5, z });
    for (let z = 1; z <= COURT.length - 1; z++) seats.push({ x, y: row + 1, z, face: -Math.PI / 2 });
  }
  // A smaller stand behind the far baseline.
  for (let row = 0; row < 2; row++) {
    const z = COURT.length + 3.5 + row;
    for (let x = -5; x <= 5; x++) for (let y = 0; y <= row; y++) steps.push({ x, y: y + 0.5, z });
    for (let x = -5; x <= 5; x++) seats.push({ x, y: row + 1, z, face: Math.PI });
  }
  group.add(instanced(UNIT_BOX, lambert(BLOCK.planks()), steps, { cast: true }));
  return buildCrowd(group, seats);
}

const SHIRTS = ['#ffd23f', '#ff6f91', '#8fcff0', '#9be0a8', '#c9a7ff', '#fff6e9', '#ffa53b'];
const S = 0.62; // crowd animals are smaller than the players

function buildCrowd(group, seats) {
  const r = rng(21);
  const fans = [];
  for (const seat of seats) {
    if (r() < 0.28) continue;
    const species = SPECIES_NAMES[Math.floor(r() * SPECIES_NAMES.length)];
    const def = SPECIES[species];
    const fur = def.furs[Math.floor(r() * def.furs.length)];
    // Face the half where the game is, with a little wobble.
    const yaw = Math.atan2(0 - seat.x, 6 - seat.z) + (r() - 0.5) * 0.3;
    fans.push({ ...seat, species, fur, yaw, shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], phase: r() * 6, rate: 5 + r() * 4, hype: 0.5 + r() * 0.8, lift: 0 });
  }
  const bodies = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff'), fans.length);
  bodies.castShadow = true;
  group.add(bodies);
  // About a third of the fans wave a little heart sign.
  const signers = fans.filter(() => r() < 0.33);
  const heart = pixelTexture(12, 9, ({ rect, px }) => {
    rect(0, 0, 12, 9, '#ffffff');
    const rows = ['..XX..XX..', '.XXXXXXXX.', '.XXXXXXXX.', '..XXXXXX..', '...XXXX...', '....XX....'];
    rows.forEach((row, y) => [...row].forEach((ch, x) => ch === 'X' && px(x + 1, y + 1, '#c8c8c8')));
  });
  const boards = new THREE.InstancedMesh(UNIT_BOX, lambert(heart), Math.max(1, signers.length));
  const sticks = new THREE.InstancedMesh(UNIT_BOX, lambert(BLOCK.log()), Math.max(1, signers.length));
  signers.forEach((f, i) => {
    f.sign = i;
    boards.setColorAt(i, new THREE.Color(['#ff9ec7', '#ffd23f', '#8fcff0', '#9be0a8', '#c9a7ff'][i % 5]));
  });
  group.add(boards, sticks);
  // One instanced mesh per species for heads, and per species/part for extras.
  const heads = {};
  const parts = {};
  for (const name of SPECIES_NAMES) {
    const list = fans.filter((f) => f.species === name);
    if (!list.length) continue;
    const white = flat('#ffffff');
    const faceMat = new THREE.MeshLambertMaterial({ map: faceTexture(name, 'normal') });
    heads[name] = { mesh: instancedMesh(UNIT_BOX, [white, white, white, white, faceMat, white], list.length), list };
    group.add(heads[name].mesh);
    parts[name] = SPECIES[name].parts.map((p) => {
      const mesh = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff'), list.length);
      group.add(mesh);
      return { mesh, p };
    });
  }
  const col = new THREE.Color();
  fans.forEach((f, i) => bodies.setColorAt(i, col.set(f.shirt)));
  for (const name in heads) {
    heads[name].list.forEach((f, i) => {
      heads[name].mesh.setColorAt(i, col.set(f.fur));
      for (const { mesh, p } of parts[name]) mesh.setColorAt(i, col.set(partColor(p.color, f.fur)));
    });
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qz = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  let excite = 0;
  const place = (mesh, i, f, lift, lx, ly, lz, sx, sy, sz, rz = 0) => {
    q.setFromAxisAngle(Y, f.yaw);
    v.set(lx * S, ly * S, lz * S).applyQuaternion(q);
    v.x += f.x;
    v.y += f.y + lift;
    v.z += f.z;
    if (rz) q.multiply(qz.setFromAxisAngle(Z, rz));
    m.compose(v, q, sc.set(sx * S, sy * S, sz * S));
    mesh.setMatrixAt(i, m);
  };
  // Bodies, heads and head parts only ever bob straight up, so place them once
  // and keep each one's resting height. update() just adds the bob to it.
  const bobbing = [];
  const bob = (mesh, list) => {
    const a = mesh.instanceMatrix.array;
    const baseY = new Float32Array(list.length);
    for (let i = 0; i < list.length; i++) baseY[i] = a[i * 16 + 13];
    bobbing.push({ mesh, list, baseY });
  };
  fans.forEach((f, i) => place(bodies, i, f, 0, 0, 0.35, 0, 0.6, 0.7, 0.42));
  bob(bodies, fans);
  const hy = 0.7 + HEAD.h / 2;
  for (const name in heads) {
    heads[name].list.forEach((f, i) => {
      place(heads[name].mesh, i, f, 0, 0, hy, 0, HEAD.w, HEAD.h, HEAD.d);
      for (const { mesh, p } of parts[name]) place(mesh, i, f, 0, p.at[0], hy + p.at[1], p.at[2], ...p.size, p.rotZ || 0);
    });
    bob(heads[name].mesh, heads[name].list);
    for (const { mesh } of parts[name]) bob(mesh, heads[name].list);
  }
  const crowd = {
    cheer(level = 1) {
      excite = Math.min(1.4, excite + level);
    },
    update(t, dt) {
      excite = Math.max(0, excite - dt * 0.45);
      for (const f of fans) f.lift = Math.max(0, Math.sin(t * f.rate + f.phase)) * (0.03 + excite * 0.45 * f.hype);
      for (const { mesh, list, baseY } of bobbing) {
        const a = mesh.instanceMatrix.array;
        for (let i = 0; i < list.length; i++) a[i * 16 + 13] = baseY[i] + list[i].lift;
        mesh.instanceMatrix.needsUpdate = true;
      }
      // The signs also sway, so they're placed in full.
      for (const f of signers) {
        const l = f.lift + Math.max(0, Math.sin(t * 3 + f.phase)) * 0.15;
        const wave = Math.sin(t * 4 + f.phase) * (0.15 + excite * 0.2);
        place(sticks, f.sign, f, l, 0.42, 1.55, 0.18, 0.06, 0.9, 0.06, wave);
        place(boards, f.sign, f, l, 0.42 - Math.sin(wave) * 0.45, 2.05, 0.2, 0.75, 0.56, 0.05, wave);
      }
      sticks.instanceMatrix.needsUpdate = true;
      boards.instanceMatrix.needsUpdate = true;
    },
  };
  crowd.update(0, 0);
  return crowd;
}

// ------------------------------------------------------------------ scene --

export function buildCourt(scene, renderer) {
  const group = new THREE.Group();
  scene.add(group);
  scene.fog = new THREE.Fog('#d4efff', 55, 120);

  const big = Math.min(window.innerWidth, window.innerHeight) > 700;
  addLights(scene, { target: new THREE.Vector3(0, 0, 6.5), box: { x: 20, y: 19, far: 64 }, mapSize: big ? 2048 : 1024, dist: 30 });

  const island = buildIsland(group);

  const tex = toTexture(courtCanvas());
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR.x1 - FLOOR.x0, FLOOR.z1 - FLOOR.z0),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0.02, (FLOOR.z0 + FLOOR.z1) / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const arcGlow = arcRibbon();
  group.add(arcGlow);
  const hoop = buildHoop();
  group.add(hoop.group);
  // The far hoop: scenery in 1 on 1, the other end in 3 on 3.
  const farHoop = buildHoop();
  farHoop.group.rotation.y = Math.PI;
  farHoop.group.position.z = COURT.length;
  group.add(farHoop.group);
  const hoops = [hoop, farHoop];
  const crowd = buildStands(group);
  buildTrees(group, island);
  buildFlowers(group, island);
  buildMushrooms(group, island);
  const updateClouds = buildClouds(group);
  const updateWater = buildWater(group, island.pond);
  const updateBunting = buildBunting(group);
  const updateFlies = buildButterflies(group, island);
  const updateSky = buildSkyIslands(group);
  const updateRocks = buildFloatingRocks(group);
  const updateCloudSea = buildCloudSea(group);
  let glowTarget = 0;
  return {
    hoop,
    hoops,
    crowd,
    setArcGlow(on) {
      glowTarget = on ? 1 : 0;
    },
    clouds: updateClouds.clouds,
    update(t, dt, view) {
      const cam = view?.camera.position;
      hoops.forEach((h, i) => {
        h.update(dt);
        // Behind a backboard (more behind it than beside it): see through it.
        const H = HOOPS[i];
        const behind = cam ? (H.board - cam.z) * H.dir : 0;
        h.fade(behind > 0.5 && behind > Math.abs(cam.x) * 0.8 ? 0.28 : 1, view?.realDt ?? dt);
      });
      crowd.update(t, dt);
      updateClouds(dt, view);
      updateWater(t, dt);
      updateBunting(t);
      updateFlies(t);
      updateSky(t);
      updateRocks(t);
      updateCloudSea(dt);
      const pulse = glowTarget * (0.45 + 0.35 * Math.sin(t * 7));
      arcGlow.material.opacity += (pulse - arcGlow.material.opacity) * damp(12, dt);
      arcGlow.visible = arcGlow.material.opacity > 0.01;
    },
  };
}
