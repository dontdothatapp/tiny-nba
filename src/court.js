import * as THREE from 'three';
import { COURT, MODS, damp } from './config.js';
import { BLOCK, UNIT_BOX, rng, lambert, flat, pixelTexture, toTexture } from './voxel.js';
import { HEAD, SPECIES, SPECIES_NAMES, faceTexture, partColor } from './animals.js';

const PX = 16; // court texture pixels per metre, like a Minecraft block
const FLOOR = { x0: -8, x1: 8, z0: -0.75, z1: 11.75 };

const hexToRgb = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// The court: plank boards running baseline to half court, a pastel painted
// key and 1-pixel lines, drawn pixel by pixel.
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
  const { hoop, arcR, cornerX, arcCornerZ, halfW, depth, keyHalfW, keyDepth } = COURT;
  const s = 1 / PX;
  const ring = (x, z, cx, cz, R) => Math.abs(Math.hypot(x - cx, z - cz) - R) < s * 0.6;
  const boardOffset = [];
  for (let b = 0; b < W / 4; b++) boardOffset.push(Math.floor(r() * 40));

  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const x = FLOOR.x0 + (px + 0.5) * s;
      const z = FLOOR.z0 + (py + 0.5) * s;
      const b = Math.floor(px / 4);
      let col = boardTones[(b * 7) % boardTones.length];
      if (px % 4 === 3 || (py + boardOffset[b]) % 40 === 0) col = seam;
      else if (r() < 0.07) col = mix(col, seam, 0.5);

      const inside = Math.abs(x) <= halfW && z >= 0 && z <= depth;
      if (!inside) col = mix(col, frame, 0.75);
      else {
        const dh = Math.hypot(x - hoop.x, z - hoop.z);
        const inArc = z < arcCornerZ ? Math.abs(x) < cornerX : dh < arcR;
        if (inArc) col = mix(col, arcPaint, 0.35);
        if (Math.abs(x) < keyHalfW && z < keyDepth) col = mix(col, keyPaint, 0.82);
        const lineHit =
          Math.abs(x) > halfW - s ||
          z < s ||
          z > depth - s ||
          (Math.abs(Math.abs(x) - keyHalfW) < s * 0.5 && z < keyDepth) ||
          (Math.abs(z - keyDepth) < s * 0.5 && Math.abs(x) < keyHalfW) ||
          ring(x, z, 0, keyDepth, COURT.ftR) ||
          (z > hoop.z && ring(x, z, hoop.x, hoop.z, COURT.restrictedR)) ||
          (z >= arcCornerZ && ring(x, z, hoop.x, hoop.z, arcR)) ||
          (z < arcCornerZ && Math.abs(Math.abs(x) - cornerX) < s * 0.5) ||
          ring(x, z, 0, depth, 1.8);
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

function instanced(geo, mat, list, { cast = false, receive = true, colors = null } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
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

function buildIsland(group) {
  const r = rng(42);
  const noise = new Map();
  const n = (i, j) => {
    const k = `${i},${j}`;
    if (!noise.has(k)) noise.set(k, r());
    return noise.get(k);
  };
  const shape = (i, j) => Math.abs(i / 17) ** 3.2 + Math.abs((j - 5) / 15.5) ** 3.2;
  const cells = new Map();
  for (let i = -18; i <= 18; i++) {
    for (let j = -12; j <= 22; j++) {
      const sh = shape(i, j) + n(i, j) * 0.12;
      if (sh >= 1) continue;
      // Gentle hills only behind the stands and on the far right, so they
      // never block the camera.
      let h = 0;
      if ((j <= -7 || i >= 14) && sh > 0.35) h = n(i + 50, j) < 0.55 ? 1 : 0;
      if ((j <= -9 || i >= 16) && sh > 0.55 && n(i, j + 50) < 0.4) h = 2;
      const depth = Math.max(1, Math.round(1 + (1 - sh) * 7 + n(i - 50, j) * 2));
      cells.set(`${i},${j}`, { i, j, h, depth });
    }
  }
  const grass = [];
  const dirt = [];
  const clay = [];
  const depthAt = (i, j) => cells.get(`${i},${j}`)?.depth ?? 0;
  for (const c of cells.values()) {
    for (let y = 0; y <= c.h; y++) (y === c.h ? grass : dirt).push({ x: c.i, y: y - 0.5, z: c.j });
    // Underside: only blocks you could ever see.
    for (let k = 1; k <= c.depth; k++) {
      const exposed =
        k === c.depth ||
        depthAt(c.i + 1, c.j) < k ||
        depthAt(c.i - 1, c.j) < k ||
        depthAt(c.i, c.j + 1) < k ||
        depthAt(c.i, c.j - 1) < k;
      if (!exposed) continue;
      (k <= 2 ? dirt : clay).push({ x: c.i, y: -0.5 - k, z: c.j });
    }
  }
  const side = lambert(BLOCK.grassSide());
  const grassMats = [side, side, lambert(BLOCK.grassTop()), lambert(BLOCK.dirt()), side, side];
  group.add(instanced(UNIT_BOX, grassMats, grass));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.dirt()), dirt));
  group.add(instanced(UNIT_BOX, lambert(BLOCK.clay()), clay, { receive: false }));
  return { cells, top: (i, j) => cells.get(`${i},${j}`)?.h ?? -99 };
}

