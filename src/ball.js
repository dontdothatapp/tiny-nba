import * as THREE from 'three';
import { COURT, HOOPS, BALL_R, BALL_WALLS, MODS, G, rand, rimR } from './config.js';
import { pixelTexture, speckle } from './voxel.js';

// A basketball: pebbly orange pixels wrapped round a sphere, with the seams
// of the real thing (an equator, a meridian ring, and two curved seams).
function ballTexture() {
  const W = 48;
  const H = 24;
  return pixelTexture(W, H, (g) => {
    speckle(g, ['#f28a2e', '#ee8226', '#f5953a', '#f08428'], 31);
    const seam = '#4a220e';
    g.rect(0, H / 2 - 1, W, 1, seam);
    g.rect(0, 0, 1, H, seam);
    g.rect(W / 2, 0, 1, H, seam);
    for (let x = 0; x < W; x++) {
      // Each curved seam bows out between the meridians.
      const k = Math.abs(Math.sin((x / W) * Math.PI * 2));
      const y = Math.round(H / 2 - 1 - k * (H * 0.36));
      g.px(x, y, seam);
      g.px(x, H - 2 - (y - 0), seam);
    }
    // A soft highlight band near the top.
    for (let x = 0; x < W; x += 3) g.px(x, 3, '#ffb070');
  });
}

const BALL_GEO = new THREE.SphereGeometry(0.5, 20, 14);
const TRAIL_GEO = new THREE.SphereGeometry(0.5, 8, 6);
const tmpAxis = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SIZE = BALL_R * 2.1;

export class Ball {
  constructor() {
    this.mesh = new THREE.Mesh(BALL_GEO, new THREE.MeshLambertMaterial({ map: ballTexture() }));
    this.mesh.scale.setScalar(SIZE);
    this.mesh.castShadow = true;
    // Inverted-hull outline, like the players.
    const outline = new THREE.Mesh(BALL_GEO, new THREE.MeshBasicMaterial({ color: '#3b2618', side: THREE.BackSide }));
    outline.scale.setScalar(1.16);
    this.mesh.add(outline);
    this.pos = new THREE.Vector3(0, 1, 5);
    this.prev = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.state = 'held'; // held | shot | pass | loose | dead
    this.holder = null;
    this.shot = null; // info about the shot in the air
    this.passInfo = null;
    this.rimOn = true;
    this.rimCool = 0;
    this.boardCool = 0;
    this.stuckT = 0;
    this.flightT = 0;
    this.squash = 0;
    this.buildTrail();
  }

  buildTrail() {
    this.trail = [];
    this.trailGroup = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(TRAIL_GEO, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      this.trailGroup.add(m);
      this.trail.push({ mesh: m, life: 0 });
    }
    this.trailIdx = 0;
    this.trailColor = new THREE.Color('#ffffff');
    this.trailOn = false;
    this.trailTick = 0;
  }

  // Ballistic launch that reaches `to` after T seconds.
  launch(from, to, T) {
    const g = G * MODS.gravity;
    this.pos.copy(from);
    this.vel.set((to.x - from.x) / T, (to.y - from.y + 0.5 * g * T * T) / T, (to.z - from.z) / T);
    this.holder = null;
    this.flightT = 0;
    this.stuckT = 0;
  }

  setTrail(on, color) {
    this.trailOn = on;
    if (color) this.trailColor.set(color);
  }

