import * as THREE from 'three';
import {
  COURT,
  PLAYER,
  HEIGHTS,
  BALL_R,
  SHOT_CLOCK,
  METER_TIME,
  METER_PERFECT,
  METER_PERFECT_WINDOW,
  METER_GOOD_WINDOW,
  METER_AUTO_RELEASE,
  MODES,
  DIFFICULTY,
  PALETTE,
  distToHoop,
  isBeyondArc,
  makeChance,
  clamp,
  rand,
  pick,
} from './config.js';
import { Player } from './player.js';
import { Ball } from './ball.js';
import { thinkAI } from './ai.js';

const HOOP = COURT.hoop;
const tmp = new THREE.Vector3();

const JERSEY_NUMBERS = [
  [1, 7, 23],
  [3, 11, 30],
];

export class Game {
  constructor({ scene, court, ui, audio, rig }) {
    this.scene = scene;
    this.court = court;
    this.ui = ui;
    this.audio = audio;
    this.rig = rig;
    this.ball = new Ball();
    scene.add(this.ball.mesh, this.ball.trailGroup);
    this.players = [];
    this.teams = [];
    this.phase = 'idle';
    this.phaseT = 0;
    this.time = 0;
    this.paused = false;
    this.onOver = null;
    this.layout = new Map();
  }

  start({ mode = '1v1', difficulty = 'pro', target = 11, demo = false }) {
    for (const p of this.players) this.scene.remove(p.group);
    this.mode = mode;
    this.size = MODES[mode].size;
    this.diffKey = difficulty;
    this.diff = DIFFICULTY[difficulty];
    this.mateDiff = DIFFICULTY.pro;
    this.target = target;
    this.demo = demo;
    this.humanTeam = demo ? -1 : 0;
    this.controlled = null;
    this.winner = -1;
    this.tipShown = false;
    const seedBase = Math.floor(Math.random() * 50);
    this.teams = [0, 1].map((t) => ({
      idx: t,
      score: 0,
      colors: PALETTE.teams[t],
      players: [],
      stats: { fga: 0, fgm: 0, twoA: 0, twoM: 0, dunks: 0, blocks: 0, steals: 0 },
    }));
    this.players = [];
    for (const team of this.teams) {
      for (let s = 0; s < this.size; s++) {
        const p = new Player({
          team: team.idx,
          slot: s,
          number: JERSEY_NUMBERS[team.idx][s],
          colors: team.colors,
          seed: seedBase + team.idx * 3 + s,
        });
        team.players.push(p);
        this.players.push(p);
        this.scene.add(p.group);
      }
    }
    for (const p of this.players) p.mark = this.teams[1 - p.team].players[p.slot];
    this.ui.setTeams(this.teams, demo);
    this.ui.setScores(0, 0, target);
    this.setupCheck(demo ? (Math.random() < 0.5 ? 0 : 1) : 0);
  }

  diffFor(p) {
    return this.demo || p.team === 1 ? this.diff : this.mateDiff;
  }

  opponents(p) {
    return this.teams[1 - p.team].players;
  }

  checkLayout(off) {
    const layout = new Map();
    const o = this.teams[off].players;
    const d = this.teams[1 - off].players;
    const spots = [
      { x: rand(-0.6, 0.6), z: 9.3 },
      ...(Math.random() < 0.5
        ? [
            { x: -5.6, z: 6.1 },
            { x: 6.95, z: 1.5 },
          ]
        : [
            { x: -6.95, z: 1.5 },
            { x: 5.6, z: 6.1 },
          ]),
    ];
    o.forEach((p, i) => layout.set(p, spots[i]));
    d.forEach((p, i) => {
      const s = spots[i];
      const dx = HOOP.x - s.x;
      const dz = HOOP.z - s.z;
      const l = Math.hypot(dx, dz);
      layout.set(p, { x: s.x + (dx / l) * 1.5, z: s.z + (dz / l) * 1.5 });
    });
    return layout;
  }

