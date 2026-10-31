import * as THREE from 'three';
import {
  COURT,
  PLAYER,
  HEIGHTS,
  BALL_R,
  SHOT_CLOCK,
  SHOT_CLOCK_FULL,
  HOOPS,
  BOUNDS,
  setCourtSize,
  SLOT,
  DEFENSE,
  LEVELS,
  bellsForLevel,
  MOMENTUM,
  MODS,
  MODES,
  DIFFICULTY,
  PROFILE,
  PALETTE,
  distToHoop,
  isBeyondArc,
  rimR,
  clamp,
  rand,
  pick,
  damp,
  G,
} from './config.js';
import { Player } from './player.js';
import { Ball } from './ball.js';
import { thinkAI } from './ai.js';
import { scoreShot, needFor, momentumNeed, stripCounts, shuffledStrip, aiReels } from './scoring.js';
import { rollOffers, takeOffer, flagOf } from './charms.js';
import { rating } from './animals.js';

const tmp = new THREE.Vector3();
const MOD_DEFAULTS = { ...MODS };

const JERSEY_NUMBERS = [
  [1, 7, 23],
  [3, 11, 30],
];

// Court events: a few possessions of weirdness, announced on the check.
const EVENTS = [
  { title: 'MOON GRAVITY', sub: 'Floaty jumps, floaty shots', mods: { gravity: 0.42 } },
  { title: 'MEGA HOOP', sub: 'Huge rim, friendlier reels', mods: { hoop: 1.65 } },
  { title: 'BOUNCY COURT', sub: 'Boing', mods: { bounce: 0.94, jump: 1.3 } },
  { title: 'ZOOMIES', sub: 'Everybody runs faster', mods: { speed: 1.35 } },
];
const EVENT_LENGTH = 3; // possessions

function buzz(ms) {
  // Browsers refuse (and log an error) before the first tap, as in the demo.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not allowed here */
  }
}