function buildTrees(group, island) {
  const spots = [
    [-11, -7],
    [-5, -9],
    [4, -9],
    [10, -8],
    [15, -2],
    [15, 4],
    [14, 10],
    [12, 16],
    [-15, -3],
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
  const free = (x, z) => {
    const nearCourt = Math.abs(x) < 9 && z > -1.5 && z < 12.6;
    const stands = (z < -2.5 && z > -6.8 && Math.abs(x) < 8) || (x > 9.6 && x < 13.6 && z > 0 && z < 11);
    return !nearCourt && !stands && island.top(Math.round(x), Math.round(z)) === 0;
  };
  for (let k = 0; k < 400 && heads.length < 70; k++) {
    const x = -17 + r() * 34;
    const z = -11 + r() * 33;
    if (!free(x, z)) continue;
    stems.push({ x, y: 0.12, z, sx: 0.06, sy: 0.24, sz: 0.06 });
    heads.push({ x, y: 0.3, z, sx: 0.2, sy: 0.16, sz: 0.2, color: colors[Math.floor(r() * colors.length)] });
  }
  for (let k = 0; k < 300 && bushes.length < 22; k++) {
    const x = Math.round(-17 + r() * 34);
    const z = Math.round(-11 + r() * 33);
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
  const boardMesh = new THREE.Mesh(UNIT_BOX, [white, white, white, white, lambert(boardTex), white]);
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
  return {
    group: g,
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
    for (let z = 1; z <= 10; z++) for (let y = 0; y <= row; y++) steps.push({ x, y: y + 0.5, z });
    for (let z = 1; z <= 10; z++) seats.push({ x, y: row + 1, z, face: -Math.PI / 2 });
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
    // Face the middle of the court, with a little wobble.
    const yaw = Math.atan2(0 - seat.x, 5 - seat.z) + (r() - 0.5) * 0.3;
    fans.push({ ...seat, species, fur, yaw, shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], phase: r() * 6, rate: 5 + r() * 4, hype: 0.5 + r() * 0.8 });
  }
  const bodies = new THREE.InstancedMesh(UNIT_BOX, flat('#ffffff'), fans.length);
  bodies.castShadow = true;
  group.add(bodies);
  // One instanced mesh per species for heads, and per species/part for extras.
  const heads = {};
  const parts = {};
  for (const name of SPECIES_NAMES) {
    const list = fans.filter((f) => f.species === name);
    if (!list.length) continue;
    const white = flat('#ffffff');
    const faceMat = new THREE.MeshLambertMaterial({ map: faceTexture(name, 'normal') });
    heads[name] = { mesh: new THREE.InstancedMesh(UNIT_BOX, [white, white, white, white, faceMat, white], list.length), list };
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
  const crowd = {
    cheer(level = 1) {
      excite = Math.min(1.4, excite + level);
    },
    update(t, dt) {
      excite = Math.max(0, excite - dt * 0.45);
      const lift = (f) => Math.max(0, Math.sin(t * f.rate + f.phase)) * (0.03 + excite * 0.45 * f.hype);
      fans.forEach((f, i) => place(bodies, i, f, lift(f), 0, 0.35, 0, 0.6, 0.7, 0.42));
      for (const name in heads) {
        heads[name].list.forEach((f, i) => {
          const l = lift(f);
          const hy = 0.7 + HEAD.h / 2;
          place(heads[name].mesh, i, f, l, 0, hy, 0, HEAD.w, HEAD.h, HEAD.d);
          for (const { mesh, p } of parts[name]) place(mesh, i, f, l, p.at[0], hy + p.at[1], p.at[2], ...p.size, p.rotZ || 0);
        });
      }
      bodies.instanceMatrix.needsUpdate = true;
      for (const name in heads) {
        heads[name].mesh.instanceMatrix.needsUpdate = true;
        for (const { mesh } of parts[name]) mesh.instanceMatrix.needsUpdate = true;
      }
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

  // Soft, bright, low-contrast light: a warm sun and a big sky fill.
  const hemi = new THREE.HemisphereLight('#eaf7ff', '#b4e09a', 1.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 1.7);
  sun.position.set(-10, 18, 12);
  sun.target.position.set(0, 0, 4.5);
  sun.castShadow = true;
  const big = Math.min(window.innerWidth, window.innerHeight) > 700;
  sun.shadow.mapSize.set(big ? 2048 : 1024, big ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 16, bottom: -16, near: 2, far: 60 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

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
  const crowd = buildStands(group);
  buildTrees(group, island);
  buildFlowers(group, island);
  const updateClouds = buildClouds(group);

  let glowTarget = 0;
  return {
    hoop,
    crowd,
    setArcGlow(on) {
      glowTarget = on ? 1 : 0;
    },
    clouds: updateClouds.clouds,
    update(t, dt, view) {
      hoop.update(dt);
      crowd.update(t, dt);
      updateClouds(dt, view);
      const pulse = glowTarget * (0.45 + 0.35 * Math.sin(t * 7));
      arcGlow.material.opacity += (pulse - arcGlow.material.opacity) * damp(12, dt);
      arcGlow.visible = arcGlow.material.opacity > 0.01;
    },
  };
}
