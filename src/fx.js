import * as THREE from 'three';
import { UNIT_BOX } from './voxel.js';

const CONFETTI = ['#ffd23f', '#ff6f91', '#8fcff0', '#9be0a8', '#c9a7ff', '#ffffff', '#ffa53b'];
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();
const m = new THREE.Matrix4();
const col = new THREE.Color();

// Voxel particles: every effect is a burst of little cubes in one
// instanced mesh.
export class FX {
  constructor(scene, max = 900) {
    this.max = max;
    this.ps = [];
    this.mesh = new THREE.InstancedMesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: '#ffffff' }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, col.set('#ffffff'));
    scene.add(this.mesh);
  }

  emit(o) {
    const n = o.count ?? 10;
    for (let i = 0; i < n && this.ps.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 3) * (0.4 + Math.random() * 0.8);
      const up = o.up ?? 3;
      const colors = o.colors ?? [o.color ?? '#ffffff'];
      this.ps.push({
        x: o.pos.x + (Math.random() - 0.5) * (o.jitter ?? 0.2),
        y: o.pos.y + (Math.random() - 0.5) * (o.jitter ?? 0.2),
        z: o.pos.z + (Math.random() - 0.5) * (o.jitter ?? 0.2),
        vx: Math.cos(a) * sp + (o.vx ?? 0),
        vy: up * (0.5 + Math.random() * 0.8) + (o.vy ?? 0),
        vz: Math.sin(a) * sp + (o.vz ?? 0),
        g: o.gravity ?? 9,
        drag: o.drag ?? 1.5,
        life: (o.life ?? 0.8) * (0.7 + Math.random() * 0.6),
        age: 0,
        size: (o.size ?? 0.12) * (0.7 + Math.random() * 0.6),
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        spin: (Math.random() - 0.5) * (o.spin ?? 10),
        color: colors[Math.floor(Math.random() * colors.length)],
        floor: o.floor ?? true,
      });
    }
  }

  dust(pos, amount = 1) {
    this.emit({ pos: { x: pos.x, y: 0.1, z: pos.z }, count: Math.round(8 * amount), speed: 1.8 * amount, up: 1.2, gravity: 2, drag: 4, life: 0.5, size: 0.14, colors: ['#f3e2c7', '#e8d3b0', '#ffffff'] });
  }

  confetti(pos, colors = CONFETTI, amount = 1) {
    this.emit({ pos, count: Math.round(50 * amount), speed: 4.5, up: 6, gravity: 7, drag: 1.2, life: 1.6, size: 0.12, spin: 16, colors });
  }

  sparkle(pos, color = '#fff3a0') {
    this.emit({ pos, count: 14, speed: 2.5, up: 2, gravity: 0, drag: 3, life: 0.6, size: 0.09, colors: [color, '#ffffff'] });
  }

  explosion(pos) {
    this.emit({ pos, count: 46, speed: 6, up: 4, gravity: 6, drag: 2, life: 0.9, size: 0.22, colors: ['#ff8a3d', '#ffd23f', '#ff5a2e', '#fff3b0'] });
    this.emit({ pos, count: 26, speed: 2.5, up: 2, gravity: -1.5, drag: 1.8, life: 1.4, size: 0.34, colors: ['#5d5470', '#7a7290', '#a9a1bd'] });
  }

  fire(pos) {
    this.emit({ pos, count: 2, speed: 0.4, up: 1.6, gravity: -3, drag: 2, life: 0.45, size: 0.13, jitter: 0.25, colors: ['#ff5a2e', '#ffb02e', '#ffe28a'], floor: false });
  }

  bells(pos) {
    this.emit({ pos, count: 30, speed: 3, up: 7, gravity: 9, drag: 0.8, life: 1.8, size: 0.16, spin: 8, colors: ['#ffd23f', '#ffcf3a', '#e0a000'] });
  }

  // A white arc of cubes in front of a player swiping for the ball.
  swipe(pos, facing) {
    for (let i = 0; i < 9; i++) {
      const a = facing - 0.9 + (i / 8) * 1.8;
      const r = 0.75;
      this.emit({ pos: { x: pos.x + Math.sin(a) * r, y: 0.75 + i * 0.03, z: pos.z + Math.cos(a) * r }, count: 1, speed: 0.4, up: 0.2, gravity: 0, drag: 6, life: 0.22, size: 0.1, jitter: 0.02, colors: ['#ffffff', '#fff6c8'], floor: false });
    }
  }

  stars(pos) {
    this.emit({ pos, count: 2, speed: 0.6, up: 0.3, gravity: 0, drag: 2, life: 0.6, size: 0.12, colors: ['#fff3a0', '#ffd23f', '#ffffff'], floor: false });
  }

  update(dt) {
    let n = 0;
    const ps = this.ps;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      if (p.age >= p.life) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy = p.vy * d - p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floor && p.y < p.size / 2) {
        p.y = p.size / 2;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rx += p.spin * dt;
      p.ry += p.spin * 0.7 * dt;
      const k = 1 - p.age / p.life;
      const sz = p.size * Math.min(1, k * 3);
      e.set(p.rx, p.ry, 0);
      q.setFromEuler(e);
      m.compose(v.set(p.x, p.y, p.z), q, s.set(sz, sz, sz));
      this.mesh.setMatrixAt(n, m);
      this.mesh.setColorAt(n, col.set(p.color));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.ps.length = 0;
    this.mesh.count = 0;
  }
}
