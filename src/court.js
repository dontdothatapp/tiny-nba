import * as THREE from 'three';
import { COURT, PALETTE, damp } from './config.js';

// Painted floor area (court + apron), in world metres.
const FLOOR = { x0: -9.6, x1: 9.6, z0: -2.7, z1: 13.4 };
const PX = 90; // texture pixels per metre

const SHIRTS = ['#ffd23f', '#ff4d6d', '#ffffff', '#3a8ad6', '#1b2a4a', '#7bd389', '#ff9f43', '#c084fc', '#f8f5ee'];
const SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#6b4423'];

function drawCourt(ctx) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const u = (x) => (x - FLOOR.x0) * PX;
  const v = (z) => (z - FLOOR.z0) * PX;
  const m = (d) => d * PX;
  const { hoop, arcR, cornerX, arcCornerZ, halfW, depth } = COURT;
  const startA = Math.atan2(arcCornerZ - hoop.z, -cornerX);
  const endA = Math.atan2(arcCornerZ - hoop.z, cornerX);

  ctx.fillStyle = PALETTE.apron;
  ctx.fillRect(0, 0, W, H);

  // In-bounds: darker blue outside the arc, lighter inside it.
  ctx.fillStyle = PALETTE.courtOuter;
  ctx.fillRect(u(-halfW), v(0), m(halfW * 2), m(depth));
  const arcPath = () => {
    ctx.beginPath();
    ctx.moveTo(u(-cornerX), v(0));
    ctx.lineTo(u(-cornerX), v(arcCornerZ));
    ctx.arc(u(hoop.x), v(hoop.z), m(arcR), startA, endA, true);
    ctx.lineTo(u(cornerX), v(0));
  };
  arcPath();
  ctx.closePath();
  ctx.fillStyle = PALETTE.courtInner;
  ctx.fill();

  ctx.fillStyle = PALETTE.key;
  ctx.fillRect(u(-COURT.keyHalfW), v(0), m(COURT.keyHalfW * 2), m(COURT.keyDepth));

  // Surface grain so the acrylic does not look like flat plastic.
  for (let i = 0; i < 9000; i++) {
    const a = Math.random() * 0.05;
    ctx.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }

  ctx.strokeStyle = PALETTE.lines;
  ctx.lineWidth = m(0.07);
  ctx.lineJoin = 'round';
  ctx.strokeRect(u(-halfW), v(0), m(halfW * 2), m(depth));
  arcPath();
  ctx.stroke();
  ctx.strokeRect(u(-COURT.keyHalfW), v(0), m(COURT.keyHalfW * 2), m(COURT.keyDepth));
  ctx.beginPath();
  ctx.arc(u(0), v(COURT.keyDepth), m(COURT.ftR), 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(u(hoop.x), v(hoop.z), m(COURT.restrictedR), 0, Math.PI, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(u(0), v(depth), m(1.8), Math.PI, Math.PI * 2);
  ctx.stroke();
  // Lane hash marks.
  for (const z of [1.75, 2.85, 3.95]) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(u(s * COURT.keyHalfW), v(z));
      ctx.lineTo(u(s * (COURT.keyHalfW + 0.2)), v(z));
      ctx.stroke();
    }
  }

  // Wordmark on the apron behind the baseline.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `${m(1.05)}px "Lilita One", "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TINY', u(-4.6), v(-1.35));
  ctx.fillText('HOOPS', u(4.6), v(-1.35));
  ctx.restore();

  // Centre-court mark past the half-court line.
  ctx.save();
  ctx.translate(u(0), v(12.35));
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `${m(0.62)}px "Lilita One", "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('3 × 3  HALF COURT', 0, 0);
  ctx.restore();
}

function boardTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 150;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(0, 0, 256, 150);
  ctx.strokeStyle = PALETTE.apron;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 140);
  ctx.lineWidth = 7;
  // Shooter's square, 0.59 x 0.45 m on a 1.8 x 1.05 m board.
  const sw = (0.59 / 1.8) * 256;
  const sh = (0.45 / 1.05) * 150;
  ctx.strokeRect(128 - sw / 2, 150 - 22 - sh, sw, sh);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  const n = 12;
  for (let i = -n; i <= n * 2; i++) {
    const x = (i / n) * 256;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 128, 128);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// A flat ribbon that traces the 2-point line, used to flash "take it back".
function arcRibbon() {
  const { hoop, arcR, cornerX, arcCornerZ } = COURT;
  const pts = [];
  pts.push([-cornerX, 0]);
  pts.push([-cornerX, arcCornerZ]);
  const a0 = Math.atan2(arcCornerZ - hoop.z, -cornerX);
  const a1 = Math.atan2(arcCornerZ - hoop.z, cornerX);
  for (let i = 1; i < 48; i++) {
    const a = a0 + ((a1 - a0) * i) / 48;
    pts.push([hoop.x + Math.cos(a) * arcR, hoop.z + Math.sin(a) * arcR]);
  }
  pts.push([cornerX, arcCornerZ]);
  pts.push([cornerX, 0]);
  const w = 0.16;
  const pos = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    pos.push(p[0] - tz * w, 0.02, p[1] + tx * w, p[0] + tz * w, 0.02, p[1] - tx * w);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: '#ffe066',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;
  return mesh;
}

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...extra });
}

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function buildHoop() {
  const g = new THREE.Group();
  const { board, hoop, rimR, rimTube } = COURT;
  const padMat = std(PALETTE.key);
  const steel = std('#d9dde6', { roughness: 0.45, metalness: 0.3 });

  const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 1.1), padMat));
  base.position.set(0, 0.475, -1.85);
  const armY = board.bottom + 0.7;
  const poleH = armY + 0.1 - 0.95;
  const pole = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.24, poleH, 0.24), steel));
  pole.position.set(0, 0.95 + poleH / 2, -1.6);
  const arm = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.75), steel));
  arm.position.set(0, armY, -1.6 + 2.75 / 2 - 0.1);
  const brace = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.2), steel));
  brace.position.set(0, armY - 0.47, -0.55);
  brace.rotation.x = -0.42;

  const boardMat = new THREE.MeshStandardMaterial({
    map: boardTexture(),
    transparent: true,
    opacity: 0.94,
    roughness: 0.2,
  });
  const bh = board.top - board.bottom;
  const boardMesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(board.halfW * 2, bh, 0.05), boardMat));
  boardMesh.position.set(0, board.bottom + bh / 2, board.z - 0.025);

  // Rim hinges at the board so a dunk can bend it down.
  const rimGroup = new THREE.Group();
  rimGroup.position.set(hoop.x, hoop.y, board.z);
  const rimMat = std(PALETTE.apron, { roughness: 0.4, metalness: 0.2, emissive: '#5a1d00', emissiveIntensity: 0.25 });
  const rim = shadowed(new THREE.Mesh(new THREE.TorusGeometry(rimR, rimTube, 8, 40), rimMat), true, false);
  rim.rotation.x = Math.PI / 2;
  rim.position.z = hoop.z - board.z;
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.12), rimMat);
  bracket.position.z = 0.06;
  const netMat = new THREE.MeshStandardMaterial({
    map: netTexture(),
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  netMat.map.repeat.set(1, 1);
  const net = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.98, rimR * 0.58, 0.5, 18, 1, true), netMat);
  net.castShadow = true;
  const netPivot = new THREE.Group();
  netPivot.position.set(0, 0, hoop.z - board.z);
  net.position.y = -0.25;
  netPivot.add(net);
  rimGroup.add(rim, bracket, netPivot);

  g.add(base, pole, arm, brace, boardMesh, rimGroup);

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
      // Damped springs for net stretch, rim bend and net sway.
      const spring = (x, v, k, c) => {
        springs[v] += (-k * springs[x] - c * springs[v]) * dt;
        springs[x] += springs[v] * dt;
      };
      spring('net', 'netV', 120, 9);
      spring('rim', 'rimV', 260, 14);
      spring('sway', 'swayV', 80, 6);
      const stretch = THREE.MathUtils.clamp(springs.net, -0.6, 0.6);
      netPivot.scale.set(1 + stretch * 0.25, 1 - stretch, 1 + stretch * 0.25);
      netPivot.rotation.z = springs.sway * 0.25;
      rimGroup.rotation.x = Math.max(-0.05, springs.rim * 0.12);
    },
  };
}

function buildStands(group) {
  const stepMats = [std('#2b3a5c'), std('#33456b')];
  const people = [];
  // Behind the baseline: four rising rows.
  for (let r = 0; r < 4; r++) {
    const y = 0.35 + r * 0.42;
    const z = -3.5 - r * 0.85;
    const step = shadowed(new THREE.Mesh(new THREE.BoxGeometry(18.5, y * 2, 0.85), stepMats[r % 2]));
    step.position.set(0, 0, z);
    group.add(step);
    for (let x = -8.6; x <= 8.6; x += 0.62) {
      if (Math.random() < 0.18) continue;
      people.push({ x: x + (Math.random() - 0.5) * 0.18, y, z });
    }
  }
  // Along both sidelines: three rows each.
  for (const s of [-1, 1]) {
    for (let r = 0; r < 3; r++) {
      const y = 0.3 + r * 0.42;
      const x = s * (10.3 + r * 0.85);
      const step = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.85, y * 2, 12.5), stepMats[r % 2]));
      step.position.set(x, 0, 5.2);
      group.add(step);
      for (let z = -0.6; z <= 11; z += 0.62) {
        if (Math.random() < 0.25) continue;
        people.push({ x: x + (Math.random() - 0.5) * 0.12, y, z: z + (Math.random() - 0.5) * 0.18 });
      }
    }
  }

  const n = people.length;
  const bodyGeo = new THREE.CapsuleGeometry(0.19, 0.28, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.15, 10, 8);
  const bodies = new THREE.InstancedMesh(bodyGeo, std('#ffffff'), n);
  const heads = new THREE.InstancedMesh(headGeo, std('#ffffff'), n);
  bodies.castShadow = true;
  const col = new THREE.Color();
  people.forEach((p, i) => {
    p.phase = Math.random() * Math.PI * 2;
    p.rate = 5 + Math.random() * 4;
    p.hype = 0.5 + Math.random() * 0.8;
    bodies.setColorAt(i, col.set(SHIRTS[Math.floor(Math.random() * SHIRTS.length)]));
    heads.setColorAt(i, col.set(SKINS[Math.floor(Math.random() * SKINS.length)]));
  });
  group.add(bodies, heads);

  const m = new THREE.Matrix4();
  let excite = 0;
  const crowd = {
    cheer(level = 1) {
      excite = Math.min(1.4, excite + level);
    },
    update(t, dt) {
      excite = Math.max(0, excite - dt * 0.45);
      for (let i = 0; i < n; i++) {
        const p = people[i];
        const bounce = Math.max(0, Math.sin(t * p.rate + p.phase));
        const h = bounce * (0.025 + excite * 0.42 * p.hype);
        m.makeTranslation(p.x, p.y + 0.33 + h, p.z);
        bodies.setMatrixAt(i, m);
        m.makeTranslation(p.x, p.y + 0.78 + h, p.z);
        heads.setMatrixAt(i, m);
      }
      bodies.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    },
  };
  crowd.update(0, 0);
  return crowd;
}

function buildScenery(group) {
  const trunkMat = std('#6b4a2f');
  const leafMats = [std('#3f9c5a', { flatShading: true }), std('#2f7f4b', { flatShading: true })];
  const trees = [
    [-12.6, -5.8, 1.2],
    [12.8, -5.4, 1.05],
    [-13.2, 3.5, 0.9],
    [13.3, 7.8, 1.0],
    [-12.9, 11.8, 1.1],
    [12.7, 12.4, 0.95],
  ];
  trees.forEach(([x, z, s], i) => {
    const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.6 * s, 6), trunkMat));
    trunk.position.set(x, 0.8 * s, z);
    const top = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * s, 0), leafMats[i % 2]));
    top.position.set(x, 2.2 * s, z);
    top.rotation.set(Math.random(), Math.random(), 0);
    group.add(trunk, top);
  });

  // Two light towers behind the stands.
  const poleMat = std('#c9ced8', { metalness: 0.3, roughness: 0.5 });
  const lampMat = std('#fff6d8', { emissive: '#fff1c0', emissiveIntensity: 1.2 });
  for (const s of [-1, 1]) {
    const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 8, 8), poleMat));
    pole.position.set(s * 9.8, 4, -6.4);
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.3), lampMat));
    head.position.set(s * 9.8, 8.1, -6.2);
    head.rotation.x = 0.35;
    group.add(pole, head);
  }
}

export function buildCourt(scene, renderer) {
  const group = new THREE.Group();
  scene.add(group);

  // Lighting: warm low sun from the left, cool sky fill.
  const hemi = new THREE.HemisphereLight('#d6e6ff', '#f2a46c', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe4bf', 2.1);
  sun.position.set(-9, 16, 7);
  sun.target.position.set(0, 0, 4.5);
  sun.castShadow = true;
  const big = Math.min(window.innerWidth, window.innerHeight) > 700;
  sun.shadow.mapSize.set(big ? 2048 : 1024, big ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 13, bottom: -13, near: 2, far: 45 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Floating diorama slab.
  // Deep towards the camera so phones in portrait see ground, not sky, under
  // the court.
  const slab = new THREE.Mesh(new THREE.BoxGeometry(28, 1, 34), [
    std(PALETTE.slabSide),
    std(PALETTE.slabSide),
    std(PALETTE.slab),
    std(PALETTE.slabSide),
    std(PALETTE.slabSide),
    std(PALETTE.slabSide),
  ]);
  slab.position.set(0, -0.5, 10.2);
  slab.receiveShadow = true;
  group.add(slab);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round((FLOOR.x1 - FLOOR.x0) * PX);
  canvas.height = Math.round((FLOOR.z1 - FLOOR.z0) * PX);
  drawCourt(canvas.getContext('2d'));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR.x1 - FLOOR.x0, FLOOR.z1 - FLOOR.z0),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0.002, (FLOOR.z0 + FLOOR.z1) / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const arcGlow = arcRibbon();
  group.add(arcGlow);

  const hoop = buildHoop();
  group.add(hoop.group);
  const crowd = buildStands(group);
  buildScenery(group);

  let glowTarget = 0;
  return {
    hoop,
    crowd,
    setArcGlow(on) {
      glowTarget = on ? 1 : 0;
    },
    update(t, dt) {
      hoop.update(dt);
      crowd.update(t, dt);
      const pulse = glowTarget * (0.45 + 0.35 * Math.sin(t * 7));
      arcGlow.material.opacity += (pulse - arcGlow.material.opacity) * damp(12, dt);
      arcGlow.visible = arcGlow.material.opacity > 0.01;
    },
  };
}