export class Game {
  constructor({ scene, court, ui, audio, rig, fx, slot }) {
    this.scene = scene;
    this.court = court;
    this.ui = ui;
    this.audio = audio;
    this.rig = rig;
    this.fx = fx;
    this.slot = slot;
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
    this.scaleNow = 1;
    this.slowTarget = 1;
    this.slowT = 0;
    this.hitstopT = 0;
    // Under the dribbler while you guard them: green means a steal will work.
    this.stealRing = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.74, 24),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.stealRing.rotation.x = -Math.PI / 2;
    this.stealRing.renderOrder = 3;
    this.stealRing.visible = false;
    scene.add(this.stealRing);
    // Where a loose ball is coming down: step into it to grab the ball. It
    // turns green once the ball is low enough to catch.
    this.reboundRing = new THREE.Mesh(
      new THREE.RingGeometry(PLAYER.grabRadius - 0.2, PLAYER.grabRadius, 32),
      new THREE.MeshBasicMaterial({ color: '#ff8a3d', transparent: true, opacity: 0.8, depthWrite: false }),
    );
    this.reboundRing.rotation.x = -Math.PI / 2;
    this.reboundRing.renderOrder = 3;
    this.reboundRing.visible = false;
    scene.add(this.reboundRing);
    this.blockAlert = null;
    this.cue = { steal: false, block: false, canSteal: false, jump: false };
  }

  start({ mode = '1v1', difficulty = 'pro', target = 11, demo = false, roster = [] }) {
    for (const p of this.players) {
      this.scene.remove(p.group);
      p.dispose();
    }
    Object.assign(MODS, MOD_DEFAULTS);
    this.slot.close();
    this.fx.clear();
    this.scaleNow = 1;
    this.slowTarget = 1;
    this.hitstopT = 0;
    this.mode = mode;
    this.size = MODES[mode].size;
    // 3 on 3 runs the length of the court; 1 on 1 stays on one half.
    this.full = this.size > 1;
    this.clockLen = this.full ? SHOT_CLOCK_FULL : SHOT_CLOCK;
    setCourtSize(this.full);
    this.diffKey = difficulty;
    this.diff = DIFFICULTY[difficulty];
    this.mateDiff = DIFFICULTY.pro;
    this.target = target;
    this.demo = demo;
    this.humanTeam = demo ? -1 : 0;
    this.controlled = null;
    this.winner = -1;
    this.tipShown = false;
    this.checks = 0;
    this.event = null;
    this.nextEventAt = 3 + Math.floor(Math.random() * 2);
    const seedBase = Math.floor(Math.random() * 50);
    this.teams = [0, 1].map((t) => ({
      idx: t,
      score: 0,
      streak: 0,
      fire: 0,
      heat: 0,
      momentum: 0, // stacks from good plays, spent on the next jump shot
      momentumUntil: 0, // game time when they run out
      bells: 0, // progress towards the next level
      level: 1,
      pending: 0, // level-ups waiting to be picked at the next check
      charms: [],
      colors: PALETTE.teams[t],
      players: [],
      stats: { fga: 0, fgm: 0, twoA: 0, twoM: 0, dunks: 0, blocks: 0, steals: 0, jinxes: 0, ankles: 0, best: 0 },
    }));
    this.players = [];
    for (const team of this.teams) {
      for (let s = 0; s < this.size; s++) {
        // Your team plays the animals you picked ({ species, fur } each).
        // The CPU's are random, never twice in a team, and may match yours:
        // the kits tell them apart.
        const mine = team.idx === this.humanTeam ? roster[s] : null;
        const p = new Player({
          team: team.idx,
          slot: s,
          number: JERSEY_NUMBERS[team.idx][s],
          colors: team.colors,
          seed: seedBase + team.idx * 3 + s,
          species: mine?.species,
          fur: mine?.fur,
        });
        team.players.push(p);
        this.players.push(p);
        this.scene.add(p.group);
      }
    }
    for (const p of this.players) p.mark = this.teams[1 - p.team].players[p.slot];
    this.ui.setTeams(this.teams, demo);
    this.ui.setScores(0, 0, target);
    this.ui.setFire(0, false);
    this.ui.setFire(1, false);
    this.ui.setEvent(null);
    this.ui.setHeat(0, 0);
    this.ui.setHeat(1, 0);
    this.stealRing.visible = false;
    this.reboundRing.visible = false;
    this.blockAlert = null;
    this.syncLevel();
    this.setupCheck(demo ? (Math.random() < 0.5 ? 0 : 1) : 0, true);
  }

  // ---- levels and bonuses -------------------------------------------------

  // Level-ups a team can still use: free slots take a new bonus and a level
  // each, held bonuses below the max level take the rest.
  levelsLeft(team) {
    const free = (LEVELS.maxBonuses - team.charms.length) * LEVELS.maxBonusLevel;
    const ups = team.charms.reduce((a, c) => a + LEVELS.maxBonusLevel - c.level, 0);
    return free + ups - team.pending;
  }

  addBells(team, n, at = null) {
    if (n <= 0 || this.levelsLeft(team) <= 0) return;
    team.bells += n;
    const human = team.idx === this.humanTeam;
    if (human && at) this.ui.popup(`+${n}`, at, 'q-bell');
    if (human) this.audio.coin();
    while (this.levelsLeft(team) > 0 && team.bells >= bellsForLevel(team.level)) {
      team.bells -= bellsForLevel(team.level);
      team.level++;
      team.pending++;
      this.onLevel(team);
    }
    if (this.levelsLeft(team) <= 0) team.bells = 0;
    this.syncLevel();
  }

  // The bar just filled: celebrate now, pick at the next dead ball.
  onLevel(team) {
    const p = team.players[0];
    const at = tmp.set(p.pos.x, p.y + HEIGHTS.head + 0.5, p.pos.z);
    if (team.idx === this.humanTeam) {
      this.ui.popup('LEVEL UP!', at, 'q-level');
      this.ui.levelFlash();
      this.audio.levelUp();
      this.audio.call('LEVEL UP!');
      this.fx.sparkle(at, '#ffe27a');
    } else if (!this.demo) {
      this.ui.popup('CPU LEVEL UP', at, 'q-small');
    }
  }

  syncLevel() {
    const t = this.teams[0];
    const max = this.levelsLeft(t) <= 0 && !t.pending;
    this.ui.setLevel(t.level, t.bells, bellsForLevel(t.level), t.pending > 0, max);
  }

  // The CPU (and demo teams) pick on the spot: an upgrade of what's working
  // or something new, at random.
  autoPick(team) {
    const picks = [];
    while (team.pending > 0) {
      team.pending--;
      const offer = rollOffers(team.charms, LEVELS, 1)[0];
      if (!offer) continue;
      takeOffer(team.charms, offer);
      picks.push(offer);
    }
    return picks;
  }

  // At a check: hand out level-ups. Yours pause the game for a pick.
  runLevelUps(after) {
    let cpuPicks = [];
    for (const t of this.teams) if (t.idx !== this.humanTeam && t.pending) cpuPicks = cpuPicks.concat(this.autoPick(t));
    const you = this.teams[this.humanTeam];
    if (!you || !you.pending) return false;
    const offers = rollOffers(you.charms, LEVELS, 3);
    if (!offers.length) {
      you.pending = 0;
      this.syncLevel();
      return false;
    }
    this.paused = true;
    this.onLevelUp?.({
      level: you.level - you.pending + 1,
      offers,
      cpuPicks,
      // What the cards need to rate each offer on a typical shot.
      team: {
        charms: you.charms,
        slip: this.diff.slip + this.teamSum(you, 'slip'),
        behind: you.score < this.teams[1 - you.idx].score,
        makes: you.stats.fgm,
      },
      done: (offer) => {
        you.pending--;
        takeOffer(you.charms, offer);
        this.syncLevel();
        this.paused = false;
        // Two level-ups at once: pick again.
        if (!you.pending || !this.runLevelUps(after)) after?.();
      },
    });
    return true;
  }

  diffFor(p) {
    return this.demo || p.team === 1 ? this.diff : this.mateDiff;
  }

  opponents(p) {
    return this.teams[1 - p.team].players;
  }

  // ---- time: hit-stop and slow motion ----------------------------------

  hitstop(sec) {
    this.hitstopT = Math.max(this.hitstopT, sec);
  }

  slowmo(scale, sec) {
    this.slowTarget = scale;
    this.slowT = sec;
  }

  // How fast the world runs this frame (real dt in, multiplier out).
  timeScale(dt) {
    if (this.paused) return 0;
    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      return 0.03;
    }
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (this.slowT <= 0) this.slowTarget = 1;
    }
    const target = this.slot.isOpen ? SLOT.slowmo : this.slowTarget;
    this.scaleNow += (target - this.scaleNow) * damp(this.slot.isOpen ? 14 : 5, dt);
    if (Math.abs(this.scaleNow - target) < 0.01) this.scaleNow = target;
    return this.scaleNow;
  }

  // The hoop the camera keeps in view: the one being attacked (or shot at).
  cameraHoop() {
    const b = this.ball;
    if (b.shot) return HOOPS[b.shot.hoop ?? 0];
    return this.hoopOf(this.offense ?? 0);
  }

  cameraFocus() {
    const pts = [];
    const b = this.ball;
    // A shot in the air always heads for the hoop, which is framed anyway.
    if (b.state !== 'shot' && b.state !== 'dead' && b.pos.y < 6) pts.push(b.pos);
    if (this.controlled) {
      const c = this.controlled;
      pts.push(c.pos);
      // Look a little ahead of where you're running.
      pts.push({ x: c.pos.x + c.vel.x * 0.35, y: 0, z: c.pos.z + c.vel.z * 0.35 });
    }
    if (b.holder && b.holder !== this.controlled) pts.push(b.holder.pos);
    return pts;
  }

  // ---- possessions ------------------------------------------------------

  // The hoop a team shoots at. In 3 on 3 you attack hoop 0 and the CPU
  // attacks hoop 1; on a half court everyone shoots at hoop 0.
  hoopOf(team) {
    return this.full ? HOOPS[team] : HOOPS[0];
  }

  checkLayout(off, start = false) {
    if (this.full) return this.fullLayout(off, start);
    const HOOP = HOOPS[0];
    const layout = new Map();
    const o = this.teams[off].players;
    const d = this.teams[1 - off].players;
    const spots = [
      { x: rand(-0.6, 0.6), z: 9.6 },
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

  // Full court: the game starts at centre court; after that the offense
  // inbounds under the hoop it defends and brings the ball up, while the
  // defense gets back to protect its own hoop.
  fullLayout(off, start) {
    const layout = new Map();
    const att = this.hoopOf(off);
    const home = this.hoopOf(1 - off);
    const o = this.teams[off].players;
    const d = this.teams[1 - off].players;
    const side = Math.random() < 0.5 ? 1 : -1;
    let spots;
    if (start) {
      const mid = COURT.depth;
      spots = [
        { x: 0, z: mid + att.dir * 0.8 },
        { x: -4.6 * side, z: mid - att.dir * 3.2 },
        { x: 4.6 * side, z: mid - att.dir * 2.2 },
      ];
    } else {
      spots = [
        { x: rand(-1.4, 1.4), z: home.z + home.dir * 3.6 },
        { x: -4.8 * side, z: home.z + home.dir * 8.5 },
        { x: 4.8 * side, z: home.z + home.dir * 10.5 },
      ];
    }
    o.forEach((p, i) => layout.set(p, spots[i]));
    d.forEach((p, i) => {
      if (start) {
        // Between their man and the hoop they defend.
        const s = spots[i];
        layout.set(p, { x: s.x * 0.85, z: s.z - att.dir * 1.6 });
      } else {
        // Back on defense, around the top of their own key.
        layout.set(p, { x: [0, -3.8 * side, 3.8 * side][i], z: att.z + att.dir * [7.6, 6.4, 6.4][i] });
      }
    });
    return layout;
  }

  setupCheck(off, snap = false) {
    this.slot.close();
    this.offense = off;
    this.needsClear = false;
    this.shotClock = this.clockLen;
    this.resetClockOnGrab = false;
    this.layout = this.checkLayout(off, snap);
    const holder = this.teams[off].players[0];
    for (const p of this.players) {
      const s = this.layout.get(p);
      // Full court: only the inbounder hops into place; everyone else is
      // already running to where they want to be.
      const place = snap || !this.full || p === holder;
      if (snap) p.pos.set(s.x, 0, s.z);
      else if (place) p.hopTo(s.x, s.z);
      if (place) p.vel.set(0, 0, 0);
      p.y = 0;
      p.vy = 0;
      p.action = null;
      p.hasBall = false;
      p.brain = {};
      p.pendingJump = -1;
      const target = p.team === off ? this.hoopOf(off) : p.mark.pos;
      if (place) p.facing = Math.atan2(target.x - p.pos.x, target.z - p.pos.z);
    }
    this.giveBall(holder, true);
    this.checkDur = this.full ? 0.7 : 0.9;
    holder.action = { type: 'hold', t: 0, dur: this.checkDur };
    this.phase = 'check';
    this.phaseT = 0;
    this.updateControl(true);
    this.ui.setPossession(off, false);

    const name = this.teams[off].colors.name;
    const title = off === this.humanTeam ? 'YOUR BALL' : this.demo ? `${name} BALL` : 'CPU BALL';
    if (this.demo) for (const t of this.teams) this.autoPick(t);
    // A level-up pick comes first; the check announcement waits for it.
    const announce = () => {
      if (this.updateEvents()) return;
      // The first check of a game doubles as the one-line tutorial.
      const first = !this.demo && !this.tipShown;
      if (first) this.tipShown = true;
      const sub = this.full && off === this.humanTeam ? 'Bring it up' : 'Check';
      this.say(title, first ? 'Shoot spins the reels: get three in a row' : sub, first ? 2000 : 900);
    };
    if (this.demo || !this.runLevelUps(announce)) announce();
  }

  say(title, sub, ms, voice = 440) {
    this.ui.banner(title, sub, ms);
    this.audio.babble(title, voice);
  }

  updateEvents() {
    this.checks++;
    if (this.event) {
      this.event.left--;
      if (this.event.left <= 0) {
        Object.assign(MODS, MOD_DEFAULTS);
        this.ui.setEvent(null);
        this.event = null;
        this.nextEventAt = this.checks + 3 + Math.floor(Math.random() * 3);
      } else this.ui.setEvent(this.event.title, this.event.left);
      return false;
    }
    if (this.checks < this.nextEventAt) return false;
    const ev = pick(EVENTS);
    Object.assign(MODS, MOD_DEFAULTS, ev.mods);
    this.event = { ...ev, left: EVENT_LENGTH };
    this.ui.setEvent(ev.title, EVENT_LENGTH);
    this.checkDur = 1.7;
    for (const p of this.players) if (p.action?.type === 'hold') p.action.dur = 1.7;
    this.say(ev.title, ev.sub, 1800, 520);
    this.audio.sting();
    this.audio.call(ev.title);
    this.court.crowd.cheer(0.8);
    return true;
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
    p.squash = Math.max(p.squash, 0.45);
    if (p.team !== this.offense) {
      this.offense = p.team;
      // Half court: take it back past the arc, unless the other team never
      // cleared it either (you won it back before they got it out), in
      // which case it's still yours to attack. Full court: just go the
      // other way.
      this.needsClear = !this.full && !this.needsClear;
      this.shotClock = this.clockLen;
    } else if (this.resetClockOnGrab) {
      this.shotClock = this.clockLen;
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
        this.controlled.setHighlight(false);
        this.controlled.brain = {};
      }
      want.human = true;
      want.setHighlight(true);
      this.controlled = want;
    }
  }

  update(dt, input) {
    if (this.phase === 'idle' || this.paused) return;
    this.time += dt;
    this.phaseT += dt;
    // Momentum runs out a while after the last good play (game time, so slow
    // motion doesn't drain it).
    for (const t of this.teams) if (t.momentum && this.time >= t.momentumUntil) t.momentum = 0;
    if (this.phase === 'check' && this.phaseT > this.checkDur) {
      this.phase = 'live';
      this.phaseT = 0;
      for (const p of this.players) if (p.action?.type === 'hold') p.action = null;
    }
    const live = this.phase === 'live';
    this.updateControl();

    for (const p of this.players) {
      p.speedMult = (p.human ? 1 : this.diffFor(p).aiSpeed) * MODS.speed * this.teamMult(this.teams[p.team], 'speed');
      if (p.human && live) this.humanIntent(p, input);
      else if (p.human) {
        p.intent.x = p.intent.z = 0;
        thinkAI(this, p, dt);
      } else thinkAI(this, p, dt);
    }
    this.updateShield(dt);
    for (const p of this.players) {
      if (p.pendingJump >= 0) {
        p.pendingJump -= dt;
        if (p.pendingJump < 0) this.jump(p);
      }
      // A dash pressed in the air goes as soon as you land.
      if (p.dashQueued && !p.airborne && !p.action) {
        if (this.time - p.dashQueued < 1.2) this.dash(p, p.intent);
        p.dashQueued = 0;
      }
      const a = p.action;
      if (a?.type === 'shot' && a.blockBy && !a.released && a.t >= a.blockAt) this.blockJumper(p, a.blockBy);
      if (a?.type === 'shot' && a.aiResult && !a.released && a.t >= a.aiRelease) {
        // You can block a CPU jump shot you didn't get to jinx.
        const q = this.findBlocker(p, this.ball.pos, { jumpShot: true });
        if (q) this.blockJumper(p, q);
        else this.resolveShot(p, a.aiResult, { mini: true, syms: a.aiSyms });
      }
      if (a?.type === 'dunk' && !a.slammed && a.t >= a.dur) this.slam(p);
    }
    if (this.blockAlert && (this.time > this.blockAlert.until || this.phase !== 'live')) this.blockAlert = null;
    for (const p of this.players) p.step(dt);
    this.separate();
    this.updateBall(dt);
    this.updateRules(dt);
  }

  humanIntent(p, input) {
    // Screen-relative: up on the stick is "into the screen".
    const f = this.rig.forward;
    const r = this.rig.right;
    const mx = input.move.x;
    const mz = input.move.z;
    p.intent.x = r.x * mx - f.x * mz;
    p.intent.z = r.z * mx - f.z * mz;
    const b = this.ball;
    p.faceTarget = null;
    const handler = b.state === 'held' ? b.holder : null;
    if (handler && handler.team !== p.team) p.faceTarget = Math.atan2(handler.pos.x - p.pos.x, handler.pos.z - p.pos.z);
    else if (p.hasBall) {
      const h = this.hoopOf(p.team);
      p.faceTarget = Math.atan2(h.x - p.pos.x, h.z - p.pos.z);
    }
    p.stance = !!handler && handler.team !== p.team && Math.hypot(handler.pos.x - p.pos.x, handler.pos.z - p.pos.z) < 3;

    if (this.slot.isOpen) {
      if (input.a.pressed) this.slot.press();
      return;
    }
    if (input.a.pressed) {
      if (p.hasBall) this.startShot(p);
      else this.jump(p);
    }
    if (input.b.pressed) {
      if (p.hasBall) this.juke(p, p.intent);
      else if (this.canSteal(p)) this.steal(p);
      else this.dash(p, p.intent);
    }
    if (input.c.pressed && p.hasBall) this.pass(p, p.intent);
  }

  // ---- shooting: the slot machine ---------------------------------------

  teamMult(team, flag) {
    return team.charms.reduce((a, c) => a * (flagOf(c, flag) ?? 1), 1);
  }

  teamSum(team, flag) {
    return team.charms.reduce((a, c) => a + (flagOf(c, flag) ?? 0), 0);
  }

  // Everything the scoring engine needs to know about a shot from here.
  shotContext(p) {
    const team = this.teams[p.team];
    const other = this.teams[1 - p.team];
    const h = this.hoopOf(p.team);
    const d = distToHoop(p.pos.x, p.pos.z, h);
    const two = isBeyondArc(p.pos.x, p.pos.z, h);
    const contest = this.contest(p);
    const ctx = {
      d,
      two,
      contest,
      // A sniper's NEED is a little lower, still in steps of 5.
      need: Math.max(5, Math.round((needFor({ d, two, contest, hoop: MODS.hoop }) * rating(p, 'sniper', PROFILE.sniper.need)) / 5) * 5),
      charms: team.charms,
      behind: team.score < other.score,
      makes: team.stats.fgm,
    };
    // Momentum lowers the NEED on top; the slot shows the old one struck out.
    ctx.needFrom = ctx.need;
    ctx.momentum = team.momentum;
    ctx.need = momentumNeed(ctx.need, ctx.momentum);
    return ctx;
  }

  aiSkill(p) {
    const fire = this.teams[p.team].fire > 0 ? 0.08 : 0;
    return clamp(this.diffFor(p).aiReel * rating(p, 'sniper', PROFILE.sniper.aiReel) + fire, 0.2, 0.95);
  }

  // How often the CPU's reels would beat the NEED from here (for shot choice).
  aiMakeChance(p) {
    const ctx = this.shotContext(p);
    const counts = stripCounts(ctx.charms, { fire: this.teams[p.team].fire > 0 });
    const skill = this.aiSkill(p);
    let made = 0;
    let bonus = 0;
    for (let i = 0; i < 16; i++) {
      const r = scoreShot(aiReels(skill, counts), ctx);
      if (r.made) {
        made++;
        bonus += r.bonus;
      }
    }
    return { p: made / 16, bonus: bonus / 16 };
  }

  jinxer(shooter) {
    const c = this.controlled;
    if (!c || this.humanTeam < 0 || c.team === shooter.team) return null;
    const range = SLOT.jinxRange * rating(c, 'defend', PROFILE.defend.jinxRange) + this.teamSum(this.teams[c.team], 'jinxRange');
    return Math.hypot(c.pos.x - shooter.pos.x, c.pos.z - shooter.pos.z) <= range ? c : null;
  }

  startShot(p) {
    if (!p.hasBall || p.airborne || this.slot.isOpen) return;
    if (p.action && p.action.type !== 'hold' && p.action.type !== 'juke') return;
    if (this.needsClear && p.team === this.offense) {
      if (p.human) {
        this.ui.banner('TAKE IT BACK', 'Clear the ball past the arc first', 1100);
        this.audio.deny();
      }
      return;
    }
    const HOOP = this.hoopOf(p.team);
    if (distToHoop(p.pos.x, p.pos.z, HOOP) < PLAYER.dunkRange) {
      this.startDunk(p);
      return;
    }
    const ctx = this.shotContext(p);
    p.action = { type: 'shot', t: 0, released: false };
    p.vy = PLAYER.shotJumpV * MODS.jump;
    p.y = 0.01;
    p.launch = 1;
    p.vel.multiplyScalar(0.25);
    p.facing = Math.atan2(HOOP.x - p.pos.x, HOOP.z - p.pos.z);
    this.audio.hop();
    this.scheduleContests(p, 2.6);
    const team = this.teams[p.team];
    const counts = stripCounts(team.charms, { fire: team.fire > 0 });
    // The whole momentum stack goes on this shot (ctx has it), made or missed.
    team.momentum = 0;
    const score = (syms) => scoreShot(syms, ctx);
    this.slotShooter = p;
    this.ui.hideBanner();

    if (p.human) {
      const strips = [0, 1, 2].map(() => shuffledStrip(counts));
      const base = (6.5 + ctx.d * 0.45 + ctx.contest * 3.5) * this.diff.reelSpeed * this.teamMult(team, 'reelSpeed') * rating(p, 'sniper', PROFILE.sniper.reelSpeed);
      this.slot.open({
        mode: 'shoot',
        title: ctx.two ? '2 POINTER' : '1 POINTER',
        need: ctx.need,
        needFrom: ctx.needFrom,
        hint: 'Stop the reels one by one',
        strips,
        speeds: [base, base * 1.08, base * 1.16],
        slip: this.diff.slip + this.teamSum(team, 'slip'),
        score,
        charms: ctx.charms,
        onDone: (syms, res) => this.resolveShot(p, res, { syms }),
      });
      return;
    }
    const syms = aiReels(this.aiSkill(p), counts);
    const j = this.jinxer(p);
    if (j) {
      // Only open the jinx when the last reel can still change the result.
      const kinds = Object.keys(counts).filter((k) => counts[k] > 0);
      const results = new Set(kinds.map((k) => scoreShot([syms[0], syms[1], k], ctx).made));
      if (results.size > 1) {
        // The CPU loads its last reel with a couple of extra copies of what
        // it needs.
        const needSym = [syms[0], syms[1]].find((x) => x !== 'flame' && x !== 'leaf' && x !== 'bomb') || 'ball';
        const loaded = { ...counts, [needSym]: (counts[needSym] || 0) + this.diffFor(p).jinxLoad };
        const dist = Math.hypot(j.pos.x - p.pos.x, j.pos.z - p.pos.z);
        const slow = this.teamMult(this.teams[j.team], 'jinxSlow');
        this.slot.open({
          mode: 'jinx',
          title: 'JINX IT!',
          need: ctx.need,
          needFrom: ctx.needFrom,
          hint: 'Stop their last reel on a dud',
          strips: [shuffledStrip(counts), shuffledStrip(counts), shuffledStrip(loaded)],
          speeds: [14, 14, (7.5 + dist * 2.4) * this.diff.reelSpeed * slow],
          preset: [syms[0], syms[1], null],
          aiSlip: this.diffFor(p).aiSlip,
          score,
          charms: ctx.charms,
          onDone: (s2, res) => {
            if (!res.made && this.jinxBlock(p, j)) return;
            this.resolveShot(p, res, { jinxer: j, syms: s2 });
          },
        });
        j.setExpression('shock', 1.5);
        this.audio.babble('jinx it', 520);
        return;
      }
    }
    p.action.aiResult = scoreShot(syms, ctx);
    p.action.aiSyms = syms;
    p.action.aiRelease = 0.42;
    this.alertBlock(p, 0.42);
  }

  // A CPU shot or dunk right next to you: flash BLOCK and slow time a touch.
  alertBlock(shooter, window) {
    const c = this.controlled;
    if (!c || this.humanTeam < 0 || c.team === shooter.team || c.airborne) return;
    if (Math.hypot(c.pos.x - shooter.pos.x, c.pos.z - shooter.pos.z) > DEFENSE.blockAlert) return;
    this.blockAlert = { shooter, until: this.time + window + 0.1 };
    this.ui.popup('!', tmp.set(c.pos.x, c.y + HEIGHTS.head + 0.4, c.pos.z), 'q-alert');
    this.slowmo(0.4, 0.35);
  }

  contest(p) {
    let c = 0;
    const HOOP = this.hoopOf(p.team);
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
      if (Math.random() < diff.contest * rating(q, 'defend', PROFILE.defend.contest)) q.pendingJump = rand(0.06, 0.2) + (1 - diff.contest) * 0.12;
    }
  }

  resolveShot(p, res, { mini = false, jinxer = null, syms = null } = {}) {
    const a = p.action;
    if (!a || a.type !== 'shot' || a.released || !p.hasBall) return;
    a.released = true;
    const team = this.teams[p.team];
    const HOOP = this.hoopOf(p.team);
    const d = distToHoop(p.pos.x, p.pos.z, HOOP);
    const two = isBeyondArc(p.pos.x, p.pos.z, HOOP);
    const points = (two ? 2 : 1) + res.bonus;
    const f = p.forward();
    const from = new THREE.Vector3(p.pos.x + f.x * 0.08, p.y + HEIGHTS.release, p.pos.z + f.z * 0.08);
    const to = new THREE.Vector3(HOOP.x, HOOP.y, HOOP.z);
    let T = (0.52 + 0.1 * d) / Math.sqrt(MODS.gravity);
    if (res.made) {
      to.x += rand(-0.04, 0.04);
      to.z += rand(-0.04, 0.04);
      if (res.special === 'moonshot') {
        T = 2.6 / Math.sqrt(MODS.gravity);
        this.audio.whistleUp();
      }
    } else if (res.special !== 'kaboom') {
      let ux = HOOP.x - from.x;
      let uz = HOOP.z - from.z;
      const ul = Math.hypot(ux, uz) || 1;
      ux /= ul;
      uz /= ul;
      const side = pick(['front', 'front', 'back', 'back', 'left', 'right']);
      let rx = ux;
      let rz = uz;
      if (side === 'front') (rx = -ux), (rz = -uz);
      if (side === 'left') (rx = uz), (rz = -ux);
      if (side === 'right') (rx = -uz), (rz = ux);
      const rr = rimR() + BALL_R * 0.2;
      to.x += rx * rr;
      to.z += rz * rr;
      to.y += 0.06;
    }
    const b = this.ball;
    p.hasBall = false;
    p.cool.grab = 0.35;
    b.state = 'shot';
    b.launch(from, to, T);
    b.rimOn = !res.made;
    const outcome = res.special || (res.made ? 'bucket' : 'brick');
    const boom = res.special === 'kaboom' || res.special === 'fireworks';
    b.shot = { team: p.team, hoop: HOOP.idx, shooter: p, points, two, outcome, make: res.made, power: res.power, need: res.need, hitRim: false, dunk: false, scored: false, boomAt: boom ? T * 0.42 : -1, whistled: false };
    const trail = outcome === 'moonshot' ? '#fff3a0' : outcome === 'jackpot' ? '#ffd23f' : team.fire > 0 ? '#ff8a3d' : res.made && res.power >= res.need * 3 ? '#ff9ec7' : '#ffffff';
    b.setTrail(true, trail);
    team.stats.fga++;
    if (two) team.stats.twoA++;
    team.stats.best = Math.max(team.stats.best || 0, res.power);
    const head = tmp.set(p.pos.x, p.y + HEIGHTS.head, p.pos.z);
    this.addBells(team, res.bells, head);
    if (team.fire > 0 && --team.fire === 0) this.fireOff(team);
    if (!res.made) {
      p.setExpression('sad', 1.4);
      team.streak = 0;
      team.heat = Math.max(0, team.heat - 15);
      this.ui.setHeat(team.idx, team.heat);
    }

    if (mini) this.ui.reelPopup(syms || [], head, `${res.power} / ${res.need}`, res.made ? 'good' : 'bad');
    if (jinxer) {
      if (res.made) {
        jinxer.setExpression('sad', 1.3);
      } else {
        const jt = this.teams[jinxer.team];
        jt.stats.jinxes++;
        this.gainMomentum(jt, MOMENTUM.jinx, jinxer);
        jinxer.setExpression('happy', 1.6);
        this.addBells(jt, 1, tmp.set(jinxer.pos.x, HEIGHTS.head, jinxer.pos.z));
        this.crowdReact(jinxer.team, 0.8);
        this.audio.giggle();
        this.fx.sparkle(tmp.set(jinxer.pos.x, HEIGHTS.head, jinxer.pos.z), '#c9a7ff');
      }
    }
    this.audio.release();
    if (!p.airborne) p.action = null;
  }

  explode() {
    const b = this.ball;
    const s = b.shot;
    this.fx.explosion(b.pos);
    if (s.outcome === 'fireworks') {
      // Fireworks: it blows up and still drops in.
      s.boomAt = -1;
      this.fx.confetti(b.pos, undefined, 0.8);
      this.audio.boom();
      this.rig.shake(0.4);
      this.ui.flash('#ffe28a', 0.5);
      this.ui.popup('FIREWORKS!', tmp.copy(b.pos).setY(b.pos.y + 0.6), 'q-hype');
      return;
    }
    this.audio.boom();
    this.rig.shake(0.6);
    this.rig.punch(0.6);
    this.ui.flash('#fff1c0', 0.7);
    this.hitstop(0.09);
    buzz(60);
    this.ui.popup('KABOOM!', tmp.copy(b.pos).setY(b.pos.y + 0.6), 'q-boom');
    this.audio.call('KABOOM!');
    this.audio.oof();
    for (const p of this.players) p.setExpression(p === s.shooter ? 'dizzy' : 'shock', 1.2);
    b.state = 'loose';
    b.shot = null;
    b.setTrail(false);
    b.vel.set(rand(-2, 2), rand(1, 3), rand(-1, 2.5));
    this.court.crowd.cheer(0.6);
  }

  // ---- dunks --------------------------------------------------------------

  startDunk(p) {
    const HOOP = this.hoopOf(p.team);
    let ux = p.pos.x - HOOP.x;
    let uz = p.pos.z - HOOP.z;
    let l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    // Always come in from the court side of the rim.
    if (uz * HOOP.dir < 0.3) {
      uz = 0.3 * HOOP.dir;
      l = Math.hypot(ux, uz);
      ux /= l;
      uz /= l;
    }
    const tx = HOOP.x + ux * 0.62;
    const tz = HOOP.z + uz * 0.62;
    const dist = Math.hypot(tx - p.pos.x, tz - p.pos.z);
    // Peak so the ball in hand ends up just above the rim.
    const peak = HOOP.y + 0.45 - HEIGHTS.slam;
    p.action = { type: 'dunk', t: 0, dur: 0.34 + dist * 0.1, fx: p.pos.x, fz: p.pos.z, tx, tz, ux, uz, peak, hoop: HOOP, slammed: false, spinDunk: Math.random() < 0.35 };
    p.launch = 1;
    p.facing = Math.atan2(-ux, -uz);
    p.faceTarget = p.facing;
    p.setExpression('shock', 0.8);
    this.audio.hop();
    this.fx.dust(p.pos, 1.2);
    this.scheduleContests(p, 3.2);
    this.alertBlock(p, p.action.dur);
  }

  slam(p) {
    const a = p.action;
    a.slammed = true;
    const b = this.ball;
    const st = this.teams[p.team].stats;
    st.fga++;
    const f = p.forward();
    b.pos.set(p.pos.x + f.x * 0.08, p.y + HEIGHTS.slam, p.pos.z + f.z * 0.08);
    // A defender in the air next to the ball swats it.
    const q = this.findBlocker(p, b.pos);
    if (q) {
      p.hasBall = false;
      p.action = null;
      p.cool.grab = 0.5;
      p.setExpression('shock', 1.2);
      b.state = 'loose';
      b.holder = null;
      b.vel.set(a.ux * rand(3, 5) + rand(-1.5, 1.5), rand(0.5, 2.5), a.uz * rand(3, 5));
      this.onBlock(q, 'REJECTED!');
      return;
    }
    const make = Math.random() < 0.94 - 0.45 * this.contest(p);
    const HOOP = a.hoop;
    p.hasBall = false;
    p.cool.grab = 0.5;
    b.holder = null;
    if (make) {
      b.state = 'shot';
      b.launch(b.pos.clone(), new THREE.Vector3(HOOP.x, HOOP.y - 0.1, HOOP.z), 0.13);
      b.rimOn = false;
      b.shot = { team: p.team, hoop: HOOP.idx, shooter: p, points: 1, outcome: 'dunk', make: true, power: 1, need: 1, hitRim: false, dunk: true, scored: false, boomAt: -1 };
      p.action = { type: 'hang', t: 0, dur: 0.45, dir: HOOP.dir };
      this.court.hoops[HOOP.idx].bend(1);
      this.rig.shake(0.45);
      this.rig.punch(1);
      this.ui.flash('#ffffff', 0.55);
      this.hitstop(0.12);
      buzz(40);
      this.audio.dunk();
    } else {
      b.state = 'loose';
      b.rimOn = true;
      b.pos.set(HOOP.x + a.ux * 0.2, HOOP.y + 0.25, HOOP.z + a.uz * 0.2);
      b.vel.set(a.ux * rand(2, 3.5) + rand(-1, 1), rand(3, 4.5), a.uz * rand(2, 3.5));
      this.court.hoops[HOOP.idx].rattle();
      this.audio.rim(4);
      this.resetClockOnGrab = true;
      p.setExpression('sad', 1.2);
      this.ui.popup('RIMMED OUT', tmp.set(HOOP.x, HOOP.y + 0.9, HOOP.z), 'q-bad');
      p.action = null;
    }
  }

  // ---- defence and moves --------------------------------------------------

  jump(p) {
    if (p.airborne || (p.action && p.action.type !== 'reach')) return;
    p.vy = PLAYER.blockJumpV * MODS.jump;
    p.y = 0.01;
    p.launch = 1;
    p.jumpT = this.time;
    p.action = { type: 'block', t: 0 };
    p.vel.multiplyScalar(0.6);
    if (MODS.jump > 1) this.audio.boing();
  }

  // The dribbler keeps the ball on the side away from the nearest defender,
  // after a moment to react. Get round to the ball side, or catch them
  // switching hands, and the ball is yours.
  updateShield(dt) {
    const b = this.ball;
    for (const p of this.players) p.guarded = false;
    if (b.state !== 'held') return;
    const h = b.holder;
    let q = null;
    let qd = 2.2;
    for (const o of this.opponents(h)) {
      const d = Math.hypot(o.pos.x - h.pos.x, o.pos.z - h.pos.z);
      if (d < qd) {
        qd = d;
        q = o;
      }
    }
    if (!q || h.action?.type === 'juke') {
      h.shieldT = 0;
      return;
    }
    h.guarded = true;
    const f = h.forward();
    // > 0: the defender is on the dribbler's right.
    const side = ((q.pos.x - h.pos.x) * f.z - (q.pos.z - h.pos.z) * f.x) / (qd || 1);
    const want = side > 0 ? -1 : 1;
    if (want === h.dribbleSide || Math.abs(side) < 0.2) {
      h.shieldT = 0;
      return;
    }
    h.shieldT = (h.shieldT || 0) + dt;
    if (h.shieldT >= (h.human ? 0.16 : this.diffFor(h).shieldLag) * rating(h, 'dribble', PROFILE.dribble.shieldLag)) {
      h.dribbleSide = want;
      h.shieldT = 0;
    }
  }

  // Can p swipe the ball from dribbler h right now? In range when close to
  // the dribbler; exposed when the ball is nearer to you than their body is.
  stealable(p, h) {
    const b = this.ball;
    const no = { inRange: false, exposed: false, dh: 99 };
    if (b.state !== 'held' || b.holder !== h || h.team === p.team) return no;
    const t = h.action?.type;
    if (t === 'shot' || t === 'dunk' || t === 'hang' || t === 'hold') return { ...no, locked: true };
    const extra = this.teamSum(this.teams[p.team], 'stealReach');
    const k = rating(p, 'defend', PROFILE.defend.stealReach);
    const dh = Math.hypot(h.pos.x - p.pos.x, h.pos.z - p.pos.z);
    const db = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    const inRange = dh <= DEFENSE.stealRange * k + extra;
    const exposed = inRange && t !== 'juke' && db <= DEFENSE.stealReach * k + extra && db < dh - DEFENSE.stealMargin;
    return { inRange, exposed, dh };
  }

  steal(p) {
    if (p.cool.steal > 0 || p.action || p.airborne) return;
    p.cool.steal = DEFENSE.stealCool;
    const b = this.ball;
    const h = b.state === 'held' ? b.holder : null;
    const team = this.teams[p.team];
    const head = (q) => tmp.set(q.pos.x, q.y + HEIGHTS.head + 0.35, q.pos.z);
    const st = h ? this.stealable(p, h) : { inRange: false };
    if (!st.inRange) {
      p.action = { type: 'steal', t: 0, dur: 0.28 };
      if (p.human && h && h.team !== p.team && !st.locked) this.ui.popup('TOO FAR', head(p), 'q-miss');
      this.audio.whiff();
      return;
    }
    const dx = h.pos.x - p.pos.x;
    const dz = h.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    p.facing = Math.atan2(dx, dz);
    const lunge = { dx: dx / d, dz: dz / d };
    this.fx.swipe(p.pos, p.facing);
    const chance = st.exposed ? DEFENSE.stealGood * rating(p, 'defend', PROFILE.defend.stealGood) : DEFENSE.stealBad * rating(h, 'dribble', PROFILE.dribble.shielded) + this.teamSum(team, 'stealBonus');
    const yours = p.team === this.humanTeam || this.demo;
    if (Math.random() < chance) {
      h.hasBall = false;
      h.cool.grab = 0.6;
      h.setExpression('shock', 1.2);
      if (h.action?.type === 'juke') h.action = null;
      this.giveBall(p);
      p.action = { type: 'steal', t: 0, dur: 0.24, ...lunge };
      team.stats.steals++;
      this.gainMomentum(team, MOMENTUM.steal, p);
      p.setExpression('happy', 1.2);
      this.ui.popup('STOLEN!', head(p), yours ? 'q-hype' : 'q-bad');
      this.addBells(team, 1, tmp.set(p.pos.x, HEIGHTS.head + 0.9, p.pos.z));
      this.fx.sparkle(b.pos, '#ffffff');
      this.fx.dust(p.pos, 0.8);
      this.hitstop(0.09);
      this.rig.punch(0.35);
      buzz(30);
      this.audio.steal();
      this.audio.call('STOLEN!');
      this.crowdReact(p.team, 0.7);
    } else {
      // A miss leaves you off balance for a moment: that's the risk.
      p.action = { type: 'whiff', t: 0, dur: DEFENSE.whiffSlow, ...lunge };
      if (p.human || h.human) this.ui.popup(st.exposed ? 'SO CLOSE' : 'WHIFF!', head(p), 'q-miss');
      if (h.human) h.setExpression('happy', 0.8);
      this.audio.whiff();
    }
  }

  // Who blocks this shot or dunk: a defender in the air with their hands up
  // beside the ball. The CPU can't block your jump shots (you beat the
  // reels for those), only your dunks. Tells you why your own block missed.
  findBlocker(shooter, ball, { jumpShot = false } = {}) {
    for (const q of this.opponents(shooter)) {
      if (jumpShot && !q.human) continue;
      const dh = Math.hypot(q.pos.x - ball.x, q.pos.z - ball.z);
      // The CPU needs better timing and position than you do.
      const range = (q.human ? DEFENSE.blockRange : 0.8) * rating(q, 'defend', PROFILE.defend.blockRange);
      const reach = q.human ? DEFENSE.blockHeight : 0.4;
      if (q.airborne && q.y + HEIGHTS.handsUp >= ball.y - reach && dh <= range) return q;
    }
    const c = this.controlled;
    if (!c || c.team === shooter.team || this.humanTeam < 0) return null;
    const dh = Math.hypot(c.pos.x - ball.x, c.pos.z - ball.z);
    if (dh > DEFENSE.blockAlert + 1) return null;
    const at = tmp.set(c.pos.x, c.y + HEIGHTS.head + 0.35, c.pos.z);
    if (c.airborne && dh > DEFENSE.blockRange * rating(c, 'defend', PROFILE.defend.blockRange)) this.ui.popup('TOO FAR', at, 'q-miss');
    else if (c.airborne) this.ui.popup(c.vy > 0 ? 'TOO LATE' : 'TOO EARLY', at, 'q-miss');
    else if (this.time - (c.jumpT ?? -9) < 1) this.ui.popup('TOO EARLY', at, 'q-miss');
    return null;
  }

  blockJumper(p, q) {
    const a = p.action;
    const b = this.ball;
    a.released = true;
    p.hasBall = false;
    p.cool.grab = 0.5;
    p.setExpression('shock', 1.2);
    this.teams[p.team].stats.fga++;
    b.state = 'loose';
    b.holder = null;
    let ux = p.pos.x - q.pos.x;
    let uz = p.pos.z - q.pos.z;
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    b.vel.set(ux * rand(3, 4.5) + rand(-1, 1), rand(1.5, 3), uz * rand(3, 4.5));
    this.resetClockOnGrab = true;
    this.onBlock(q, 'BLOCKED!');
  }

  // Is there a dribbler close enough to swipe at? Otherwise the same button dashes.
  canSteal(p) {
    const b = this.ball;
    return b.state === 'held' && b.holder.team !== p.team && this.stealable(p, b.holder).inRange;
  }

  // A burst of speed to get back into the play: towards where you're
  // steering, or the ball if you're not. Pressed in the air, it goes as you land.
  dash(p, dir) {
    if (p.cool.dash > 0 || p.hasBall) return;
    if (p.airborne || (p.action && p.action.type !== 'reach')) {
      if (p.airborne) p.dashQueued = this.time;
      return;
    }
    let dx = dir.x;
    let dz = dir.z;
    if (Math.hypot(dx, dz) < 0.2) {
      dx = this.ball.pos.x - p.pos.x;
      dz = this.ball.pos.z - p.pos.z;
    }
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return;
    p.cool.dash = PLAYER.dashCool;
    p.action = { type: 'dash', t: 0, dur: PLAYER.dashTime, dx: dx / l, dz: dz / l };
    p.facing = Math.atan2(dx, dz);
    this.fx.dust(p.pos, 1);
    this.audio.squeak(1);
    this.audio.whiff();
  }

  // You won the jinx: up close, it can be a block instead of a plain miss.
  // You leap, and a moment later the ball is swatted away.
  jinxBlock(shooter, q) {
    const d = Math.hypot(q.pos.x - shooter.pos.x, q.pos.z - shooter.pos.z);
    if (d > DEFENSE.jinxBlockRange) return false;
    const k = d / DEFENSE.jinxBlockRange;
    const chance = (DEFENSE.jinxBlockNear + (DEFENSE.jinxBlockFar - DEFENSE.jinxBlockNear) * k + (q.airborne ? DEFENSE.jinxBlockAir : 0)) * rating(q, 'defend', PROFILE.defend.jinxBlock);
    if (Math.random() >= chance) return false;
    if (!q.airborne) {
      if (q.action?.type !== 'reach') q.action = null;
      this.jump(q);
    }
    q.facing = Math.atan2(shooter.pos.x - q.pos.x, shooter.pos.z - q.pos.z);
    shooter.action.blockBy = q;
    shooter.action.blockAt = shooter.action.t + (q.airborne && q.vy < 1 ? 0.04 : 0.16);
    this.teams[q.team].stats.jinxes++;
    return true;
  }

  juke(p, dir) {
    if (!p.hasBall || p.cool.juke > 0 || p.airborne) return;
    if (p.action && p.action.type !== 'hold') return;
    p.cool.juke = 1.0 * rating(p, 'dribble', PROFILE.dribble.jukeCool);
    const HOOP = this.hoopOf(p.team);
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
    this.fx.dust(p.pos, 1.1);
    for (const q of this.opponents(p)) {
      if (q.airborne || q.action?.type === 'stumble') continue;
      const qx = q.pos.x - p.pos.x;
      const qz = q.pos.z - p.pos.z;
      const d = Math.hypot(qx, qz);
      if (d > 2.1 || (qx * ux + qz * uz) / (d || 1) < 0.2) continue;
      // A good dribbler drops defenders more often.
      const resist = 1 - (1 - (q.human ? 0.75 : this.diffFor(q).ankleResist)) * rating(p, 'dribble', PROFILE.dribble.ankles);
      if (Math.random() > resist) {
        q.action = { type: 'stumble', t: 0, dur: q.human ? 0.5 : 0.85 };
        q.pendingJump = -1;
        q.setExpression('dizzy', 1.1);
        p.setExpression('happy', 1);
        this.ui.popup('ANKLES!', tmp.set(q.pos.x, HEIGHTS.head, q.pos.z), 'q-hype');
        this.fx.dust(q.pos, 1.4);
        this.hitstop(0.07);
        this.audio.ooh();
        this.audio.oof();
        this.audio.call('ANKLES!');
        this.crowdReact(p.team, 0.5);
        // Every defender dropped counts, but momentum comes once per juke.
        this.teams[p.team].stats.ankles++;
        if (!p.action.ankles) this.gainMomentum(this.teams[p.team], MOMENTUM.ankles, p);
        p.action.ankles = true;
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
    const tz = clamp(r.pos.z + r.vel.z * T * 0.7, 0.4, BOUNDS.z1 - 0.8);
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

  // No opponent close to the line a pass from a to b would travel.
  laneClear(a, b, margin = 1.2) {
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const l2 = dx * dx + dz * dz || 1;
    return this.opponents(a).every((q) => {
      const t = clamp(((q.pos.x - a.pos.x) * dx + (q.pos.z - a.pos.z) * dz) / l2, 0.1, 1);
      return Math.hypot(a.pos.x + dx * t - q.pos.x, a.pos.z + dz * t - q.pos.z) > margin;
    });
  }

  openestMate(p, beyondOnly) {
    let best = null;
    let bo = -1;
    for (const m of this.teams[p.team].players) {
      if (m === p) continue;
      if (beyondOnly && !isBeyondArc(m.pos.x, m.pos.z, this.hoopOf(p.team))) continue;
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
    this.gainMomentum(this.teams[q.team], MOMENTUM.block, q);
    this.blockAlert = null;
    q.setExpression('happy', 1.2);
    this.ui.popup(label, tmp.set(b.pos.x, b.pos.y + 0.6, b.pos.z), q.team === this.humanTeam || this.demo ? 'q-hype' : 'q-bad');
    this.addBells(this.teams[q.team], 1, tmp.set(q.pos.x, q.y + HEIGHTS.head + 0.5, q.pos.z));
    this.fx.sparkle(b.pos, '#ffffff');
    this.audio.block();
    this.audio.call(label);
    this.rig.shake(0.3);
    this.rig.punch(0.6);
    this.hitstop(0.1);
    buzz(30);
    this.crowdReact(q.team, 0.8);
  }

  crowdReact(team, level) {
    this.court.crowd.cheer(team === 1 && !this.demo ? level * 0.4 : level);
    if (team === 0 || this.demo) this.audio.cheer(level);
    else this.audio.groan(level);
  }

  setFire(team) {
    team.fire = 3;
    team.heat = 0;
    this.ui.setFire(team.idx, true);
    this.say(team.idx === this.humanTeam ? "YOU'RE ON FIRE" : `${team.colors.name} ON FIRE`, 'Flames are wild on the reels', 1500, 560);
    this.audio.fireOn();
    this.audio.call(team.idx === this.humanTeam ? "YOU'RE ON FIRE" : 'CPU ON FIRE');
  }

  fireOff(team) {
    team.fire = 0;
    this.ui.setFire(team.idx, false);
  }

  // A good play on defence or with the ball: stacks that make the team's next
  // jump shot easier. Every new one restarts the clock.
  gainMomentum(team, n, by) {
    team.momentum = Math.min(MOMENTUM.max, team.momentum + n);
    team.momentumUntil = this.time + MOMENTUM.last;
    if (team.idx !== this.humanTeam) return;
    this.ui.popup('+MOMENTUM', tmp.set(by.pos.x, by.y + HEIGHTS.chest + 0.5, by.pos.z), 'q-momentum');
    this.audio.scoreTick(team.momentum * 4, 'x');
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
        this.court.hoops[e.hoop].rattle();
        if (b.shot) b.shot.hitRim = true;
        this.resetClockOnGrab = true;
      } else if (e.type === 'board') {
        this.audio.board(e.power);
        if (b.shot) b.shot.hitRim = true;
      } else if (e.type === 'floor') {
        this.audio.bounce(e.power);
      } else if (e.type === 'score') {
        this.onScore(e.hoop);
      }
    }

    if (b.state === 'shot') {
      const s = b.shot;
      if (s && s.boomAt > 0 && b.flightT >= s.boomAt) {
        this.explode();
        return;
      }
      if (s && s.outcome === 'moonshot' && !s.whistled && b.vel.y < 0) {
        s.whistled = true;
        this.audio.whistleDown();
      }
      const HOOP = HOOPS[s?.hoop ?? 0];
      // Drama: a game-winning make slows down as it reaches the rim.
      if (s && s.make && !s.dunk && !s.drama && b.vel.y < 0 && this.teams[s.team].score + s.points >= this.target) {
        if (b.pos.distanceTo(tmp.set(HOOP.x, HOOP.y, HOOP.z)) < 2.2) {
          s.drama = true;
          this.slowmo(0.25, 0.7);
          this.rig.punch(0.8);
        }
      }
      if (b.state === 'shot' && s && (s.hitRim || (b.vel.y < 0 && b.pos.y < HOOP.y - 0.25))) {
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
            this.gainMomentum(this.teams[q.team], MOMENTUM.pickoff, q);
            q.setExpression('happy', 1);
            this.ui.popup('PICKED OFF!', tmp.set(q.pos.x, HEIGHTS.head, q.pos.z), 'q-hype');
            this.hitstop(0.06);
            this.audio.steal();
            this.audio.call('PICKED OFF!');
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
        // Touch it and it's yours: within the ring, below your reach (more
        // in a jump). A low, rolling ball gets scooped from a bit further.
        const dh = Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z);
        const reach = q.y + PLAYER.reach + (q.airborne ? 0.45 : 0);
        const radius = b.pos.y < 0.9 ? PLAYER.grabRadius + 0.3 : PLAYER.grabRadius;
        if (dh < radius && b.pos.y < reach && dh < bd) {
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

  onScore(hoop) {
    const b = this.ball;
    const s = b.shot;
    if (!s || s.scored || this.phase !== 'live' || hoop !== s.hoop) return;
    const HOOP = HOOPS[s.hoop];
    s.scored = true;
    const team = this.teams[s.team];
    const other = this.teams[1 - s.team];
    team.score += s.points;
    team.stats.fgm++;
    if (s.two) team.stats.twoM++;
    if (s.dunk) team.stats.dunks++;
    b.state = 'dead';
    b.setTrail(false);
    this.court.hoops[s.hoop].swish(s.dunk ? 1.4 : 1);

    const LABELS = { moonshot: 'MOONSHOT!', jackpot: 'JACKPOT!', fireworks: 'FIREWORKS!' };
    let label = s.dunk ? 'SLAM!' : LABELS[s.outcome] || 'BUCKET!';
    if (s.outcome === 'bucket' && !s.hitRim) label = s.two ? 'SPLASH!' : 'SWISH!';
    if (s.outcome === 'bucket' && s.power >= s.need * 3) label = 'OVERKILL!';
    // Below and in front of the rim so they never cover the score bug.
    this.ui.popup(label, tmp.set(HOOP.x, 2.2, HOOP.z + HOOP.dir * 1.2), 'q-hype');
    this.ui.popup(`+${s.points}`, tmp.set(HOOP.x, 1.1, HOOP.z + HOOP.dir * 1.9), `q-points t${s.team}`);
    this.audio.call(label);
    const colors = [team.colors.jersey, team.colors.trim, '#ffffff', '#8fcff0', '#9be0a8'];
    const rim = new THREE.Vector3(HOOP.x, HOOP.y - 0.3, HOOP.z);
    this.fx.confetti(rim, colors, s.points >= 2 || s.dunk ? 1.3 : 0.8);
    if (s.outcome === 'moonshot') this.fx.sparkle(rim, '#fff3a0');
    if (!s.dunk) {
      this.audio.swish();
      this.hitstop(0.05);
      this.rig.punch(0.45);
    }
    buzz(25);
    this.crowdReact(s.team, s.points >= 2 || s.dunk ? 1.1 : 0.7);
    this.ui.setScores(this.teams[0].score, this.teams[1].score, this.target);
    s.shooter.brain.celebrate = 1.1;
    s.shooter.setExpression('happy', 1.8);
    this.audio.yay();
    for (const p of other.players) p.setExpression('sad', 1.2);

    if (other.fire > 0) this.fireOff(other);
    other.momentum = 0;
    other.streak = 0;
    team.streak++;
    this.addBells(team, s.two ? 3 : 2);
    // Heat: bigger overkills heat you up faster; three in a row usually does it.
    const over = s.dunk ? 1.5 : s.power / s.need;
    team.heat = Math.min(100, team.heat + clamp(20 + (over - 1) * 30, 20, 70));
    other.heat = Math.max(0, other.heat - 20);
    if (s.outcome === 'jackpot') this.fx.bells(rim);
    if ((s.outcome === 'jackpot' || team.heat >= 100) && team.fire === 0 && team.score < this.target) this.setFire(team);
    this.ui.setHeat(0, this.teams[0].heat);
    this.ui.setHeat(1, this.teams[1].heat);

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
      b.holder.setExpression('sad', 1.2);
      b.state = 'dead';
      b.vel.set(rand(-1, 1), 2, rand(-1, 1));
      b.holder = null;
    } else {
      b.state = 'dead';
    }
    this.audio.buzzer();
    this.audio.call(label);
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
        this.audio.call(this.winner === this.humanTeam ? 'YOU WIN' : 'CPU WINS');
        Object.assign(MODS, MOD_DEFAULTS);
        this.fx.confetti(tmp.set(0, 4, 5), undefined, 2);
        if (this.onOver) this.onOver(this.winner, this.teams);
      } else this.setupCheck(this.nextCheck);
    }
  }

  // While you guard the dribbler: the ring under them (green = a steal will
  // work, amber = the ball is shielded) and which buttons should glow.
  updateCues() {
    const c = this.controlled;
    const b = this.ball;
    const ring = this.stealRing;
    this.cue.steal = false;
    this.cue.block = !!this.blockAlert;
    this.cue.canSteal = !!c && this.canSteal(c);
    this.cue.jump = false;
    ring.visible = false;
    this.updateReboundRing(c);
    if (!c || this.phase !== 'live' || b.state !== 'held' || b.holder.team === c.team) return;
    const h = b.holder;
    const st = this.stealable(c, h);
    if (st.locked || st.dh > DEFENSE.stealRange + 1.4) return;
    ring.visible = true;
    ring.position.set(h.pos.x, 0.05, h.pos.z);
    const ready = c.cool.steal <= 0 && !c.action;
    ring.material.color.set(st.exposed ? '#5fe07a' : st.inRange ? '#ffb547' : '#ffffff');
    ring.material.opacity = st.inRange ? 0.95 : 0.35;
    ring.scale.setScalar(st.exposed ? 1 + Math.sin(this.time * 18) * 0.08 : 1);
    this.cue.steal = st.exposed && ready;
  }

  // The ring where a loose ball comes down to catching height. Orange while
  // it's out of reach, green once it's low enough to grab. JUMP glows when a
  // jump would get a high ball you're standing under.
  updateReboundRing(c) {
    const b = this.ball;
    const ring = this.reboundRing;
    ring.visible = false;
    if (this.phase !== 'live' || b.state !== 'loose') return;
    const g = G * MODS.gravity;
    const catchY = 1.2;
    let x = b.pos.x;
    let z = b.pos.z;
    if (b.pos.y > catchY) {
      // Solve y + vy t - g t^2 / 2 = catchY for the falling root.
      const t = (b.vel.y + Math.sqrt(Math.max(0, b.vel.y * b.vel.y + 2 * g * (b.pos.y - catchY)))) / g;
      x += b.vel.x * t;
      z += b.vel.z * t;
    }
    x = clamp(x, -BOUNDS.x, BOUNDS.x);
    z = clamp(z, BOUNDS.z0, BOUNDS.z1);
    const live = b.pos.y < PLAYER.reach;
    ring.visible = true;
    ring.position.set(x, 0.06, z);
    ring.material.color.set(live ? '#5fe07a' : '#ff8a3d');
    ring.material.opacity = live ? 0.95 : 0.75;
    ring.scale.setScalar(live ? 1 + Math.sin(this.time * 16) * 0.07 : 1);
    if (c && !c.airborne && !c.action) {
      const dh = Math.hypot(c.pos.x - b.pos.x, c.pos.z - b.pos.z);
      this.cue.jump = dh < 1.4 && b.pos.y >= PLAYER.reach && b.pos.y < PLAYER.reach + 1.1 && b.vel.y < 1;
    }
  }

  // Per rendered frame: animation and particles (dt already time-scaled).
  render(dt) {
    this.updateCues();
    const b0 = this.ball;
    for (const p of this.players) {
      p.lookAt = b0.holder === p ? null : b0.pos;
      p.animate(dt, this.time);
      if (p.landed > 2.5) this.fx.dust(p.pos, Math.min(1.5, p.landed / 5));
      p.landed = 0;
      if (p.footPlant) {
        // A puff from the planted foot.
        const f = p.forward();
        const side = p.footPlant * 0.17;
        const pos = { x: p.pos.x + f.z * side, y: 0.06, z: p.pos.z - f.x * side };
        this.fx.emit({ pos, count: 3, speed: 0.7, up: 0.7, gravity: 2, drag: 4, life: 0.4, size: 0.1, colors: ['#f3e2c7', '#ffffff'] });
        p.footPlant = 0;
      }
    }
    const b = this.ball;
    const fireTeam = b.holder ? b.holder.team : b.shot ? b.shot.team : -1;
    if (fireTeam >= 0 && this.teams[fireTeam]?.fire > 0 && dt > 0) this.fx.fire(b.pos);
    if (b.state === 'shot' && b.shot?.outcome === 'moonshot' && dt > 0) this.fx.stars(b.pos);
    b.render(dt);
    b.mesh.visible = this.phase !== 'idle';
    this.fx.update(dt);
  }
}
