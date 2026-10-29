import * as THREE from 'three';
import { PLAYER, COURT, BOUNDS, BODY, HEIGHTS, G, clamp, damp } from './config.js';

const SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#6b4423'];
const HAIRS = ['#1a1a1a', '#2e1c10', '#5a3d22', '#c98f3a', '#1a1a1a'];
const STYLES = ['buzz', 'fro', 'band', 'top', 'bald', 'buzz'];

const geo = {
  leg: new THREE.CapsuleGeometry(0.1, 0.5, 3, 8),
  shoe: new THREE.BoxGeometry(0.18, 0.12, 0.32),
  shorts: new THREE.CylinderGeometry(0.29, 0.32, 0.34, 12),
  torso: new THREE.CapsuleGeometry(0.27, 0.32, 4, 12),
  arm: new THREE.CapsuleGeometry(0.075, 0.36, 3, 8),
  hand: new THREE.SphereGeometry(0.09, 8, 6),
  head: new THREE.SphereGeometry(0.28, 16, 12),
  eye: new THREE.SphereGeometry(0.035, 6, 4),
  cap: new THREE.SphereGeometry(0.295, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
  fro: new THREE.SphereGeometry(0.37, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
  band: new THREE.CylinderGeometry(0.292, 0.292, 0.07, 16, 1, true),
  top: new THREE.CylinderGeometry(0.22, 0.27, 0.3, 12),
  number: new THREE.CylinderGeometry(0.285, 0.285, 0.34, 10, 1, true, Math.PI - 0.62, 1.24),
  ring: new THREE.RingGeometry(0.52, 0.66, 36),
};

function numberTexture(n, color) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = '104px "Lilita One", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const angleDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Player {
  constructor({ team, slot, number, colors, seed }) {
    this.team = team;
    this.slot = slot;
    this.number = number;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.y = 0;
    this.vy = 0;
    this.facing = Math.PI;
    this.faceTarget = null;
    this.intent = { x: 0, z: 0 };
    this.hasBall = false;
    this.action = null;
    this.cool = { steal: 0, juke: 0, pass: 0, grab: 0 };
    this.human = false;
    this.brain = {};
    this.speedMult = 1;
    this.runPhase = Math.random() * 6;
    this.dribblePhase = 0;
    this.dribbleSide = 1;
    this.spin = 0;
    this.pendingJump = -1;
    this.mark = null;
    this.build(colors, seed);
  }

  get airborne() {
    return this.y > 1e-4 || this.vy > 0;
  }

  build(colors, seed) {
    const look = {
      skin: SKINS[seed % SKINS.length],
      hair: HAIRS[(seed * 7 + 3) % HAIRS.length],
      style: STYLES[(seed * 5 + 1) % STYLES.length],
    };
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62 });
    const jersey = mat(colors.jersey);
    const shorts = mat(colors.shorts);
    const trim = mat(colors.trim);
    const skin = mat(look.skin);
    const shoe = mat('#ffffff');
    const hair = mat(look.hair);
    const dark = mat('#141414');
    const add = (parent, g, m, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const root = new THREE.Group();
    root.scale.setScalar(BODY);
    const body = new THREE.Group();
    root.add(body);

    this.legs = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.14 * s, 0.86, 0);
      add(pivot, geo.leg, skin, 0, -0.42, 0);
      add(pivot, geo.shoe, shoe, 0, -0.8, 0.05);
      body.add(pivot);
      return pivot;
    });
    add(body, geo.shorts, shorts, 0, 0.84, 0);
    const torso = new THREE.Group();
    torso.position.y = 1.0;
    body.add(torso);
    add(torso, geo.torso, jersey, 0, 0.24, 0);
    const num = new THREE.Mesh(
      geo.number,
      new THREE.MeshStandardMaterial({ map: numberTexture(this.number, colors.trim), transparent: true, alphaTest: 0.3 }),
    );
    num.position.y = 0.27;
    torso.add(num);

    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.37 * s, 0.44, 0);
      add(pivot, geo.arm, skin, 0, -0.24, 0);
      add(pivot, geo.hand, skin, 0, -0.5, 0);
      torso.add(pivot);
      return pivot;
    });

    const head = new THREE.Group();
    head.position.y = 0.86;
    torso.add(head);
    add(head, geo.head, skin);
    add(head, geo.eye, dark, -0.1, 0.03, 0.255);
    add(head, geo.eye, dark, 0.1, 0.03, 0.255);
    if (look.style === 'buzz' || look.style === 'band') add(head, geo.cap, hair, 0, 0.02, 0);
    if (look.style === 'band') add(head, geo.band, trim, 0, 0.1, 0);
    if (look.style === 'fro') add(head, geo.fro, hair, 0, 0.0, -0.02);
    if (look.style === 'top') {
      add(head, geo.cap, hair, 0, 0.02, 0);
      add(head, geo.top, hair, 0, 0.3, -0.02);
    }

    // Floor ring marks the player you control.
    this.ring = new THREE.Mesh(
      geo.ring,
      new THREE.MeshBasicMaterial({ color: colors.ring, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.025;
    this.ring.visible = false;
    this.ring.renderOrder = 3;

    this.root = root;
    this.body = body;
    this.torso = torso;
    this.head = head;
    this.group = new THREE.Group();
    this.group.add(root, this.ring);
  }

  forward() {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  // World position of the ball while this player holds it.
  ballAnchor(out, dt) {
    const f = this.forward();
    const r = { x: f.z, z: -f.x }; // player's right-hand side
    const a = this.action;
    if (a && (a.type === 'shot' || a.type === 'dunk')) {
      const lift = a.type === 'dunk' ? HEIGHTS.slam : HEIGHTS.release;
      out.set(this.pos.x + f.x * 0.22, this.y + lift, this.pos.z + f.z * 0.22);
      return false;
    }
    if (a && a.type === 'hold') {
      out.set(this.pos.x + f.x * 0.42, this.y + HEIGHTS.chest, this.pos.z + f.z * 0.42);
      return false;
    }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const prev = this.dribblePhase;
    this.dribblePhase += dt * (6.2 + sp * 0.9);
    let side = this.dribbleSide;
    let height = HEIGHTS.dribble;
    if (a && a.type === 'juke') {
      // Crossover: ball swaps hands low and quick.
      const k = clamp(a.t / a.dur, 0, 1);
      side = -this.dribbleSide + 2 * this.dribbleSide * k;
      height = 0.55;
    }
    const bounce = Math.abs(Math.sin(this.dribblePhase));
    const bounced = Math.floor(this.dribblePhase / Math.PI) !== Math.floor(prev / Math.PI);
    out.set(
      this.pos.x + (r.x * side * 0.36 + f.x * 0.3) * BODY,
      0.15 + bounce * height,
      this.pos.z + (r.z * side * 0.36 + f.z * 0.3) * BODY,
    );
    return bounced;
  }

  step(dt) {
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const a = this.action;
    if (a) a.t += dt;

    let max = (this.hasBall ? PLAYER.ballSpeed : PLAYER.speed) * this.speedMult;
    let control = 1;
    if (a) {
      if (a.type === 'shot') control = 0;
      else if (a.type === 'stumble') max *= 0.2;
      else if (a.type === 'reach') max *= 0.45;
      else if (a.type === 'hold') control = 0;
      else if (a.type === 'celebrate') max *= 0.3;
    }
    if (this.airborne && (!a || a.type !== 'dunk')) control = Math.min(control, 0.15);

    if (a && (a.type === 'dunk' || a.type === 'hang')) {
      this.stepDunk(dt);
    } else {
      const tx = this.intent.x * max;
      const tz = this.intent.z * max;
      let dvx = tx - this.vel.x;
      let dvz = tz - this.vel.z;
      const dl = Math.hypot(dvx, dvz);
      const maxDv = PLAYER.accel * dt * Math.max(control, 0.05);
      if (dl > maxDv) {
        dvx *= maxDv / dl;
        dvz *= maxDv / dl;
      }
      this.vel.x += dvx;
      this.vel.z += dvz;
      if (a && a.type === 'juke') {
        // Explosive first step that fades back into normal control.
        const k = Math.max(0, 1 - a.t / a.dur);
        this.vel.x = this.vel.x * (1 - k) + a.dx * 8 * k;
        this.vel.z = this.vel.z * (1 - k) + a.dz * 8 * k;
      }
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;

      if (this.airborne) {
        this.vy -= G * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          if (a && (a.type === 'block' || (a.type === 'shot' && a.released))) this.action = null;
        }
      }
    }

    // Timed actions end on their own; dunks and hangs are driven by the game.
    if (a && a.dur && a.t >= a.dur && this.action === a && a.type !== 'dunk' && a.type !== 'hang') {
      if (a.type === 'juke') this.dribbleSide *= -1;
      this.action = null;
    }

    this.pos.x = clamp(this.pos.x, -BOUNDS.x, BOUNDS.x);
    this.pos.z = clamp(this.pos.z, BOUNDS.z0, BOUNDS.z1);

    const sp = Math.hypot(this.vel.x, this.vel.z);
    let want = null;
    if (this.faceTarget !== null && (sp < 2.6 || (a && a.type === 'shot'))) want = this.faceTarget;
    else if (sp > 0.4) want = Math.atan2(this.vel.x, this.vel.z);
    if (want !== null) this.facing += angleDiff(this.facing, want) * damp(14, dt);
  }

  stepDunk(dt) {
    const a = this.action;
    if (a.type === 'dunk') {
      const s = clamp(a.t / a.dur, 0, 1);
      const e = 1 - (1 - s) * (1 - s);
      this.pos.x = a.fx + (a.tx - a.fx) * e;
      this.pos.z = a.fz + (a.tz - a.fz) * e;
      this.y = a.peak * Math.sin(Math.min(1, s / 0.9) * Math.PI * 0.5);
      this.vel.set(0, 0, 0);
    } else if (a.type === 'hang') {
      this.y += (COURT.hoop.y - HEIGHTS.handsUp - this.y) * damp(18, dt);
      if (a.t >= a.dur) {
        this.action = null;
        this.vy = 0;
        this.vel.x = (this.pos.x - COURT.hoop.x) * 1.5;
        this.vel.z = 1.5;
      }
    }
  }

  // Visual-only animation; called once per rendered frame.
  animate(dt, t) {
    const a = this.action;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const k = clamp(sp / PLAYER.speed, 0, 1.2);
    const grounded = !this.airborne && !(a && (a.type === 'dunk' || a.type === 'hang'));
    if (grounded) this.runPhase += dt * (3 + sp * 2.1);
    const swing = grounded ? Math.sin(this.runPhase) * 0.85 * k : 0.25;

    let legL = swing;
    let legR = -swing;
    let armL = -swing * 0.7;
    let armR = swing * 0.7;
    let armLz = -0.14;
    let armRz = 0.14;
    let lean = 0.16 * k;
    let tilt = 0;

    const ballArm = this.dribbleSide > 0 ? 'R' : 'L';
    if (this.hasBall && !a) {
      const d = -0.45 - Math.abs(Math.sin(this.dribblePhase)) * 0.45;
      if (ballArm === 'R') armR = d;
      else armL = d;
    }
    if (a) {
      switch (a.type) {
        case 'shot':
        case 'dunk':
          armL = armR = -2.75;
          armLz = 0.1;
          armRz = -0.1;
          lean = -0.05;
          if (a.released) armL = armR = -2.35;
          legL = 0.25;
          legR = -0.1;
          break;
        case 'hang':
          armL = armR = -3.05;
          armLz = armRz = 0;
          legL = 0.3;
          legR = 0.15;
          lean = 0;
          break;
        case 'block':
          armL = armR = -3.0;
          armLz = -0.28;
          armRz = 0.28;
          legL = 0.35;
          legR = 0.2;
          break;
        case 'steal':
        case 'reach': {
          const reach = a.type === 'steal' ? -1.6 : -1.1;
          armR = reach;
          armL = -0.4;
          lean = 0.45;
          break;
        }
        case 'stumble':
          tilt = Math.sin(a.t * 22) * 0.3;
          lean = -0.3;
          armL = -1.2;
          armR = -0.8;
          armLz = -0.7;
          armRz = 0.7;
          break;
        case 'celebrate':
          armL = -2.8 + Math.sin(t * 16) * 0.25;
          armR = -2.8 - Math.sin(t * 16) * 0.25;
          armLz = -0.3;
          armRz = 0.3;
          break;
        case 'hold':
          armL = armR = -0.9;
          armLz = 0.25;
          armRz = -0.25;
          break;
        default:
          break;
      }
    }
    if (!grounded && a?.type !== 'hang' && a?.type !== 'block' && a?.type !== 'shot' && a?.type !== 'dunk') {
      legL = 0.4;
      legR = -0.2;
    }

    const s = damp(22, dt);
    const L = this.legs;
    L[0].rotation.x += (legL - L[0].rotation.x) * s;
    L[1].rotation.x += (legR - L[1].rotation.x) * s;
    const A = this.arms;
    A[0].rotation.x += (armL - A[0].rotation.x) * s;
    A[1].rotation.x += (armR - A[1].rotation.x) * s;
    A[0].rotation.z += (armLz - A[0].rotation.z) * s;
    A[1].rotation.z += (armRz - A[1].rotation.z) * s;
    this.torso.rotation.x += (lean - this.torso.rotation.x) * s;
    this.body.rotation.z += (tilt - this.body.rotation.z) * s;
    this.body.position.y = grounded ? Math.abs(Math.sin(this.runPhase)) * 0.07 * k : 0;

    if (a && a.type === 'juke') this.spin = (a.t / a.dur) * Math.PI * 2 * (a.spinDir || 1);
    else this.spin += (0 - this.spin) * damp(20, dt);

    this.root.position.set(this.pos.x, this.y, this.pos.z);
    this.root.rotation.y = this.facing + (a && a.type === 'juke' && a.spinMove ? this.spin : 0);
    this.ring.position.x = this.pos.x;
    this.ring.position.z = this.pos.z;
    this.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
  }
}
