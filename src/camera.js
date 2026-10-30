import * as THREE from 'three';
import { COURT, HOOPS, clamp, damp } from './config.js';

// A diorama camera. In landscape it sits off the left sideline, so the hoop
// is on the left and shots arc across the screen; in portrait it swings
// round behind the play so the court runs up the tall screen. Either way it
// keeps the hoop, the ball and your player in frame and zooms with the play.
const LANDSCAPE = {
  yaw: 1.12,
  pitch: 0.55,
  fov: 30,
  minHalf: 3.2,
  rect: { x0: -0.92, x1: 0.92, y0: -0.86, y1: 0.72 },
};
const PORTRAIT = {
  yaw: 0.42,
  pitch: 0.7,
  fov: 38,
  minHalf: 2.6,
  rect: { x0: -0.95, x1: 0.95, y0: -0.4, y1: 0.78 },
};

const v = new THREE.Vector3();
// Points that keep a hoop in frame: the top corners of its board and the
// floor under the rim.
const HOOP_PTS = HOOPS.map((h) => [
  new THREE.Vector3(-COURT.board.halfW, COURT.board.top + 0.2, h.board),
  new THREE.Vector3(COURT.board.halfW, COURT.board.top + 0.2, h.board),
  new THREE.Vector3(0, 0, h.z),
]);
// On a full court the hoop only pulls the framing this far from the play;
// further away the camera just looks towards it.
const HOOP_REACH = 11;

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.probe = camera.clone();
    this.pos = new THREE.Vector3(-14, 12, 14);
    this.look = new THREE.Vector3(0, 1, 5);
    this.dist = 22;
    this.shakeAmt = 0;
    this.punchAmt = 0;
    this.snap = true;
    this.menu = false;
    this.pts = [];
    this.dir = new THREE.Vector3();
    this.target = new THREE.Vector3();
    // Ground-plane basis for screen-relative controls.
    this.forward = { x: 0, z: -1 };
    this.right = { x: 1, z: 0 };
  }

  get portrait() {
    return this.camera.aspect < 0.85;
  }

  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  // Quick zoom-in for big moments.
  punch(a) {
    this.punchAmt = Math.max(this.punchAmt, a);
  }

  resize(w, h) {
    const cam = this.camera;
    cam.aspect = w / h;
    const cfg = this.portrait ? PORTRAIT : LANDSCAPE;
    cam.fov = cfg.fov;
    // Shift the image so the framing rectangle's centre is where the court
    // sits on screen, not the middle of the screen.
    const s = (cfg.rect.y0 + cfg.rect.y1) / 2;
    cam.setViewOffset(1000 * cam.aspect, 1000, 0, s * 500, 1000 * cam.aspect, 1000);
    cam.updateProjectionMatrix();
    this.probe.copy(cam);
    this.snap = true;
  }

  fitDistance(target, dir, rect) {
    const cam = this.probe;
    let lo = 3;
    let hi = 120;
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

  // focus: points that should stay on screen (ball, your player...);
  // hoop: the hoop being attacked; full: the play uses the whole court.
  update(dt, focus, t, hoop = HOOPS[0], full = false) {
    const cfg = this.portrait ? PORTRAIT : LANDSCAPE;
    let yaw = cfg.yaw + (this.menu ? Math.sin(t * 0.12) * 0.25 : 0);
    let pitch = cfg.pitch;
    // Portrait, full court: the camera stays at the far end (so up on the
    // stick never flips), and tips over to look down from above as the play
    // comes towards it, so the near hoop isn't hidden.
    if (this.portrait && full && !this.menu) {
      const k = clamp((this.look.z - 13) / 9, 0, 1);
      const e = k * k * (3 - 2 * k);
      pitch += e * 0.4;
      yaw -= e * 0.22;
    }
    const cp = Math.cos(pitch);
    this.dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    this.forward = { x: Math.sin(yaw), z: -Math.cos(yaw) };
    this.right = { x: Math.cos(yaw), z: Math.sin(yaw) };

    // On the menu, a wide shot of the whole court as a backdrop.
    if (this.menu) {
      this.target.set(0, 0.5, COURT.length / 2);
      this.pts.length = 0;
      for (const x of [-COURT.halfW, COURT.halfW]) for (const z of [-1, COURT.length + 1]) this.pts.push(new THREE.Vector3(x, 0, z));
      this.follow(dt, this.fitDistance(this.target, this.dir, cfg.rect) * 0.82, 1.2);
      return;
    }
    // Frame the hoop, the focus points with a little room around each, and a
    // minimum-size box so the camera never zooms in absurdly close.
    let cx = 0;
    let cz = 0;
    for (const p of focus) {
      cx += p.x;
      cz += p.z;
    }
    const n = Math.max(1, focus.length);
    cx = focus.length ? cx / n : 0;
    cz = focus.length ? cz / n : 5;
    // Lean the look point towards the hoop so both stay comfortable; far
    // from it, lean only part of the way.
    const toHoop = hoop.z - cz;
    const near = Math.abs(toHoop) < HOOP_REACH;
    cx = clamp(cx * 0.75, -6, 6);
    cz = near ? cz * 0.7 + hoop.z * 0.3 : cz + Math.sign(toHoop) * 2;
    cz = clamp(cz, 1, full ? COURT.length - 1 : 11);
    this.target.set(cx, 1.1, cz);
    this.pts.length = 0;
    const h = cfg.minHalf;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.pts.push(new THREE.Vector3(cx + sx * h, 0, cz + sz * h));
    if (near) for (const p of HOOP_PTS[hoop.idx]) this.pts.push(p);
    else {
      // Show the court ahead, towards the hoop.
      const az = cz + Math.sign(toHoop) * (h + 3.5);
      this.pts.push(new THREE.Vector3(cx, 0, az), new THREE.Vector3(cx, 2.5, az));
    }
    for (const p of focus) {
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) this.pts.push(new THREE.Vector3(p.x + dx, p.y, p.z + dz));
      this.pts.push(new THREE.Vector3(p.x, p.y + 2.5, p.z));
    }

    this.follow(dt, this.fitDistance(this.target, this.dir, cfg.rect) * (1 - this.punchAmt * 0.18), 3);
  }

  // Ease towards the framing, then apply the zoom punch and shake.
  follow(dt, want, rate) {
    const k = this.snap ? 1 : damp(rate, dt);
    this.snap = false;
    this.dist += (want - this.dist) * k;
    this.look.lerp(this.target, k);
    this.pos.copy(this.look).addScaledVector(this.dir, this.dist);

    this.punchAmt = Math.max(0, this.punchAmt - dt * 1.6);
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
