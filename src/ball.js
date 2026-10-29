import * as THREE from 'three';
import { COURT, BALL_R, BALL_WALLS, G, rand } from './config.js';

function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#f0782c');
  grd.addColorStop(1, '#d9601c');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(80,30,0,${Math.random() * 0.18})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 1.5, 1.5);
  }
  ctx.strokeStyle = '#2a1408';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(256, 64);
  for (const x of [0, 128, 256]) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
  }
  ctx.stroke();
  // The two curved seams.
  for (const off of [64, 192]) {
    ctx.beginPath();
    for (let y = 0; y <= 128; y += 4) {
      const x = off + Math.sin((y / 128) * Math.PI) * 34 * (off === 64 ? 1 : -1);
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tmpAxis = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Ball {
  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 20, 14),
      new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.6 }),
    );
    this.mesh.castShadow = true;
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
    this.buildTrail();
  }

  buildTrail() {
    this.trail = [];
    this.trailGroup = new THREE.Group();
    const g = new THREE.SphereGeometry(BALL_R * 0.8, 8, 6);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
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
    this.pos.copy(from);
    this.vel.set((to.x - from.x) / T, (to.y - from.y + 0.5 * G * T * T) / T, (to.z - from.z) / T);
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
    const { hoop, rimR, rimTube, board } = COURT;
    for (let i = 0; i < n; i++) {
      this.prev.copy(this.pos);
      this.vel.y -= G * h;
      this.pos.addScaledVector(this.vel, h);

      const hx = this.pos.x - hoop.x;
      const hz = this.pos.z - hoop.z;
      const hd = Math.hypot(hx, hz);

      // Net: slows the ball as it drops through.
      if (this.pos.y < hoop.y && this.pos.y > hoop.y - 0.55 && hd < rimR) {
        this.vel.x *= 0.9;
        this.vel.z *= 0.9;
        if (this.vel.y < -3.2) this.vel.y = -3.2;
        // Pull it towards the middle of the net.
        this.vel.x -= hx * 40 * h;
        this.vel.z -= hz * 40 * h;
      }

      if (this.prev.y >= hoop.y && this.pos.y < hoop.y && hd < rimR - BALL_R * 0.3 && this.vel.y < 0) {
        events.push({ type: 'score' });
      }

      if (this.rimOn && hd > 1e-4) {
        const qx = hoop.x + (hx / hd) * rimR;
        const qz = hoop.z + (hz / hd) * rimR;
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
            if (this.rimCool <= 0) events.push({ type: 'rim', power: -vn });
            this.rimCool = 0.08;
          }
        }
      }

      // Backboard front face, back face and top edge.
      const inX = Math.abs(this.pos.x - hoop.x) < board.halfW + BALL_R * 0.4;
      const inY = this.pos.y > board.bottom - BALL_R * 0.4 && this.pos.y < board.top + BALL_R * 0.4;
      const front = board.z + BALL_R;
      const back = board.z - 0.05 - BALL_R;
      if (inX && inY) {
        if (this.prev.z >= front - 1e-3 && this.pos.z < front && this.vel.z < 0) {
          this.pos.z = front;
          this.vel.z = -this.vel.z * 0.62;
          this.vel.x *= 0.9;
          if (this.boardCool <= 0) events.push({ type: 'board', power: -this.vel.z });
          this.boardCool = 0.1;
        } else if (this.prev.z <= back + 1e-3 && this.pos.z > back && this.vel.z > 0) {
          this.pos.z = back;
          this.vel.z = -this.vel.z * 0.5;
        }
      }
      if (inX && this.pos.z < front && this.pos.z > back && this.prev.y >= board.top + BALL_R && this.pos.y < board.top + BALL_R) {
        this.pos.y = board.top + BALL_R;
        this.vel.y = Math.abs(this.vel.y) * 0.45;
        this.vel.z += Math.random() < 0.6 ? 2 : -2;
      }

      if (this.pos.y < BALL_R) {
        this.pos.y = BALL_R;
        if (this.vel.y < 0) {
          const impact = -this.vel.y;
          this.vel.y = impact > 0.9 ? impact * 0.68 : 0;
          this.vel.x *= 0.9;
          this.vel.z *= 0.9;
          if (impact > 1.2) events.push({ type: 'floor', power: impact });
        }
      }
      if (this.pos.y <= BALL_R + 1e-3 && this.vel.y === 0) {
        const f = Math.max(0, 1 - 1.4 * h);
        this.vel.x *= f;
        this.vel.z *= f;
      }

      // Invisible walls at the stands keep the ball in play.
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
      this.vel.set(rand(-1.5, 1.5), 1.5, 2.5);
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
      tmpQ.setFromAxisAngle(tmpAxis, -14 * dt);
      this.mesh.quaternion.premultiply(tmpQ);
    } else if (sp > 0.05) {
      tmpAxis.set(this.vel.z, 0, -this.vel.x).normalize();
      tmpQ.setFromAxisAngle(tmpAxis, (sp / BALL_R) * dt * 0.6);
      this.mesh.quaternion.premultiply(tmpQ);
    } else if (this.state === 'held') {
      tmpQ.setFromAxisAngle(UP, dt * 3);
      this.mesh.quaternion.premultiply(tmpQ);
    }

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
      t.mesh.material.opacity = Math.max(0, t.life) * 0.55;
      t.mesh.scale.setScalar(0.3 + t.life * 0.7);
    }
  }
}
