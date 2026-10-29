import * as THREE from 'three';
import { COURT, clamp, damp } from './config.js';

// Two framings: landscape shows the whole half court; portrait follows the
// ball sideways and keeps the court in the top of the screen so thumbs and
// touch controls sit below it.
const LANDSCAPE = {
  pitch: 0.7,
  fov: 34,
  follow: 0.45,
  halfWindow: 6.9,
  near: 10.9,
  rect: { x0: -0.97, x1: 0.97, y0: -0.97, y1: 0.74 },
};
const PORTRAIT = {
  pitch: 0.98,
  fov: 48,
  follow: 0.8,
  halfWindow: 4.9,
  near: 11.6,
  rect: { x0: -1.0, x1: 1.0, y0: -0.34, y1: 0.8 },
};

const v = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.probe = camera.clone();
    this.pos = new THREE.Vector3(0, 14, 22);
    this.look = new THREE.Vector3(0, 0.6, 5.5);
    this.shakeAmt = 0;
    this.snap = true;
    this.menu = false;
    this.pts = Array.from({ length: 7 }, () => new THREE.Vector3());
    this.dir = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.want = new THREE.Vector3();
  }

  get portrait() {
    return this.camera.aspect < 0.85;
  }

  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  resize(w, h) {
    const cam = this.camera;
    cam.aspect = w / h;
    const cfg = this.portrait ? PORTRAIT : LANDSCAPE;
    cam.fov = cfg.fov;
    // Shift the image so the framing rectangle's centre is the screen centre
    // of the court, not the middle of the screen.
    const s = (cfg.rect.y0 + cfg.rect.y1) / 2;
    cam.setViewOffset(1000 * cam.aspect, 1000, 0, s * 500, 1000 * cam.aspect, 1000);
    cam.updateProjectionMatrix();
    this.probe.copy(cam);
    this.snap = true;
  }

  fitDistance(target, dir, rect) {
    const cam = this.probe;
    let lo = 4;
    let hi = 90;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      cam.position.copy(target).addScaledVector(dir, mid);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let ok = true;
      for (const p of this.pts) {
        v.copy(p).project(cam);
        if (v.z > 1 || v.x < rect.x0 || v.x > rect.x1 || v.y < rect.y0 || v.y > rect.y1) {
          ok = false;
          break;
        }
      }
      if (ok) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  update(dt, focus, t) {
    const cfg = this.portrait ? PORTRAIT : LANDSCAPE;
    const yaw = this.menu ? Math.sin(t * 0.12) * 0.16 : 0;
    const cp = Math.cos(cfg.pitch);
    this.dir.set(Math.sin(yaw) * cp, Math.sin(cfg.pitch), Math.cos(yaw) * cp);
    const cx = clamp(focus.x * cfg.follow, -(7.9 - cfg.halfWindow), 7.9 - cfg.halfWindow);
    const cz = 5.3 + (focus.z - 5.5) * 0.12;
    this.target.set(cx, 0.6, cz);
    const hw = cfg.halfWindow;
    const P = this.pts;
    P[0].set(cx - hw, 0, -0.5);
    P[1].set(cx + hw, 0, -0.5);
    P[2].set(cx - hw, 0, cfg.near);
    P[3].set(cx + hw, 0, cfg.near);
    P[4].set(-COURT.board.halfW, COURT.board.top + 0.1, COURT.board.z);
    P[5].set(COURT.board.halfW, COURT.board.top + 0.1, COURT.board.z);
    P[6].set(cx, 0, cfg.near + 0.2);
    const d = this.fitDistance(this.target, this.dir, cfg.rect);
    this.want.copy(this.target).addScaledVector(this.dir, d);
    const k = this.snap ? 1 : damp(3.5, dt);
    this.snap = false;
    this.pos.lerp(this.want, k);
    this.look.lerp(this.target, k);

    this.shakeAmt *= Math.exp(-7 * dt);
    const s = this.shakeAmt;
    this.camera.position.set(
      this.pos.x + (Math.random() - 0.5) * s,
      this.pos.y + (Math.random() - 0.5) * s,
      this.pos.z + (Math.random() - 0.5) * s * 0.5,
    );
    this.camera.lookAt(this.look);
  }
}