  step(dt) {
    const events = [];
    this.rimCool -= dt;
    this.boardCool -= dt;
    this.flightT += dt;
    if (this.state === 'held') return events;
    const n = 4;
    const h = dt / n;
    const { rimTube, board } = COURT;
    const R = rimR();
    const g = G * MODS.gravity;
    // Only the hoop at this end of the court can be touched.
    const hoop = this.pos.z < COURT.length / 2 ? HOOPS[0] : HOOPS[1];
    // Distance in front of the backboard, towards the court.
    const L = (z) => (z - hoop.board) * hoop.dir;
    for (let i = 0; i < n; i++) {
      this.prev.copy(this.pos);
      this.vel.y -= g * h;
      this.pos.addScaledVector(this.vel, h);

      const hx = this.pos.x - hoop.x;
      const hz = this.pos.z - hoop.z;
      const hd = Math.hypot(hx, hz);

      // Net: slows the ball as it drops through and pulls it to the middle.
      if (this.pos.y < hoop.y && this.pos.y > hoop.y - 0.55 && hd < R) {
        this.vel.x *= 0.9;
        this.vel.z *= 0.9;
        if (this.vel.y < -3.2) this.vel.y = -3.2;
        this.vel.x -= hx * 40 * h;
        this.vel.z -= hz * 40 * h;
      }

      if (this.prev.y >= hoop.y && this.pos.y < hoop.y && hd < R - BALL_R * 0.3 && this.vel.y < 0) {
        events.push({ type: 'score', hoop: hoop.idx });
      }

      if (this.rimOn && hd > 1e-4) {
        const qx = hoop.x + (hx / hd) * R;
        const qz = hoop.z + (hz / hd) * R;
        const dx = this.pos.x - qx;
        const dy = this.pos.y - hoop.y;
        const dz = this.pos.z - qz;
        const d = Math.hypot(dx, dy, dz);
        const minD = BALL_R + rimTube;
        if (d < minD && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          this.pos.set(qx + nx * minD, hoop.y + ny * minD, qz + nz * minD);
          const vn = this.vel.x * nx + this.vel.y * ny + this.vel.z * nz;
          if (vn < 0) {
            const e = 0.55;
            this.vel.x -= (1 + e) * vn * nx;
            this.vel.y -= (1 + e) * vn * ny;
            this.vel.z -= (1 + e) * vn * nz;
            this.vel.x += rand(-0.7, 0.7);
            this.vel.z += rand(-0.7, 0.7);
            if (this.rimCool <= 0) events.push({ type: 'rim', power: -vn, hoop: hoop.idx });
            this.rimCool = 0.08;
          }
        }
      }

      // Backboard front face, back face and top edge (in the board's own
      // frame, where + is towards the court).
      const inX = Math.abs(this.pos.x - hoop.x) < board.halfW + BALL_R * 0.4;
      const inY = this.pos.y > board.bottom - BALL_R * 0.4 && this.pos.y < board.top + BALL_R * 0.4;
      const front = BALL_R;
      const back = -0.1 - BALL_R;
      const lz = L(this.pos.z);
      const lp = L(this.prev.z);
      const vz = this.vel.z * hoop.dir;
      if (inX && inY) {
        if (lp >= front - 1e-3 && lz < front && vz < 0) {
          this.pos.z = hoop.board + front * hoop.dir;
          this.vel.z = -this.vel.z * 0.62;
          this.vel.x *= 0.9;
          if (this.boardCool <= 0) events.push({ type: 'board', power: Math.abs(this.vel.z), hoop: hoop.idx });
          this.boardCool = 0.1;
        } else if (lp <= back + 1e-3 && lz > back && vz > 0) {
          this.pos.z = hoop.board + back * hoop.dir;
          this.vel.z = -this.vel.z * 0.5;
        }
      }
      if (inX && lz < front && lz > back && this.prev.y >= board.top + BALL_R && this.pos.y < board.top + BALL_R) {
        this.pos.y = board.top + BALL_R;
        this.vel.y = Math.abs(this.vel.y) * 0.45;
        this.vel.z += (Math.random() < 0.6 ? 2 : -2) * hoop.dir;
      }

      if (this.pos.y < BALL_R) {
        this.pos.y = BALL_R;
        if (this.vel.y < 0) {
          const impact = -this.vel.y;
          this.vel.y = impact > 0.9 ? impact * MODS.bounce : 0;
          this.vel.x *= 0.9;
          this.vel.z *= 0.9;
          if (impact > 1.2) {
            events.push({ type: 'floor', power: impact });
            this.squash = Math.min(1, impact / 7);
          }
        }
      }
      if (this.pos.y <= BALL_R + 1e-3 && this.vel.y === 0) {
        const f = Math.max(0, 1 - 1.4 * h);
        this.vel.x *= f;
        this.vel.z *= f;
      }

      // Invisible walls at the edge of the court keep the ball in play.
      const W = BALL_WALLS;
      if (Math.abs(this.pos.x) > W.x) {
        this.pos.x = Math.sign(this.pos.x) * W.x;
        this.vel.x *= -0.5;
      }
      if (this.pos.z < W.z0) {
        this.pos.z = W.z0;
        this.vel.z *= -0.5;
      }
      if (this.pos.z > W.z1) {
        this.pos.z = W.z1;
        this.vel.z *= -0.5;
      }
    }

    // Something resting out of reach (on the rim or board): nudge it off.
    const slow = this.vel.lengthSq() < 0.5;
    if (slow && this.pos.y > 2.3) this.stuckT += dt;
    else this.stuckT = 0;
    if (this.stuckT > 0.6) {
      this.vel.set(rand(-1.5, 1.5), 1.5, this.pos.z < COURT.length / 2 ? 2.5 : -2.5);
      this.stuckT = 0;
    }
    return events;
  }

  render(dt) {
    this.mesh.position.copy(this.pos);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (this.state === 'shot') {
      // Backspin.
      tmpAxis.set(this.vel.z, 0, -this.vel.x).normalize();
      tmpQ.setFromAxisAngle(tmpAxis, -12 * dt);
      this.mesh.quaternion.premultiply(tmpQ);
    } else if (sp > 0.05 && this.state !== 'held') {
      tmpAxis.set(this.vel.z, 0, -this.vel.x).normalize();
      tmpQ.setFromAxisAngle(tmpAxis, (sp / BALL_R) * dt * 0.5);
      this.mesh.quaternion.premultiply(tmpQ);
    } else if (this.state === 'held') {
      tmpQ.setFromAxisAngle(UP, dt * 2);
      this.mesh.quaternion.premultiply(tmpQ);
    }
    this.squash = Math.max(0, this.squash - dt * 6);
    const sq = Math.sin(this.squash * Math.PI) * 0.35;
    this.mesh.scale.set(SIZE * (1 + sq * 0.6), SIZE * (1 - sq), SIZE * (1 + sq * 0.6));

    this.trailTick -= dt;
    if (this.trailOn && this.trailTick <= 0) {
      this.trailTick = 0.025;
      const t = this.trail[this.trailIdx];
      this.trailIdx = (this.trailIdx + 1) % this.trail.length;
      t.life = 1;
      t.mesh.position.copy(this.pos);
      t.mesh.material.color.copy(this.trailColor);
    }
    for (const t of this.trail) {
      if (t.life <= 0) {
        t.mesh.visible = false;
        continue;
      }
      t.life -= dt * 3.2;
      t.mesh.visible = true;
      t.mesh.material.opacity = Math.max(0, t.life) * 0.6;
      t.mesh.scale.setScalar(SIZE * (0.25 + t.life * 0.6));
    }
  }
}