  setupCheck(off) {
    this.offense = off;
    this.needsClear = false;
    this.shotClock = SHOT_CLOCK;
    this.resetClockOnGrab = false;
    this.layout = this.checkLayout(off);
    for (const p of this.players) {
      const s = this.layout.get(p);
      p.pos.set(s.x, 0, s.z);
      p.vel.set(0, 0, 0);
      p.y = 0;
      p.vy = 0;
      p.action = null;
      p.hasBall = false;
      p.brain = {};
      p.pendingJump = -1;
      const target = p.team === off ? HOOP : p.mark.pos;
      p.facing = Math.atan2(target.x - p.pos.x, target.z - p.pos.z);
    }
    const holder = this.teams[off].players[0];
    this.giveBall(holder, true);
    holder.action = { type: 'hold', t: 0, dur: 0.9 };
    this.phase = 'check';
    this.phaseT = 0;
    this.updateControl(true);
    const name = this.teams[off].colors.name;
    const title = off === this.humanTeam ? 'YOUR BALL' : this.demo ? `${name} BALL` : 'CPU BALL';
    // The first check of a game doubles as the one-line tutorial.
    const first = !this.demo && this.teams[0].score + this.teams[1].score === 0 && !this.tipShown;
    if (first) this.tipShown = true;
    this.ui.banner(title, first ? 'Hold shoot, let go in the green' : 'Check', first ? 1800 : 900);
    this.ui.setPossession(off, false);
  }

  giveBall(p, silent = false) {
    const b = this.ball;
    for (const q of this.players) q.hasBall = false;
    b.state = 'held';
    b.holder = p;
    b.shot = null;
    b.passInfo = null;
    b.rimOn = true;
    b.setTrail(false);
    p.hasBall = true;
    p.brain.drive = null;
    if (silent) return;
    if (p.team !== this.offense) {
      this.offense = p.team;
      this.needsClear = true;
      this.shotClock = SHOT_CLOCK;
    } else if (this.resetClockOnGrab) {
      this.shotClock = SHOT_CLOCK;
    }
    this.resetClockOnGrab = false;
    this.ui.setPossession(this.offense, this.needsClear);
  }

  // Which of your players you steer: the ball handler on offense, the
  // defender on the ball on defense, the closest player to a loose ball.
  updateControl(force = false) {
    if (this.humanTeam < 0) return;
    const team = this.teams[this.humanTeam].players;
    const b = this.ball;
    let want = this.controlled;
    if (b.state === 'held') want = b.holder.team === this.humanTeam ? b.holder : team[b.holder.slot];
    else if (b.state === 'pass') want = b.passInfo.team === this.humanTeam ? b.passInfo.to : team[b.passInfo.to.slot];
    else if (b.state === 'loose' && this.phase === 'live') {
      let best = want;
      let bd = want ? Math.hypot(want.pos.x - b.pos.x, want.pos.z - b.pos.z) : 1e9;
      for (const p of team) {
        const d = Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
        if (d < bd - 1) {
          best = p;
          bd = d;
        }
      }
      want = best;
    }
    if (!want) want = team[0];
    if (want !== this.controlled || force) {
      if (this.controlled) {
        this.controlled.human = false;
        this.controlled.ring.visible = false;
        this.controlled.brain = {};
      }
      want.human = true;
      want.ring.visible = true;
      this.controlled = want;
    }
  }

  update(dt, input) {
    if (this.phase === 'idle' || this.paused) return;
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === 'check' && this.phaseT > 0.9) {
      this.phase = 'live';
      this.phaseT = 0;
      for (const p of this.players) if (p.action?.type === 'hold') p.action = null;
    }
    const live = this.phase === 'live';
    this.updateControl();

