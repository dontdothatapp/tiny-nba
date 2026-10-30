// Keyboard, touch (floating joystick + buttons) and gamepad, merged into one
// move vector and three buttons: a = shoot/block, b = juke/steal, c = pass.
// Off the court, a gamepad sends menu moves to onPad instead.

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
// Standard gamepad layout: A or right trigger, X or left trigger, B or
// right bumper.
const PAD = { a: [0, 7], b: [2, 6], c: [1, 5] };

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
  constructor({ onPause, onPad } = {}) {
    this.move = { x: 0, z: 0 };
    this.a = new Button();
    this.b = new Button();
    this.c = new Button();
    this.keys = new Set();
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.enabled = false;
    this.onPause = onPause;
    this.onPad = onPad;
    this.touchMode = window.matchMedia('(pointer: coarse)').matches;
    this.padMode = false;
    this.padPrev = {};
    this.padLatch = new Set();

    window.addEventListener('keydown', (e) => {
      this.setPadMode(false);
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
    window.addEventListener(
      'pointerdown',
      (e) => {
        this.setPadMode(false);
        this.setTouchMode(e.pointerType !== 'mouse');
      },
      { capture: true },
    );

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

  setPadMode(on) {
    if (this.padMode === on) return;
    this.padMode = on;
    document.body.classList.toggle('pad', on);
  }

  // Every connected controller counts: macOS can list one twice (the real
  // one and a virtual copy), and only one of the two may send anything.
  pads() {
    try {
      return navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : [];
    } catch {
      // An embedded page can be refused controllers altogether.
      return [];
    }
  }

  pollPad() {
    const pads = this.pads();
    const held = (i) => pads.some((p) => p.buttons[i]?.pressed);
    // The stick pushed furthest, unless the d-pad is held.
    let x = 0;
    let z = 0;
    for (const p of pads) {
      const px = p.axes[0] || 0;
      const pz = p.axes[1] || 0;
      if (Math.hypot(px, pz) > Math.hypot(x, z)) [x, z] = [px, pz];
    }
    if (held(12)) z = -1;
    if (held(13)) z = 1;
    if (held(14)) x = -1;
    if (held(15)) x = 1;
    const l = Math.hypot(x, z);
    if (l > 0.5 || pads.some((p) => p.buttons.some((b) => b.pressed))) {
      this.setPadMode(true);
      this.setTouchMode(false);
    }

    // A button still held when play starts (the A that pressed Play) waits
    // to be let go, so it can't shoot the moment the game begins.
    for (const [name, ids] of Object.entries(PAD)) {
      const down = ids.some(held);
      if (!down) this.padLatch.delete(name);
      else if (!this.enabled) this.padLatch.add(name);
      this[name].set('pad', down && this.enabled && !this.padLatch.has(name));
    }

    // Menu moves fire once per press; the stick has to go most of the way.
    const along = Math.abs(z) > Math.abs(x);
    const now = {
      up: along && z < -0.5,
      down: along && z > 0.5,
      left: !along && x < -0.5,
      right: !along && x > 0.5,
      ok: held(0),
      back: held(1),
      start: held(9),
    };
    const fire = Object.keys(now).filter((k) => now[k] && !this.padPrev[k] && (!this.enabled || k === 'start'));
    this.padPrev = now;
    fire.forEach((k) => this.onPad?.(k));

    if (l < 0.22) return null;
    return { x: x / Math.max(1, l), z: z / Math.max(1, l) };
  }

  // What the #pad overlay shows: every controller the browser has found
  // and what each one is pressing.
  padStatus() {
    let pads;
    try {
      pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : null;
    } catch (e) {
      return `Controllers blocked: ${e.message}`;
    }
    if (!pads) return 'This browser has no controller support';
    if (!pads.length) return 'No controller yet: press a button on it with this page in front';
    return pads
      .map((p) => {
        const held = p.buttons.flatMap((b, i) => (b.pressed ? [i] : []));
        const axes = p.axes.map((a) => a.toFixed(2)).join(' ');
        return `#${p.index} ${p.id}\n   ${p.mapping || 'no mapping'} · held [${held.join(' ')}] · axes ${axes}`;
      })
      .join('\n');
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
