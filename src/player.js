import * as THREE from 'three';
import { PLAYER, COURT, BOUNDS, BODY, HEIGHTS, MODS, G, clamp, damp } from './config.js';
import { HEAD, SPECIES, SPECIES_NAMES, faceTexture, partColor } from './animals.js';
import { pixelTexture, drawNumber, UNIT_BOX } from './voxel.js';

const SHOE = '#fff6e9';
// Inverted-hull outlines: a slightly bigger box drawn inside-out behind each
// part gives the characters a soft cartoon outline.
const OUTLINE = new THREE.MeshBasicMaterial({ color: '#3b2618', side: THREE.BackSide });
const LINE = 0.028;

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
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

// A box (with outline) in its own group, so it can be rotated as one piece.
function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, { rotX = 0, rotZ = 0 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rotX, 0, rotZ);
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.castShadow = true;
  g.add(m);
  if (Math.min(w, h, d) > 0.05) {
    const o = new THREE.Mesh(UNIT_BOX, OUTLINE);
    o.scale.set(w + LINE * 2, h + LINE * 2, d + LINE * 2);
    g.add(o);
  }
  parent.add(g);
  return g;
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
    this.prevFacing = Math.PI;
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
    this.ballSide = 1; // where the ball actually is, easing towards dribbleSide
    this.guarded = false; // a defender is close: tuck the ball away (set by the game)
    this.tuck = 0;
    this.spin = 0;
    this.pendingJump = -1;
    this.mark = null;
    this.squash = 0;
    this.launch = 0;
    this.landed = 0; // impact speed of the last landing, read and cleared by the game
    this.footPlant = 0; // set when a foot hits the floor, read and cleared by the game
    this.stance = false; // set by the game while guarding the ball
    this.lookAt = null; // where the head turns to look (usually the ball)
    this.hop = null;
    this.expr = 'normal';
    this.exprT = 0;
    this.blinkT = 1 + Math.random() * 3;
    this.earT = 2 + Math.random() * 4;
    this.earK = 0;
    this.headYaw = 0;
    this.lean = 0;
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

    // Tail, hinged at the back of the shorts so it can wag.
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.6, -0.2);
    body.add(this.tail);
    for (const t of def.tail || []) box(this.tail, ...t.size, mat(partColor(t.color, fur)), ...t.at, { rotX: t.rotX || 0 });

    const torso = new THREE.Group();
    torso.position.y = 0.72;
    body.add(torso);
    const chest = box(torso, 0.6, 0.58, 0.38, jersey, 0, 0.29, 0);
    chest.children[0].material = torsoMats;
    this.chest = chest;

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
    const headBox = box(head, HEAD.w, HEAD.h, HEAD.d, furMat, 0, HEAD.h / 2, 0);
    headBox.children[0].material = headMats;
    this.ears = [];
    for (const part of def.parts) {
      const g = box(head, ...part.size, mat(partColor(part.color, fur)), part.at[0], HEAD.h / 2 + part.at[1], part.at[2], { rotZ: part.rotZ || 0 });
      if (part.ear) this.ears.push({ g, side: part.ear, rest: part.rotZ || 0 });
    }

    // Floor ring and a bobbing marker over the head mark the player you control.
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 8),
      new THREE.MeshBasicMaterial({ color: colors.ring, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.rotation.z = Math.PI / 8;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 4), new THREE.MeshBasicMaterial({ color: colors.ring }));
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
    this.showFace(expr);
  }

  showFace(expr) {
    if (expr === this.expr) return;
    this.expr = expr;
    this.faceMat.map = faceTexture(this.species, expr, this.fur);
  }

  forward() {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  // Hop over to a spot (used to line up for the check instead of teleporting).
  hopTo(x, z) {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    if (d < 0.4) {
      this.pos.set(x, 0, z);
      return;
    }
    this.hop = { fx: this.pos.x, fz: this.pos.z, tx: x, tz: z, t: 0, dur: clamp(0.25 + d * 0.03, 0.3, 0.55) };
  }

  // World position of the ball while this player holds it.
  ballAnchor(out, dt) {
    const f = this.forward();
    const r = { x: f.z, z: -f.x }; // the model's +x side
    const a = this.action;
    if (a && (a.type === 'shot' || a.type === 'dunk')) {
      // Held up over the head, "item get" style.
      const lift = a.type === 'dunk' ? HEIGHTS.slam : HEIGHTS.release;
      const bob = a.type === 'shot' && !a.released ? Math.sin(a.t * 30) * 0.03 : 0;
      out.set(this.pos.x + f.x * 0.08, this.y + lift + bob, this.pos.z + f.z * 0.08);
      return false;
    }
    if (a && a.type === 'hold') {
      out.set(this.pos.x + f.x * 0.45, this.y + HEIGHTS.chest, this.pos.z + f.z * 0.45);
      return false;
    }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const prev = this.dribblePhase;
    this.dribblePhase += dt * (6.2 + sp * 0.9);
    let height = HEIGHTS.dribble;
    if (a && a.type === 'juke') {
      // Crossover: ball swaps hands low and quick.
      const k = clamp(a.t / a.dur, 0, 1);
      this.ballSide = -this.dribbleSide + 2 * this.dribbleSide * k;
      height = 0.5;
    } else {
      // Switching hands to shield the ball takes a moment, and the ball
      // crosses in front on the way: that's the moment to steal it.
      this.ballSide += (this.dribbleSide - this.ballSide) * damp(9, dt);
    }
    // Guarded: the ball is tucked to the side, away from the defender.
    this.tuck += ((this.guarded ? 1 : 0) - this.tuck) * damp(8, dt);
    const side = this.ballSide * (0.42 + this.tuck * 0.1);
    const fwd = 0.32 - this.tuck * 0.34;
    const bounce = Math.abs(Math.sin(this.dribblePhase));
    const bounced = Math.floor(this.dribblePhase / Math.PI) !== Math.floor(prev / Math.PI);
    out.set(
      this.pos.x + (r.x * side + f.x * fwd) * BODY,
      0.15 + bounce * height,
      this.pos.z + (r.z * side + f.z * fwd) * BODY,
    );
    return bounced;
  }

  step(dt) {
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const a = this.action;
    if (a) a.t += dt;

    if (this.hop) {
      const h = this.hop;
      h.t += dt;
      const k = clamp(h.t / h.dur, 0, 1);
      this.pos.x = h.fx + (h.tx - h.fx) * ease(k);
      this.pos.z = h.fz + (h.tz - h.fz) * ease(k);
      this.y = Math.sin(k * Math.PI) * 0.55;
      this.vel.set(0, 0, 0);
      if (k >= 1) {
        this.hop = null;
        this.y = 0;
        this.squash = 0.5;
      }
      return;
    }

    let max = (this.hasBall ? PLAYER.ballSpeed : PLAYER.speed) * this.speedMult;
    let control = 1;
    if (a) {
      if (a.type === 'shot') control = 0;
      else if (a.type === 'stumble') max *= 0.2;
      else if (a.type === 'reach') max *= 0.45;
      else if (a.type === 'whiff') max *= 0.3;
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
      } else if (a && (a.type === 'steal' || a.type === 'whiff') && a.dx !== undefined) {
        // A quick lunge at the ball.
        const k = Math.max(0, 1 - a.t / 0.14);
        this.vel.x = this.vel.x * (1 - k) + a.dx * 4.5 * k;
        this.vel.z = this.vel.z * (1 - k) + a.dz * 4.5 * k;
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
    const grounded = !this.airborne && !(a && (a.type === 'dunk' || a.type === 'hang')) && !this.hop;
    if (grounded) {
      const prev = this.runPhase;
      this.runPhase += dt * (3 + sp * 2.1);
      if (k > 0.45 && Math.floor(this.runPhase / Math.PI) !== Math.floor(prev / Math.PI)) {
        this.footPlant = Math.floor(this.runPhase / Math.PI) % 2 ? 1 : -1;
      }
    }
    const swing = grounded ? Math.sin(this.runPhase) * 0.9 * k : 0.25;
    const stance = this.stance && !a && grounded;

    let legL = swing * (stance ? 0.5 : 1);
    let legR = -swing * (stance ? 0.5 : 1);
    let legLz = stance ? -0.3 : 0;
    let legRz = stance ? 0.3 : 0;
    let armL = -swing * 0.8;
    let armR = swing * 0.8;
    let armLz = -0.12;
    let armRz = 0.12;
    let lean = 0.14 * k;
    let tilt = 0;
    let bodyY = grounded ? Math.abs(Math.sin(this.runPhase)) * 0.12 * k : 0;
    let bodyZ = 0;
    let flip = 0;
    let extraYaw = 0;

    if (stance) {
      armL = armR = -0.5;
      armLz = -0.95;
      armRz = 0.95;
      lean = 0.22;
      bodyY -= 0.07;
    }
    if (this.hasBall && !a) {
      // arms[1] (armR) is on the +x side, where a positive ballSide puts the ball.
      const d = -0.5 - Math.abs(Math.sin(this.dribblePhase)) * 0.5;
      if (this.ballSide > 0) armR = d;
      else armL = d;
      // The free arm goes out to hold the defender off.
      if (this.tuck > 0.3) {
        if (this.ballSide > 0) {
          armL = -1.2;
          armLz = -1.1 * this.tuck;
        } else {
          armR = -1.2;
          armRz = 1.1 * this.tuck;
        }
      }
    }
    if (a) {
      const p = a.dur ? clamp(a.t / a.dur, 0, 1) : 0;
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
          if (a.type === 'dunk' && a.spinDunk) extraYaw = ease(clamp(a.t / a.dur, 0, 1)) * Math.PI * 2;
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
        case 'reach':
          armR = armL = a.type === 'steal' ? -1.7 : -1.2;
          lean = 0.45;
          break;
        case 'whiff': {
          // Swiped at nothing: overreach, then wobble back.
          const w = Math.sin(p * Math.PI);
          armR = -1.7 + p * 1.2;
          armL = -0.4;
          armLz = -0.9 * w;
          lean = 0.55 * (1 - p);
          tilt = Math.sin(t * 22) * 0.18 * w;
          break;
        }
        case 'stumble': {
          // Ankles broken: down on the bum, legs in the air, then back up.
          const down = p < 0.6 ? Math.min(1, p / 0.18) : 1 - (p - 0.6) / 0.4;
          bodyY = -0.34 * down;
          lean = -0.65 * down;
          legL = legR = -1.25 * down;
          legLz = -0.2 * down;
          legRz = 0.2 * down;
          armL = -2.2 + Math.sin(t * 28) * 0.5;
          armR = -2.2 - Math.sin(t * 28) * 0.5;
          armLz = -0.6;
          armRz = 0.6;
          break;
        }
        case 'celebrate': {
          const style = a.style || 'cheer';
          if (style === 'spin') {
            extraYaw = ease(p) * Math.PI * 2;
            bodyY = Math.sin(p * Math.PI) * 0.5;
            armL = armR = -2.9;
            armLz = -0.5;
            armRz = 0.5;
          } else if (style === 'flip') {
            flip = ease(p) * Math.PI * 2;
            bodyY = Math.sin(p * Math.PI) * 0.6;
            armL = armR = -2.6;
            legL = legR = 0.6;
          } else if (style === 'dance') {
            armL = -2.6 + Math.sin(t * 12) * 0.7;
            armR = -0.4 - Math.sin(t * 12) * 0.7;
            tilt = Math.sin(t * 6) * 0.2;
            bodyY = Math.abs(Math.sin(t * 12)) * 0.12;
            legL = Math.sin(t * 12) * 0.4;
            legR = -legL;
          } else {
            armL = -2.8 + Math.sin(t * 16) * 0.3;
            armR = -2.8 - Math.sin(t * 16) * 0.3;
            armLz = -0.4;
            armRz = 0.4;
            bodyY = Math.abs(Math.sin(t * 9)) * 0.2;
          }
          break;
        }
        case 'hold':
          armL = armR = -1.0;
          armLz = 0.3;
          armRz = -0.3;
          break;
        default:
          break;
      }
    }
    if (!grounded && !a) {
      legL = 0.5;
      legR = -0.25;
    }

    // Lean into turns while running.
    const turn = dt > 0 ? angleDiff(this.prevFacing, this.facing) / dt : 0;
    this.prevFacing = this.facing;
    this.lean += (clamp(-turn * 0.05 * k, -0.3, 0.3) - this.lean) * damp(10, dt);
    tilt += this.lean;

    const s = damp(22, dt);
    const L = this.legs;
    L[0].rotation.x += (legL - L[0].rotation.x) * s;
    L[1].rotation.x += (legR - L[1].rotation.x) * s;
    L[0].rotation.z += (legLz - L[0].rotation.z) * s;
    L[1].rotation.z += (legRz - L[1].rotation.z) * s;
    const A = this.arms;
    A[0].rotation.x += (armL - A[0].rotation.x) * s;
    A[1].rotation.x += (armR - A[1].rotation.x) * s;
    A[0].rotation.z += (armLz - A[0].rotation.z) * s;
    A[1].rotation.z += (armRz - A[1].rotation.z) * s;
    this.torso.rotation.x += (lean - this.torso.rotation.x) * s;
    this.body.rotation.z += (tilt - this.body.rotation.z) * s;
    // A flip pivots around the hips, not the feet.
    this.body.rotation.x = -flip;
    const hip = 0.9;
    this.body.position.set(0, bodyY + hip - hip * Math.cos(flip), hip * Math.sin(flip) + bodyZ);

    // Breathing, a wagging tail, twitching ears.
    const happy = this.expr === 'happy' || a?.type === 'celebrate';
    this.chest.scale.y = 1 + Math.sin(t * 2.4 + this.slot) * 0.025;
    this.tail.rotation.y = Math.sin(t * (happy ? 22 : 7 + k * 6)) * (happy ? 0.6 : 0.3);
    this.tail.rotation.x = -k * 0.3;
    this.earT -= dt;
    if (this.earT <= 0) {
      this.earT = 2 + Math.random() * 5;
      this.earK = 1;
    }
    this.earK = Math.max(0, this.earK - dt * 4);
    const twitch = Math.sin(this.earK * Math.PI * 2) * 0.35;
    for (const e of this.ears) {
      e.g.rotation.z = e.rest + e.side * twitch;
      e.g.rotation.x = this.species === 'rabbit' ? -k * 0.5 : 0;
    }

    // Look at the ball (within reason).
    let yaw = 0;
    if (this.lookAt && !(a && (a.type === 'shot' || a.type === 'dunk' || a.type === 'hang'))) {
      const want = Math.atan2(this.lookAt.x - this.pos.x, this.lookAt.z - this.pos.z);
      yaw = clamp(angleDiff(this.facing, want), -0.75, 0.75);
    }
    this.headYaw += (yaw - this.headYaw) * damp(8, dt);
    this.head.rotation.y = this.headYaw;
    this.head.rotation.z = stance ? 0 : Math.sin(t * 1.3 + this.slot * 2) * 0.04;

    // Squash on take-off and landing, stretch while rising.
    if (this.launch) {
      this.squash = Math.max(this.squash, 0.55);
      this.launch = 0;
    }
    this.squash = Math.max(0, this.squash - dt * 5);
    const stretch = !grounded && !this.hop ? clamp(this.vy / 7, -0.08, 0.14) : 0;
    const sq = Math.sin(this.squash * Math.PI) * 0.28 + this.squash * 0.06;
    const sy = 1 - sq + stretch;
    const sxz = 1 + sq * 0.6 - stretch * 0.5;
    this.root.scale.set(BODY * sxz, BODY * sy, BODY * sxz);
    this.head.scale.setScalar(MODS.heads);

    // Faces: expressions time out, and everyone blinks now and then.
    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.showFace('normal');
    } else {
      this.blinkT -= dt;
      if (this.blinkT <= 0) {
        this.showFace('blink');
        if (this.blinkT < -0.11) {
          this.showFace('normal');
          this.blinkT = 1.5 + Math.random() * 3.5;
        }
      }
    }

    if (a && a.type === 'juke') this.spin = (a.t / a.dur) * Math.PI * 2 * (a.spinDir || 1);
    else this.spin += (0 - this.spin) * damp(20, dt);

    this.root.position.set(this.pos.x, this.y, this.pos.z);
    this.root.rotation.y = this.facing + extraYaw + (a && a.type === 'juke' && a.spinMove ? this.spin : 0);
    this.ring.position.x = this.pos.x;
    this.ring.position.z = this.pos.z;
    this.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
    const headTop = (2.06 + (MODS.heads - 1) * 0.76) * BODY;
    this.marker.position.set(this.pos.x, this.y + headTop + 0.45 + Math.abs(Math.sin(t * 4)) * 0.15, this.pos.z);
    this.marker.rotation.y = t * 2;
  }
}