    for (const p of this.players) {
      p.speedMult = p.human ? 1 : this.diffFor(p).aiSpeed;
      if (p.human && live) this.humanIntent(p, input);
      else if (p.human) {
        p.intent.x = p.intent.z = 0;
        thinkAI(this, p, dt);
      } else thinkAI(this, p, dt);
    }
    for (const p of this.players) {
      if (p.pendingJump >= 0) {
        p.pendingJump -= dt;
        if (p.pendingJump < 0) this.jump(p);
      }
      if (p.action?.type === 'shot') this.updateShot(p);
      if (p.action?.type === 'dunk' && !p.action.slammed && p.action.t >= p.action.dur) this.slam(p);
    }
    for (const p of this.players) p.step(dt);
    this.separate();
    this.updateBall(dt);
    this.updateRules(dt);
  }

  humanIntent(p, input) {
    p.intent.x = input.move.x;
    p.intent.z = input.move.z;
    const b = this.ball;
    p.faceTarget = null;
    const handler = b.state === 'held' ? b.holder : null;
    if (handler && handler.team !== p.team) p.faceTarget = Math.atan2(handler.pos.x - p.pos.x, handler.pos.z - p.pos.z);
    else if (p.hasBall) p.faceTarget = Math.atan2(HOOP.x - p.pos.x, HOOP.z - p.pos.z);

    if (input.a.pressed) {
      if (p.hasBall) this.startShot(p);
      else this.jump(p);
    }
    if (input.a.released && p.action?.type === 'shot' && !p.action.released) this.releaseShot(p);
    if (input.b.pressed) {
      if (p.hasBall) this.juke(p, input.move);
      else this.steal(p);
    }
    if (input.c.pressed && p.hasBall) this.pass(p, input.move);
  }

  // ---- actions --------------------------------------------------------

  startShot(p) {
    if (!p.hasBall || p.airborne) return;
    if (p.action && p.action.type !== 'hold' && p.action.type !== 'juke') return;
    if (this.needsClear && p.team === this.offense) {
      if (p.human) {
        this.ui.banner('TAKE IT BACK', 'Clear the ball past the arc first', 1100);
        this.audio.deny();
      }
      return;
    }
    if (distToHoop(p.pos.x, p.pos.z) < PLAYER.dunkRange) {
      this.startDunk(p);
      return;
    }
    p.action = { type: 'shot', t: 0, released: false, fill: 0 };
    if (!p.human) p.action.aiRelease = this.rollRelease(this.diffFor(p));
    p.vy = PLAYER.shotJumpV;
    p.y = 0.01;
    p.vel.multiplyScalar(0.25);
    p.facing = Math.atan2(HOOP.x - p.pos.x, HOOP.z - p.pos.z);
    this.audio.hop();
    if (p.human) this.ui.meterStart(this.diff.window);
    this.scheduleContests(p, 2.6);
  }

  rollRelease(diff) {
    const r = Math.random();
    const W = METER_PERFECT_WINDOW;
    if (r < diff.perfect) return METER_PERFECT + rand(-W, W) * 0.8;
    if (r < diff.perfect + diff.good) return METER_PERFECT + (Math.random() < 0.5 ? -1 : 1) * rand(W * 1.1, METER_GOOD_WINDOW * 0.95);
    return Math.random() < 0.5
      ? rand(0.35, METER_PERFECT - METER_GOOD_WINDOW - 0.03)
      : rand(METER_PERFECT + METER_GOOD_WINDOW + 0.03, METER_AUTO_RELEASE);
  }

  updateShot(p) {
    const a = p.action;
    if (a.released) return;
    a.fill = a.t / METER_TIME;
    if (p.human) this.ui.meterFill(a.fill);
    if ((!p.human && a.fill >= a.aiRelease) || a.fill >= METER_AUTO_RELEASE) this.releaseShot(p);
  }

  contest(p) {
    let c = 0;
    const hx = HOOP.x - p.pos.x;
    const hz = HOOP.z - p.pos.z;
    const hl = Math.hypot(hx, hz) || 1;
    for (const q of this.opponents(p)) {
      const dx = q.pos.x - p.pos.x;
      const dz = q.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.4) continue;
      const front = (dx * hx + dz * hz) / ((d || 1) * hl);
      let f = clamp((2.4 - d) / 1.6, 0, 1) * (front > 0.1 ? 1 : 0.4);
      if (q.airborne) f = Math.min(1, f + 0.3);
      if (q.action?.type === 'stumble') f *= 0.2;
      c = Math.max(c, f);
    }
    return c;
  }

  scheduleContests(shooter, range) {
    for (const q of this.opponents(shooter)) {
      if (q.human || q.action || q.airborne) continue;
      const d = Math.hypot(q.pos.x - shooter.pos.x, q.pos.z - shooter.pos.z);
      if (d > range) continue;
      const diff = this.diffFor(q);
      if (Math.random() < diff.contest) q.pendingJump = rand(0.06, 0.2) + (1 - diff.contest) * 0.12;
    }
  }

  releaseShot(p) {
    const a = p.action;
    a.released = true;
    const fill = a.t / METER_TIME;
    const win = p.human ? this.diff.window : 1;
    const off = fill - METER_PERFECT;
    let quality;
    if (Math.abs(off) <= METER_PERFECT_WINDOW * win) quality = 'perfect';
    else if (Math.abs(off) <= METER_GOOD_WINDOW * win) quality = 'good';
    else quality = off < 0 ? 'early' : 'late';

    const d = distToHoop(p.pos.x, p.pos.z);
    const points = isBeyondArc(p.pos.x, p.pos.z) ? 2 : 1;
    const contest = this.contest(p);
    const make = Math.random() < makeChance(d, quality, contest);

    const f = p.forward();
    const from = new THREE.Vector3(p.pos.x + f.x * 0.22, p.y + HEIGHTS.release, p.pos.z + f.z * 0.22);
    const to = new THREE.Vector3(HOOP.x, HOOP.y, HOOP.z);
    let ux = HOOP.x - from.x;
    let uz = HOOP.z - from.z;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    if (make) {
      to.x += rand(-0.04, 0.04);
      to.z += rand(-0.04, 0.04);
    } else if ((quality === 'early' || quality === 'late') && Math.random() < 0.35) {
      // Air ball: short of the rim, or long off the glass.
      const k = quality === 'early' ? -rand(0.55, 0.9) : rand(0.5, 0.75);
      to.x += ux * k;
      to.z += uz * k;
    } else {
      const side = pick(['front', 'front', 'back', 'back', 'left', 'right']);
      let rx = ux;
      let rz = uz;
      if (side === 'front') (rx = -ux), (rz = -uz);
      if (side === 'left') (rx = uz), (rz = -ux);
      if (side === 'right') (rx = -uz), (rz = ux);
      const r = COURT.rimR + BALL_R * 0.2;
      to.x += rx * r;
      to.z += rz * r;
      to.y += 0.06;
    }
    const T = 0.52 + 0.1 * d;
    const b = this.ball;
    p.hasBall = false;
    p.cool.grab = 0.35;
    b.state = 'shot';
    b.launch(from, to, T);
    b.rimOn = !make;
    b.shot = { team: p.team, shooter: p, points, quality, make, hitRim: false, dunk: false, scored: false };
    b.setTrail(true, quality === 'perfect' ? '#5cff8f' : '#ffffff');

    const st = this.teams[p.team].stats;
    st.fga++;
    if (points === 2) st.twoA++;
    if (p.human) {
      this.ui.meterRelease(quality);
      const label = { perfect: 'PERFECT', good: 'GOOD', early: 'EARLY', late: 'LATE' }[quality];
      this.ui.popup(label, tmp.set(p.pos.x, p.y + HEIGHTS.head + 0.5, p.pos.z), `q-${quality}`);
      if (quality === 'perfect') this.audio.perfect();
    }
    this.audio.release();
    if (!p.airborne) p.action = null;
  }

  startDunk(p) {
    let ux = p.pos.x - HOOP.x;
    let uz = p.pos.z - HOOP.z;
    let l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    if (uz < 0.3) {
      uz = 0.3;
      l = Math.hypot(ux, uz);
      ux /= l;
      uz /= l;
    }
    const tx = HOOP.x + ux * 0.62;
    const tz = HOOP.z + uz * 0.62;
    const dist = Math.hypot(tx - p.pos.x, tz - p.pos.z);
    // Peak so the ball in hand ends up just above the rim.
    const peak = HOOP.y + 0.45 - HEIGHTS.slam;
    p.action = { type: 'dunk', t: 0, dur: 0.34 + dist * 0.1, fx: p.pos.x, fz: p.pos.z, tx, tz, ux, uz, peak, slammed: false };
    p.facing = Math.atan2(-ux, -uz);
    p.faceTarget = p.facing;
    this.audio.hop();
    this.scheduleContests(p, 3.2);
  }

  slam(p) {
    const a = p.action;
    a.slammed = true;
    const b = this.ball;
    const st = this.teams[p.team].stats;
    st.fga++;
    const f = p.forward();
    b.pos.set(p.pos.x + f.x * 0.22, p.y + HEIGHTS.slam, p.pos.z + f.z * 0.22);
    // A defender in the air near the ball swats it.
    for (const q of this.opponents(p)) {
      if (!q.airborne) continue;
      const qf = q.forward();
      const hand = tmp.set(q.pos.x + qf.x * 0.15, q.y + HEIGHTS.handsUp, q.pos.z + qf.z * 0.15);
      if (hand.distanceTo(b.pos) < 0.7) {
        p.hasBall = false;
        p.action = null;
        p.cool.grab = 0.5;
        b.state = 'loose';
        b.holder = null;
        b.vel.set(a.ux * rand(3, 5) + rand(-1.5, 1.5), rand(0.5, 2.5), a.uz * rand(3, 5));
        this.onBlock(q, 'REJECTED!');
        return;
      }
    }
    const make = Math.random() < 0.94 - 0.45 * this.contest(p);
    p.hasBall = false;
    p.cool.grab = 0.5;
    b.holder = null;
    if (make) {
      b.state = 'shot';
      b.launch(b.pos.clone(), new THREE.Vector3(HOOP.x, HOOP.y - 0.1, HOOP.z), 0.13);
      b.rimOn = false;
      b.shot = { team: p.team, shooter: p, points: 1, quality: 'dunk', make: true, hitRim: false, dunk: true, scored: false };
      p.action = { type: 'hang', t: 0, dur: 0.4 };
      this.court.hoop.bend(1);
      this.rig.shake(0.35);
      this.audio.dunk();
    } else {
      b.state = 'loose';
      b.rimOn = true;
      b.pos.set(HOOP.x + a.ux * 0.2, HOOP.y + 0.25, HOOP.z + a.uz * 0.2);
      b.vel.set(a.ux * rand(2, 3.5) + rand(-1, 1), rand(3, 4.5), a.uz * rand(2, 3.5));
      this.court.hoop.rattle();
      this.audio.rim(4);
      this.resetClockOnGrab = true;
      this.ui.popup('RIMMED OUT', tmp.set(HOOP.x, HOOP.y + 0.9, HOOP.z), 'q-late');
      p.action = null;
    }
  }

  jump(p) {
    if (p.airborne || (p.action && p.action.type !== 'reach')) return;
    p.vy = PLAYER.blockJumpV;
    p.y = 0.01;
    p.action = { type: 'block', t: 0 };
    p.vel.multiplyScalar(0.6);
  }

  steal(p) {
    if (p.cool.steal > 0 || p.action || p.airborne) return;
    p.cool.steal = p.human ? 0.6 : 0.9;
    p.action = { type: 'steal', t: 0, dur: 0.28 };
    const b = this.ball;
    const h = b.state === 'held' ? b.holder : null;
    if (!h || h.team === p.team) return;
    const dx = h.pos.x - p.pos.x;
    const dz = h.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.5) {
      p.action = { type: 'reach', t: 0, dur: 0.4 };
      return;
    }
    p.facing = Math.atan2(dx, dz);
    let chance = p.human ? 0.33 : this.diffFor(p).stealSkill;
    if (h.action?.type === 'shot' || h.action?.type === 'dunk') chance = 0;
    if (h.action?.type === 'juke') chance *= 0.4;
    // Reaching for the ball's side of the body works better.
    if (Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 0.95) chance += 0.15;
    else chance -= 0.1;
    if (Math.random() < chance) {
      h.hasBall = false;
      h.cool.grab = 0.5;
      b.holder = null;
      b.state = 'loose';
      b.vel.set((-dx / d) * 2 + rand(-1, 1), 2.4, (-dz / d) * 2 + rand(-1, 1));
      this.teams[p.team].stats.steals++;
      this.ui.popup('STEAL!', tmp.set(p.pos.x, HEIGHTS.head, p.pos.z), 'q-hype');
      this.audio.steal();
      this.crowdReact(p.team, 0.6);
    } else {
      p.action = { type: 'reach', t: 0, dur: 0.55 };
    }
  }

  juke(p, dir) {
    if (!p.hasBall || p.cool.juke > 0 || p.airborne) return;
    if (p.action && p.action.type !== 'hold') return;
    p.cool.juke = 1.0;
    let ux = HOOP.x - p.pos.x;
    let uz = HOOP.z - p.pos.z;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const px = uz;
    const pz = -ux;
    let sign = -p.dribbleSide;
    if (dir && Math.hypot(dir.x, dir.z) > 0.3) sign = Math.sign(dir.x * px + dir.z * pz) || sign;
    let dx = px * sign * 0.85 + ux * 0.5;
    let dz = pz * sign * 0.85 + uz * 0.5;
    const dl = Math.hypot(dx, dz);
    dx /= dl;
    dz /= dl;
    p.action = { type: 'juke', t: 0, dur: 0.34, dx, dz, spinMove: Math.random() < 0.35, spinDir: sign };
    this.audio.squeak();
    for (const q of this.opponents(p)) {
      if (q.airborne || q.action?.type === 'stumble') continue;
      const qx = q.pos.x - p.pos.x;
      const qz = q.pos.z - p.pos.z;
      const d = Math.hypot(qx, qz);
      if (d > 2.1 || (qx * ux + qz * uz) / (d || 1) < 0.2) continue;
      const resist = q.human ? 0.75 : this.diffFor(q).ankleResist;
      if (Math.random() > resist) {
        q.action = { type: 'stumble', t: 0, dur: q.human ? 0.5 : 0.85 };
        q.pendingJump = -1;
        this.ui.popup('ANKLES!', tmp.set(q.pos.x, HEIGHTS.head, q.pos.z), 'q-hype');
        this.audio.ooh();
        this.crowdReact(p.team, 0.5);
      } else if (!q.human) {
        q.brain.lagBoost = 0.25;
      }
    }
  }

  pass(p, dir, forced = null) {
    if (!p.hasBall || this.size < 2 || p.cool.pass > 0) return false;
    if (p.action && p.action.type !== 'juke' && p.action.type !== 'hold') return false;
    const mates = this.teams[p.team].players.filter((m) => m !== p);
    let r = forced;
    if (!r && dir && Math.hypot(dir.x, dir.z) > 0.35) {
      const dl = Math.hypot(dir.x, dir.z);
      let best = -2;
      for (const m of mates) {
        const mx = m.pos.x - p.pos.x;
        const mz = m.pos.z - p.pos.z;
        const ml = Math.hypot(mx, mz) || 1;
        const dot = (mx * dir.x + mz * dir.z) / (ml * dl);
        if (dot > best) {
          best = dot;
          r = m;
        }
      }
      if (best < 0.1) r = null;
    }
    if (!r) r = this.openestMate(p, this.needsClear && p.team === this.offense);
    if (!r) return false;
    const d = Math.hypot(r.pos.x - p.pos.x, r.pos.z - p.pos.z);
    const T = clamp(d / 15, 0.16, 0.65);
    const tx = clamp(r.pos.x + r.vel.x * T * 0.7, -7.2, 7.2);
    const tz = clamp(r.pos.z + r.vel.z * T * 0.7, 0.4, 11.2);
    const f = p.forward();
    const b = this.ball;
    p.hasBall = false;
    p.cool.pass = 0.4;
    p.cool.grab = 0.3;
    if (p.action?.type === 'hold') p.action = null;
    b.state = 'pass';
    b.launch(new THREE.Vector3(p.pos.x + f.x * 0.35, 1.25, p.pos.z + f.z * 0.35), new THREE.Vector3(tx, 1.3, tz), T);
    b.passInfo = { from: p, to: r, team: p.team, T, rolled: new Set() };
    r.brain.catchAt = { x: tx, z: tz };
    this.audio.pass();
    return true;
  }

  openestMate(p, beyondOnly) {
    let best = null;
    let bo = -1;
    for (const m of this.teams[p.team].players) {
      if (m === p) continue;
      if (beyondOnly && !isBeyondArc(m.pos.x, m.pos.z)) continue;
      let open = 9;
      for (const q of this.opponents(p)) open = Math.min(open, Math.hypot(q.pos.x - m.pos.x, q.pos.z - m.pos.z));
      if (open > bo) {
        bo = open;
        best = m;
      }
    }
    if (best) best.openness = bo;
    return best;
  }

  onBlock(q, label = 'BLOCKED!') {
    const b = this.ball;
    b.shot = null;
    b.rimOn = true;
    b.setTrail(false);
    this.teams[q.team].stats.blocks++;
    this.ui.popup(label, tmp.set(b.pos.x, b.pos.y + 0.6, b.pos.z), 'q-hype');
    this.audio.block();
    this.rig.shake(0.18);
    this.crowdReact(q.team, 0.7);
  }

  crowdReact(team, level) {
    this.court.crowd.cheer(team === 1 && !this.demo ? level * 0.4 : level);
    if (team === 0 || this.demo) this.audio.cheer(level);
    else this.audio.groan(level);
  }

  // ---- simulation -------------------------------------------------------

  separate() {
    const ps = this.players;
    const min = PLAYER.radius * 2;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i];
        const c = ps[j];
        if (a.y > 0.8 || c.y > 0.8) continue;
        if (a.action?.type === 'dunk' || c.action?.type === 'dunk') continue;
        const dx = c.pos.x - a.pos.x;
        const dz = c.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) / 2;
        const nx = dx / d;
        const nz = dz / d;
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        c.pos.x += nx * push;
        c.pos.z += nz * push;
      }
    }
  }

  updateBall(dt) {
    const b = this.ball;
    if (b.state === 'held') {
      const bounced = b.holder.ballAnchor(b.pos, dt);
      b.vel.copy(b.holder.vel);
      if (bounced) this.audio.dribble(b.holder.human ? 1 : 0.55);
      return;
    }
    const events = b.step(dt);
    for (const e of events) {
      if (e.type === 'rim') {
        this.audio.rim(e.power);
        this.court.hoop.rattle();
        if (b.shot) b.shot.hitRim = true;
        this.resetClockOnGrab = true;
      } else if (e.type === 'board') {
        this.audio.board(e.power);
        if (b.shot) b.shot.hitRim = true;
      } else if (e.type === 'floor') {
        this.audio.bounce(e.power);
      } else if (e.type === 'score') {
        this.onScore();
      }
    }

    if (b.state === 'shot') {
      if (b.flightT < 0.32 && b.shot && !b.shot.dunk) {
        for (const q of this.opponents(b.shot.shooter)) {
          if (!q.airborne) continue;
          const qf = q.forward();
          const hand = tmp.set(q.pos.x + qf.x * 0.15, q.y + HEIGHTS.handsUp, q.pos.z + qf.z * 0.15);
          if (hand.distanceTo(b.pos) < 0.42) {
            b.state = 'loose';
            let ox = b.pos.x - HOOP.x;
            let oz = b.pos.z - HOOP.z;
            const ol = Math.hypot(ox, oz) || 1;
            b.vel.set((ox / ol) * rand(2.5, 4.5) + rand(-2, 2), rand(-1, 2.5), (oz / ol) * rand(2.5, 4.5));
            this.onBlock(q);
            break;
          }
        }
      }
      if (b.state === 'shot' && b.shot && (b.shot.hitRim || (b.vel.y < 0 && b.pos.y < HOOP.y - 0.25))) {
        b.state = this.phase === 'live' ? 'loose' : 'dead';
        b.setTrail(false);
      }
    } else if (b.state === 'pass') {
      const info = b.passInfo;
      for (const q of this.players) {
        if (q === info.from && q.cool.grab > 0) continue;
        if (q.action?.type === 'stumble') continue;
        const dh = Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z);
        if (dh > 0.75 || Math.abs(b.pos.y - (q.y + 1.3)) > 1.0) continue;
        if (q.team === info.team) {
          this.giveBall(q);
          this.audio.catch();
          break;
        }
        if (!info.rolled.has(q)) {
          info.rolled.add(q);
          const chance = q.human ? 0.6 : 0.05 + this.diffFor(q).stealSkill * 0.3;
          if (Math.random() < chance) {
            this.giveBall(q);
            this.teams[q.team].stats.steals++;
            this.ui.popup('PICKED OFF!', tmp.set(q.pos.x, HEIGHTS.head, q.pos.z), 'q-hype');
            this.audio.steal();
            this.crowdReact(q.team, 0.6);
            break;
          }
        }
      }
      if (b.state === 'pass' && (b.flightT > info.T + 0.3 || b.pos.y < 0.4)) {
        b.state = 'loose';
        b.passInfo = null;
      }
    } else if (b.state === 'loose' && this.phase === 'live') {
      let best = null;
      let bd = 1e9;
      for (const q of this.players) {
        if (q.cool.grab > 0) continue;
        const t = q.action?.type;
        if (t === 'stumble' || t === 'dunk' || t === 'hang') continue;
        const dh = Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z);
        const reach = q.y + PLAYER.reach + (q.airborne ? 0.45 : 0);
        if (dh < 0.7 && b.pos.y < reach && dh < bd) {
          best = q;
          bd = dh;
        }
      }
      if (best) {
        const wasShot = !!b.shot;
        const defensive = best.team !== this.offense;
        this.giveBall(best);
        if (wasShot) this.ui.popup(defensive ? 'BOARD' : 'O-BOARD', tmp.set(best.pos.x, HEIGHTS.head, best.pos.z), 'q-small');
        this.audio.catch();
      }
    }
  }

  onScore() {
    const b = this.ball;
    const s = b.shot;
    if (!s || s.scored || this.phase !== 'live') return;
    s.scored = true;
    const team = this.teams[s.team];
    team.score += s.points;
    team.stats.fgm++;
    if (s.points === 2) team.stats.twoM++;
    if (s.dunk) team.stats.dunks++;
    b.state = 'dead';
    b.setTrail(false);
    this.court.hoop.swish(s.dunk ? 1.4 : 1);
    let label;
    if (s.dunk) label = 'SLAM!';
    else if (s.points === 2) label = !s.hitRim ? 'SPLASH!' : 'BUCKET!';
    else label = !s.hitRim ? 'SWISH' : 'GOOD';
    // Below and in front of the rim so they never cover the score bug.
    this.ui.popup(label, tmp.set(HOOP.x, 2.4, HOOP.z + 1.2), 'q-hype');
    this.ui.popup(`+${s.points}`, tmp.set(HOOP.x, 1.2, HOOP.z + 1.9), `q-points t${s.team}`);
    if (!s.dunk) this.audio.swish();
    this.crowdReact(s.team, s.points === 2 || s.dunk ? 1.1 : 0.7);
    this.ui.setScores(this.teams[0].score, this.teams[1].score, this.target);
    s.shooter.brain.celebrate = 1.1;
    this.phase = 'dead';
    this.phaseT = 0;
    this.deadDur = team.score >= this.target ? 2.4 : 1.6;
    if (team.score >= this.target) this.winner = s.team;
    this.nextCheck = 1 - s.team;
    this.layout = this.checkLayout(this.nextCheck);
  }

  turnover(label, sub) {
    const b = this.ball;
    if (b.state === 'held') {
      b.holder.hasBall = false;
      b.state = 'dead';
      b.vel.set(rand(-1, 1), 2, rand(-1, 1));
      b.holder = null;
    } else {
      b.state = 'dead';
    }
    this.audio.buzzer();
    this.ui.banner(label, sub, 1100);
    this.phase = 'dead';
    this.phaseT = 0;
    this.deadDur = 1.3;
    this.nextCheck = 1 - this.offense;
    this.layout = this.checkLayout(this.nextCheck);
  }

  updateRules(dt) {
    const b = this.ball;
    if (this.phase === 'live') {
      // The clock stops once a shot or dunk is on its way up.
      const shooting = b.state === 'held' && (b.holder.action?.type === 'shot' || b.holder.action?.type === 'dunk');
      const running = (b.state === 'held' && !shooting) || b.state === 'pass' || (b.state === 'loose' && !b.shot);
      if (running) this.shotClock -= dt;
      if (this.shotClock <= 0 && running) {
        this.shotClock = 0;
        this.turnover('SHOT CLOCK', 'Turnover');
      }
      if (this.needsClear && b.state === 'held' && b.holder.team === this.offense && isBeyondArc(b.holder.pos.x, b.holder.pos.z)) {
        this.needsClear = false;
        this.ui.setPossession(this.offense, false);
        if (this.offense === this.humanTeam) {
          this.ui.popup('CLEARED', tmp.set(b.holder.pos.x, HEIGHTS.head, b.holder.pos.z), 'q-small');
          this.audio.clear();
        }
      }
    }
    this.court.setArcGlow(this.phase === 'live' && this.needsClear && (this.offense === this.humanTeam || this.demo));
    this.ui.setShotClock(this.shotClock, this.phase === 'live' && this.shotClock < 4.5);

    if (this.phase === 'dead' && this.phaseT > this.deadDur) {
      if (this.winner >= 0) {
        this.phase = 'over';
        this.audio.buzzer();
        if (this.onOver) this.onOver(this.winner, this.teams);
      } else this.setupCheck(this.nextCheck);
    }
  }

  render(dt) {
    for (const p of this.players) p.animate(dt, this.time);
    this.ball.render(dt);
    this.ball.mesh.visible = this.phase !== 'idle';
  }
}
