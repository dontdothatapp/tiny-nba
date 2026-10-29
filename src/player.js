import * as THREE from 'three';
import { PLAYER, COURT, BOUNDS, BODY, HEIGHTS, MODS, G, clamp, damp } from './config.js';
import { HEAD, SPECIES, SPECIES_NAMES, faceTexture, partColor } from './animals.js';
import { pixelTexture, drawNumber, UNIT_BOX } from './voxel.js';

const SHOE = '#fff6e9';

function jerseyTextures(colors, number) {
  const front = pixelTexture(16, 16, ({ rect, px }) => {
    rect(0, 0, 16, 16, colors.jersey);
    // V-neck collar and side trim.
    for (let i = 0; i < 3; i++) {
      px(6 + i, i, colors.trim);
      px(9 - i, i, colors.trim);
    }
    rect(0, 0, 1, 16, colors.trim);
    rect(15, 0, 1, 16, colors.trim);
    drawNumber({ rect }, number, 8, 7, 1, colors.trim);
  });
  const back = pixelTexture(16, 16, ({ rect }) => {
    rect(0, 0, 16, 16, colors.jersey);
    rect(4, 0, 8, 1, colors.trim);
    rect(0, 0, 1, 16, colors.trim);
    rect(15, 0, 1, 16, colors.trim);
    drawNumber({ rect }, number, 8, 3, 2, colors.trim);
  });
  return { front, back };
}

const angleDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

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
    this.squash = 0;
    this.landed = 0; // impact speed of the last landing, read and cleared by the game
    this.expr = 'normal';
    this.exprT = 0;
    this.build(colors, seed);
  }

  get airborne() {
    return this.y > 1e-4 || this.vy > 0;
  }

  build(colors, seed) {
    const species = SPECIES_NAMES[seed % SPECIES_NAMES.length];
    const def = SPECIES[species];
    const fur = def.furs[(seed * 7 + 3) % def.furs.length];
    this.species = species;
    this.fur = fur;
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    const furMat = mat(fur);
    const shorts = mat(colors.shorts);
    const jersey = mat(colors.jersey);
    const tex = jerseyTextures(colors, this.number);
    const torsoMats = [jersey, jersey, jersey, jersey, mat('#ffffff'), mat('#ffffff')];
    torsoMats[4].map = tex.front;
    torsoMats[5].map = tex.back;
    this.faceMat = new THREE.MeshLambertMaterial({ map: faceTexture(species, 'normal', fur) });
    const headMats = [furMat, furMat, furMat, furMat, this.faceMat, furMat];

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    this.legs = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.15 * s, 0.46, 0);
      box(pivot, 0.22, 0.36, 0.22, furMat, 0, -0.16, 0);
      box(pivot, 0.26, 0.13, 0.34, mat(SHOE), 0, -0.395, 0.04);
      body.add(pivot);
      return pivot;
    });
    box(body, 0.62, 0.27, 0.4, shorts, 0, 0.59, 0);

    const torso = new THREE.Group();
    torso.position.y = 0.72;
    body.add(torso);
    const chest = new THREE.Mesh(UNIT_BOX, torsoMats);
    chest.scale.set(0.6, 0.58, 0.38);
    chest.position.y = 0.29;
    chest.castShadow = true;
    torso.add(chest);

    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.39 * s, 0.5, 0);
      box(pivot, 0.18, 0.4, 0.18, jersey, 0, -0.14, 0);
      box(pivot, 0.2, 0.2, 0.2, furMat, 0, -0.4, 0);
      torso.add(pivot);
      return pivot;
    });

    const head = new THREE.Group();
    head.position.y = 0.58;
    torso.add(head);
    const headBox = new THREE.Mesh(UNIT_BOX, headMats);
    headBox.scale.set(HEAD.w, HEAD.h, HEAD.d);
    headBox.position.y = HEAD.h / 2;
    headBox.castShadow = true;
    head.add(headBox);
    for (const part of def.parts) {
      const m = box(head, ...part.size, mat(partColor(part.color, fur)), part.at[0], HEAD.h / 2 + part.at[1], part.at[2]);
      if (part.rotZ) m.rotation.z = part.rotZ;
    }

    // Floor ring and a bobbing marker over the head mark the player you control.
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.66, 8),
      new THREE.MeshBasicMaterial({ color: colors.ring, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.rotation.z = Math.PI / 8;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    this.marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.26, 4),
      new THREE.MeshBasicMaterial({ color: colors.ring }),
    );
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;

    root.scale.setScalar(BODY);
    this.root = root;
    this.body = body;
    this.torso = torso;
    this.head = head;
    this.group = new THREE.Group();
    this.group.add(root, this.ring, this.marker);
  }

  setHighlight(on) {
    this.ring.visible = on;
    this.marker.visible = on;
  }

  setExpression(expr, dur = 1) {
    this.exprT = dur;
    if (expr === this.expr) return;
    this.expr = expr;
    this.faceMat.map = faceTexture(this.species, expr, this.fur);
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
      // Held up over the head, "item get" style.
      const lift = a.type === 'dunk' ? HEIGHTS.slam : HEIGHTS.release;
      const bob = a.type === 'shot' && !a.released ? Math.sin(a.t * 30) * 0.03 : 0;
      out.set(this.pos.x + f.x * 0.08, this.y + lift + bob, this.pos.z + f.z * 0.08);
      return false;
    }
    if (a && a.type === 'hold') {
      out.set(this.pos.x + f.x * 0.5, this.y + HEIGHTS.chest, this.pos.z + f.z * 0.5);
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
      height = 0.5;
    }
    const bounce = Math.abs(Math.sin(this.dribblePhase));
    const bounced = Math.floor(this.dribblePhase / Math.PI) !== Math.floor(prev / Math.PI);
    out.set(
      this.pos.x + (r.x * side * 0.42 + f.x * 0.32) * BODY,
      0.15 + bounce * height,
      this.pos.z + (r.z * side * 0.42 + f.z * 0.32) * BODY,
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
        this.vy -= G * MODS.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.landed = -this.vy;
          this.squash = Math.min(1, -this.vy / 6);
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
    const swing = grounded ? Math.sin(this.runPhase) * 0.9 * k : 0.25;

    let legL = swing;
    let legR = -swing;
    let armL = -swing * 0.8;
    let armR = swing * 0.8;
    let armLz = -0.12;
    let armRz = 0.12;
    let lean = 0.14 * k;
    let tilt = 0;

    if (this.hasBall && !a) {
      const d = -0.5 - Math.abs(Math.sin(this.dribblePhase)) * 0.5;
      if (this.dribbleSide > 0) armL = d;
      else armR = d;
    }
    if (a) {
      switch (a.type) {
        case 'shot':
        case 'dunk':
          armL = armR = -3.0;
          armLz = 0.15;
          armRz = -0.15;
          lean = -0.05;
          if (a.released) armL = armR = -2.4;
          legL = 0.35;
          legR = -0.15;
          break;
        case 'hang':
          armL = armR = -3.1;
          armLz = armRz = 0;
          legL = 0.4 + Math.sin(t * 18) * 0.3;
          legR = 0.2 - Math.sin(t * 18) * 0.3;
          lean = 0;
          break;
        case 'block':
          armL = armR = -3.05;
          armLz = -0.35;
          armRz = 0.35;
          legL = 0.4;
          legR = 0.25;
          break;
        case 'steal':
        case 'reach': {
          armR = armL = a.type === 'steal' ? -1.7 : -1.2;
          lean = 0.45;
          break;
        }
        case 'stumble':
          tilt = Math.sin(a.t * 22) * 0.35;
          lean = -0.3;
          armL = -1.4;
          armR = -1.0;
          armLz = -0.8;
          armRz = 0.8;
          break;
        case 'celebrate':
          armL = -2.9 + Math.sin(t * 16) * 0.3;
          armR = -2.9 - Math.sin(t * 16) * 0.3;
          armLz = -0.4;
          armRz = 0.4;
          break;
        case 'hold':
          armL = armR = -1.0;
          armLz = 0.3;
          armRz = -0.3;
          break;
        default:
          break;
      }
    }
    if (!grounded && a?.type !== 'hang' && a?.type !== 'block' && a?.type !== 'shot' && a?.type !== 'dunk') {
      legL = 0.5;
      legR = -0.25;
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
    this.body.position.y = grounded ? Math.abs(Math.sin(this.runPhase)) * 0.08 * k : 0;

    // Squash on landing, stretch while rising.
    this.squash = Math.max(0, this.squash - dt * 5);
    const stretch = !grounded ? clamp(this.vy / 7, -0.08, 0.14) : 0;
    const sq = Math.sin(this.squash * Math.PI) * 0.28 + this.squash * 0.06;
    const sy = 1 - sq + stretch;
    const sxz = 1 + sq * 0.6 - stretch * 0.5;
    this.root.scale.set(BODY * sxz, BODY * sy, BODY * sxz);
    this.head.scale.setScalar(MODS.heads);

    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.setExpression('normal', 0);
    }

    if (a && a.type === 'juke') this.spin = (a.t / a.dur) * Math.PI * 2 * (a.spinDir || 1);
    else this.spin += (0 - this.spin) * damp(20, dt);

    this.root.position.set(this.pos.x, this.y, this.pos.z);
    this.root.rotation.y = this.facing + (a && a.type === 'juke' && a.spinMove ? this.spin : 0);
    this.ring.position.x = this.pos.x;
    this.ring.position.z = this.pos.z;
    this.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
    const headTop = (2.06 + (MODS.heads - 1) * 0.76) * BODY;
    this.marker.position.set(this.pos.x, this.y + headTop + 0.45 + Math.abs(Math.sin(t * 4)) * 0.15, this.pos.z);
    this.marker.rotation.y = t * 2;
  }
}

