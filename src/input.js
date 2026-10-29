// Keyboard, touch (floating joystick + buttons) and gamepad, merged into one
// move vector and three buttons: a = shoot/block, b = juke/steal, c = pass.

const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  a: ['Space', 'KeyJ', 'KeyZ'],
  b: ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyX'],
  c: ['KeyE', 'KeyL', 'KeyC'],
};
const GAME_KEYS = new Set(Object.values(KEYS).flat());

class Button {
  constructor() {
    this.down = false;
    this.pressed = false;
    this.released = false;
    this.sources = new Set();
  }
  set(src, on) {
    if (on) this.sources.add(src);
    else this.sources.delete(src);
    const down = this.sources.size > 0;
    if (down && !this.down) this.pressed = true;
    if (!down && this.down) this.released = true;
    this.down = down;
  }
}

export class Input {
  constructor({ onPause } = {}) {
    this.move = { x: 0, z: 0 };
    this.a = new Button();
    this.b = new Button();
    this.c = new Button();
    this.keys = new Set();
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.enabled = false;
    this.onPause = onPause;
    this.touchMode = window.matchMedia('(pointer: coarse)').matches;
    this.padPrev = [];

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.enabled && !e.repeat) this.onPause?.();
        return;
      }
      if (!this.enabled || !GAME_KEYS.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.syncKeys();
    });
    window.addEventListener('keyup', (e) => {
      if (!GAME_KEYS.has(e.code)) return;
      this.keys.delete(e.code);
      this.syncKeys();
    });
    window.addEventListener('blur', () => this.reset());
    // Pointer type, not touch/mouse events: browsers fire fake mouse events
    // after a tap, which would flip the controls back off.
    window.addEventListener('pointerdown', (e) => this.setTouchMode(e.pointerType !== 'mouse'), { capture: true });

    this.bindStick();
    for (const [name, id] of [
      ['a', '#btn-a'],
      ['b', '#btn-b'],
      ['c', '#btn-c'],
    ]) {
      this.bindButton(document.querySelector(id), this[name]);
    }
  }

  setTouchMode(on) {
    if (this.touchMode === on) return;
    this.touchMode = on;
    document.body.classList.toggle('touch', on);
  }

  syncKeys() {
    const k = (list) => list.some((c) => this.keys.has(c));
    this.a.set('key', k(KEYS.a));
    this.b.set('key', k(KEYS.b));
    this.c.set('key', k(KEYS.c));
  }

  bindStick() {
    const zone = document.querySelector('#stick-zone');
    const base = document.querySelector('#stick-base');
    const knob = document.querySelector('#stick-knob');
    const R = 52;
    const show = (on) => base.classList.toggle('active', on);
    const place = () => {
      const s = this.stick;
      if (s.id === null) {
        // Back to the resting spot in the corner.
        base.style.transform = '';
        knob.style.transform = '';
        return;
      }
      base.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
      knob.style.transform = `translate(${s.x * R}px, ${s.y * R}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick.id !== null) return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      Object.assign(this.stick, { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, x: 0, y: 0, left: r.left, top: r.top });
      show(true);
      place();
    });
    zone.addEventListener('pointermove', (e) => {
      const s = this.stick;
      if (e.pointerId !== s.id) return;
      let dx = (e.clientX - s.left - s.ox) / R;
      let dy = (e.clientY - s.top - s.oy) / R;
      const l = Math.hypot(dx, dy);
      if (l > 1) {
        // Drag the base along so the stick never "runs out".
        s.ox += (dx / l) * (l - 1) * R;
        s.oy += (dy / l) * (l - 1) * R;
        dx /= l;
        dy /= l;
      }
      s.x = dx;
      s.y = dy;
      place();
    });
    const end = (e) => {
      if (e.pointerId !== this.stick.id) return;
      Object.assign(this.stick, { id: null, x: 0, y: 0 });
      show(false);
      place();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  bindButton(el, btn) {
    const src = (e) => `p${e.pointerId}`;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      btn.set(src(e), true);
      el.classList.add('down');
    });
    const up = (e) => {
      btn.set(src(e), false);
      if (btn.sources.size === 0) el.classList.remove('down');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected);
    if (!pad) return null;
    const btn = (i) => !!pad.buttons[i]?.pressed;
    this.a.set('pad', btn(0) || btn(7));
    this.b.set('pad', btn(2) || btn(6));
    this.c.set('pad', btn(1) || btn(5));
    const start = btn(9);
    if (start && !this.padPrev[9] && this.enabled) this.onPause?.();
    this.padPrev[9] = start;
    let x = pad.axes[0] || 0;
    let z = pad.axes[1] || 0;
    if (btn(12)) z = -1;
    if (btn(13)) z = 1;
    if (btn(14)) x = -1;
    if (btn(15)) x = 1;
    const l = Math.hypot(x, z);
    if (l < 0.22) return null;
    return { x: x / Math.max(1, l), z: z / Math.max(1, l) };
  }

  // Called once per rendered frame before simulation.
  poll() {
    const k = (list) => (list.some((c) => this.keys.has(c)) ? 1 : 0);
    let x = k(KEYS.right) - k(KEYS.left);
    let z = k(KEYS.down) - k(KEYS.up);
    if (x || z) {
      const l = Math.hypot(x, z);
      x /= l;
      z /= l;
    }
    const pad = this.pollPad();
    if (this.stick.id !== null) {
      const l = Math.hypot(this.stick.x, this.stick.y);
      // Small dead zone, then full speed quickly: arcade feel.
      const m = l < 0.15 ? 0 : Math.min(1, (l - 0.15) / 0.55);
      x = l > 0 ? (this.stick.x / l) * m : 0;
      z = l > 0 ? (this.stick.y / l) * m : 0;
    } else if (pad) {
      x = pad.x;
      z = pad.z;
    }
    this.move.x = x;
    this.move.z = z;
  }

  // Edge flags live until one simulation step has seen them.
  consumeEdges() {
    for (const b of [this.a, this.b, this.c]) {
      b.pressed = false;
      b.released = false;
    }
  }

  reset() {
    this.keys.clear();
    for (const b of [this.a, this.b, this.c]) {
      b.sources.clear();
      b.down = false;
      b.pressed = false;
      b.released = false;
    }
    Object.assign(this.stick, { id: null, x: 0, y: 0 });
    const base = document.querySelector('#stick-base');
    if (base) {
      base.classList.remove('active');
      base.style.transform = '';
      base.firstElementChild.style.transform = '';
    }
    document.querySelectorAll('.act.down').forEach((el) => el.classList.remove('down'));
  }
}
