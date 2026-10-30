import { COURT, PLAYER, SPOTS, HOOPS, BOUNDS, distToHoop, isBeyondArc, localZ, spotAt, clamp, rand } from './config.js';

// CPU brains. Each player reads the floor a few times a second and steers
// towards a target; the game turns that into movement. Hoops come from
// game.hoopOf(team), so the same code plays a half court or a full one.

function seek(p, x, z, arrive = 0.7, scale = 1) {
  const dx = x - p.pos.x;
  const dz = z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.06) {
    p.intent.x = 0;
    p.intent.z = 0;
    return d;
  }
  const s = Math.min(1, d / arrive) * scale;
  p.intent.x = (dx / d) * s;
  p.intent.z = (dz / d) * s;
  return d;
}

const angleTo = (p, x, z) => Math.atan2(x - p.pos.x, z - p.pos.z);
const dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

// Keep a target on the floor and in front of the hoop's baseline.
function onCourt(t, hoop) {
  const lz = clamp(localZ(t.z, hoop), 0.6, COURT.length - 0.6);
  return { x: clamp(t.x, -7.1, 7.1), z: clamp(hoop.dir > 0 ? lz : COURT.length - lz, 0.4, BOUNDS.z1 - 0.8) };
}

// The closest opponent, and how much they're between p and the hoop
// (front: 1 = straight in the way, < 0 = behind).
function nearestDefender(game, p, hoop) {
  let best = null;
  let bd = 1e9;
  for (const q of game.opponents(p)) {
    const d = dist(p, q);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (!best) return null;
  const hx = hoop.x - p.pos.x;
  const hz = hoop.z - p.pos.z;
  const hl = Math.hypot(hx, hz) || 1;
  const front = ((best.pos.x - p.pos.x) * hx + (best.pos.z - p.pos.z) * hz) / ((bd || 1) * hl);
  return { q: best, dist: bd, front };
}

export function thinkAI(game, p, dt) {
  const b = game.ball;
  const br = p.brain;
  const hoop = game.hoopOf(p.team);
  p.faceTarget = null;
  p.stance = false;
  // A little personality: some defenders play off, some play up.
  br.cushion ??= rand(-0.15, 0.45);

  if (game.phase === 'check') {
    // The inbounder waits; on a full court everyone else keeps getting into
    // position.
    const s = game.layout.get(p);
    if (game.full && !p.hasBall && s) {
      seek(p, s.x, s.z, 1.2, 0.85);
      p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
      return;
    }
    p.intent.x = 0;
    p.intent.z = 0;
    const t = p.team === game.offense ? hoop : p.mark.pos;
    p.faceTarget = angleTo(p, t.x, t.z);
    return;
  }
  if (game.phase === 'dead' || game.phase === 'over') {
    const s = game.layout.get(p);
    if (br.celebrate > 0) {
      br.celebrate = 0;
      if (!p.action) p.action = { type: 'celebrate', t: 0, dur: 1.1, style: ['cheer', 'spin', 'flip', 'dance'][Math.floor(Math.random() * 4)] };
    }
    if (s && game.phase === 'dead' && game.phaseT > 0.5) seek(p, s.x, s.z, 1.2, game.full ? 0.9 : 0.75);
    else {
      p.intent.x = 0;
      p.intent.z = 0;
    }
    if (game.phase === 'over' && game.winner === p.team && !p.action && Math.random() < dt * 1.5) {
      p.action = { type: 'celebrate', t: 0, dur: 1.1, style: Math.random() < 0.5 ? 'dance' : 'spin' };
    }
    p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
    return;
  }

  if (p.hasBall) return withBall(game, p, dt, hoop);
  if (b.state === 'pass' && b.passInfo.to === p) {
    const c = br.catchAt || p.pos;
    seek(p, c.x, c.z, 0.35);
    p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
    return;
  }
  if (b.state === 'shot') return crash(game, p);
  if (b.state === 'loose') return chase(game, p);
  const ours = (b.state === 'held' && b.holder.team === p.team) || (b.state === 'pass' && b.passInfo.team === p.team);
  if (ours) return offBall(game, p, dt, hoop);
  return defend(game, p, dt);
}

// ---- offense ----------------------------------------------------------------

function withBall(game, p, dt, hoop) {
  const br = p.brain;
  const diff = game.diffFor(p);
  const a = p.action;
  p.faceTarget = angleTo(p, hoop.x, hoop.z);
  if (a && (a.type === 'shot' || a.type === 'dunk' || a.type === 'hang' || a.type === 'hold')) {
    p.intent.x = 0;
    p.intent.z = 0;
    return;
  }
  const d = distToHoop(p.pos.x, p.pos.z, hoop);
  const def = nearestDefender(game, p, hoop);
  br.t = (br.t ?? rand(0.1, 0.3)) - dt;

  // Half court: after a steal or rebound, take it back past the arc.
  if (game.needsClear && game.offense === p.team) {
    let ux = p.pos.x - hoop.x;
    let uz = (p.pos.z - hoop.z) * hoop.dir;
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    if (uz < 0.15) uz = 0.15;
    const t = onCourt({ x: hoop.x + ux * 7.7, z: hoop.z + uz * 7.7 * hoop.dir }, hoop);
    seek(p, t.x, t.z, 0.5);
    p.faceTarget = null;
    if (game.size > 1 && br.t <= 0) {
      br.t = 0.35;
      const r = game.openestMate(p, true);
      if (r && r.openness > 2.2 && game.laneClear(p, r) && Math.random() < 0.35) game.pass(p, null, r);
    }
    return;
  }

  // Full court, still in the backcourt: push it up a lane, swerve round
  // anyone in the way, and hit a teammate who's open further up the floor.
  if (game.full && d > 11.5) {
    br.lane ??= clamp(p.pos.x * 0.5 + rand(-2, 2), -4.5, 4.5);
    let tx = br.lane;
    if (def && def.dist < 2.4 && def.front > 0.4) tx += def.q.pos.x > p.pos.x ? -2.4 : 2.4;
    const t = onCourt({ x: tx, z: hoop.z + hoop.dir * 8 }, hoop);
    seek(p, t.x, t.z, 1);
    p.faceTarget = null;
    if (game.size > 1 && br.t <= 0) {
      br.t = 0.3;
      const r = game.openestMate(p, false);
      if (r && r.openness > 3 && distToHoop(r.pos.x, r.pos.z, hoop) < d - 3 && game.laneClear(p, r, 1.6) && Math.random() < 0.45) game.pass(p, null, r);
    }
    return;
  }
  br.lane = null;

  if (br.t <= 0) {
    br.t = rand(0.18, 0.3);
    const contested = def && def.front > 0.25 && def.dist < 1.7;
    const open = !def || def.dist > 2.6 || def.front < 0;
    if (d < PLAYER.dunkRange - 0.1 && (!contested || Math.random() < 0.6)) {
      game.startShot(p);
      return;
    }
    // Take the shot when it's worth enough: a bit keener when left open,
    // never straight into a defender who's right there, and less picky as
    // the clock runs down.
    const bar = diff.shotBar * clamp(game.shotClock / 7, 0.45, 1) * (open ? 0.85 : 1);
    const smothered = contested && def.dist < 1.3 && game.shotClock > 3;
    // Pull-ups come from inside the arc or just beyond it, not from deep.
    const inRange = d < 8.8 || game.shotClock < 3;
    if (d > 2.5 && inRange && !smothered && expectedPoints(game, p, hoop) > bar && Math.random() < (open ? 0.75 : 0.55)) {
      game.startShot(p);
      return;
    }
    if (game.shotClock < 1.2 + Math.random() * 0.8) {
      game.startShot(p);
      return;
    }
    if (game.size > 1 && p.cool.pass <= 0) {
      const r = game.openestMate(p, false);
      // A teammate cutting to the rim and open is the best pass there is.
      const cutter = r?.brain.cut && r.openness > 1.6;
      if (r && (cutter || r.openness > 2.6) && game.laneClear(p, r) && Math.random() < (cutter ? 0.6 : contested ? 0.45 : 0.15)) {
        if (game.pass(p, null, r)) return;
      }
    }
    if (contested && def.dist < 1.6 && Math.random() < diff.jukeRate) {
      game.juke(p, null);
      br.planT = 0;
    }
  }

  // Move with a plan: probe (side to side round the arc, sizing it up),
  // attack (drive at the rim, away from the defender) or reset (back out).
  br.planT = (br.planT ?? 0) - dt;
  const reached = br.drive && Math.hypot(br.drive.x - p.pos.x, br.drive.z - p.pos.z) < 0.5;
  if (!br.drive || br.planT <= 0 || reached) {
    const contested = def && def.front > 0.25 && def.dist < 1.8;
    let plan = 'attack';
    if (d < 3.6 && contested && Math.random() < 0.6) plan = 'reset';
    else if (contested && Math.random() < 0.45) plan = 'probe';
    else if (!contested && d > 7.5 && Math.random() < 0.3) plan = 'probe';
    br.plan = plan;
    br.drive = driveTarget(p, def, hoop, plan);
    br.planT = plan === 'probe' ? rand(0.5, 0.9) : rand(0.45, 0.8);
  }
  seek(p, br.drive.x, br.drive.z, 0.4, br.plan === 'probe' ? 0.7 : 1);
}

// Expected points of shooting from here right now, using the same reel odds
// the game rolls for CPU shots.
function expectedPoints(game, p, hoop) {
  const d = distToHoop(p.pos.x, p.pos.z, hoop);
  if (d < PLAYER.dunkRange) return 0.94 - 0.45 * game.contest(p);
  const pts = isBeyondArc(p.pos.x, p.pos.z, hoop) ? 2 : 1;
  const m = game.aiMakeChance(p);
  return m.p * pts + m.bonus;
}

function driveTarget(p, def, hoop, plan) {
  // Angle round the hoop, measured on the court side.
  const rx = p.pos.x - hoop.x;
  const rz = (p.pos.z - hoop.z) * hoop.dir;
  const r = Math.hypot(rx, rz) || 1;
  const ang = Math.atan2(rx, Math.max(0.2, rz));
  const at = (a, rad) => onCourt({ x: hoop.x + Math.sin(a) * rad, z: hoop.z + Math.cos(a) * rad * hoop.dir }, hoop);
  if (plan === 'probe') return at(clamp(ang + (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.6), -1.35, 1.35), clamp(r, 5.6, 7.8));
  if (plan === 'reset') return at(ang + rand(-0.3, 0.3), 7.2);
  // Attack: head for the rim, swerving away from a defender in the way.
  let ux = hoop.x - p.pos.x;
  let uz = hoop.z + hoop.dir * 0.6 - p.pos.z;
  const l = Math.hypot(ux, uz) || 1;
  ux /= l;
  uz /= l;
  let turn = rand(-0.25, 0.25);
  if (def && def.front > 0 && def.dist < 2.6) {
    const cross = ux * (def.q.pos.z - p.pos.z) - uz * (def.q.pos.x - p.pos.x);
    turn = (cross > 0 ? -1 : 1) * rand(0.55, 1.0);
  }
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return onCourt({ x: p.pos.x + (ux * c - uz * s) * 3, z: p.pos.z + (ux * s + uz * c) * 3 }, hoop);
}

function offBall(game, p, dt, hoop) {
  const br = p.brain;
  const b = game.ball;
  const handler = b.state === 'held' ? b.holder : b.passInfo.to;
  p.faceTarget = angleTo(p, handler.pos.x, handler.pos.z);

  // Full court, ball still coming up: fill a lane ahead of it, one wide on
  // each side.
  if (game.full && distToHoop(handler.pos.x, handler.pos.z, hoop) > 11) {
    if (!br.run) {
      const mates = game.teams[p.team].players.filter((m) => m !== handler);
      const side = mates.indexOf(p) === 0 ? -1 : 1;
      br.run = { x: side * rand(3.6, 5.2), z: hoop.z + hoop.dir * rand(4.5, 7.5) };
    }
    seek(p, br.run.x, br.run.z, 1, 1);
    return;
  }
  br.run = null;

  // A backdoor cut: if nobody's guarding you closely, now and then dash to
  // the rim for a pass.
  br.cutCool = (br.cutCool ?? rand(1, 3)) - dt;
  if (!br.cut && br.cutCool <= 0 && Math.random() < dt * 0.6) {
    const near = nearestDefender(game, p, hoop);
    if (!near || near.dist > 2) br.cut = { x: hoop.x + rand(-1.2, 1.2), z: hoop.z + hoop.dir * rand(1.4, 2.4), t: 1.4 };
    br.cutCool = rand(2.5, 4.5);
  }
  if (br.cut) {
    br.cut.t -= dt;
    seek(p, br.cut.x, br.cut.z, 0.4, 1);
    if (br.cut.t <= 0) br.cut = null;
    return;
  }

  br.spotT = (br.spotT ?? 0) - dt;
  const tooClose = br.spot && Math.hypot(br.spot.x - handler.pos.x, br.spot.z - handler.pos.z) < 2.8;
  if (!br.spot || br.spotT <= 0 || tooClose) {
    const mates = game.teams[p.team].players.filter((m) => m !== p && m !== handler);
    const options = SPOTS.map((s) => spotAt(s, hoop)).filter((s, i) => {
      if (Math.hypot(s.x - handler.pos.x, s.z - handler.pos.z) < 3.2) return false;
      if (mates.some((m) => m.brain.spot && Math.hypot(s.x - m.brain.spot.x, s.z - m.brain.spot.z) < 2.6)) return false;
      if (game.needsClear && i > 6) return false;
      // Spots in the paint are only for the occasional cut.
      if (i > 6 && Math.random() < 0.6) return false;
      return true;
    });
    br.spot = options.length ? options[Math.floor(Math.random() * options.length)] : spotAt(SPOTS[p.slot % SPOTS.length], hoop);
    br.spotT = rand(2.2, 4.2);
  }
  seek(p, br.spot.x, br.spot.z, 0.8, 0.85);
}

// ---- defense ----------------------------------------------------------------

// Real defense gives room: tight on the ball near the basket, a cushion out
// past the arc, help and sag off the ball, and on a full court everyone
// gets back instead of pressing. Backpedalling is slower than running, so a
// quick first step can beat them.
function defend(game, p, dt) {
  const b = game.ball;
  const br = p.brain;
  const diff = game.diffFor(p);
  const m = p.mark;
  const home = game.hoopOf(m.team); // the hoop p protects
  const handler = b.state === 'held' ? b.holder : b.state === 'pass' ? b.passInfo.to : null;
  if (!br.lag) br.lag = { x: m.pos.x, z: m.pos.z };
  br.lagBoost = Math.max(0, (br.lagBoost || 0) - dt);
  const k = Math.min(1, dt / (diff.lag + br.lagBoost));
  br.lag.x += (m.pos.x - br.lag.x) * k;
  br.lag.z += (m.pos.z - br.lag.z) * k;

  let hx = home.x - br.lag.x;
  let hz = home.z - br.lag.z;
  const hl = Math.hypot(hx, hz) || 1;
  hx /= hl;
  hz /= hl;
  const onBall = handler === m;
  let tx;
  let tz;
  if (game.full && hl > 13) {
    // Their man is still in his backcourt: get back and wait around the top
    // of the key, on his side of the floor.
    const t = onCourt({ x: br.lag.x * 0.45, z: home.z + home.dir * (onBall ? 8.6 : 6.4) }, home);
    tx = t.x;
    tz = t.z;
  } else if (onBall) {
    // Pressure grows as the dribbler gets into scoring range.
    const far = clamp((hl - 6.5) / 4, 0, 1);
    const gap = Math.min(diff.gap + br.cushion + far * 2.2, hl * 0.7);
    tx = br.lag.x + hx * gap;
    tz = br.lag.z + hz * gap;
  } else {
    // Off the ball: between your man and the hoop, sagging further into the
    // paint the further your man is from the ball.
    const fromBall = handler ? Math.hypot(handler.pos.x - br.lag.x, handler.pos.z - br.lag.z) : 6;
    const sag = clamp(0.22 + (fromBall - 3) * 0.06, 0.22, 0.5);
    tx = br.lag.x + (home.x - br.lag.x) * sag;
    tz = br.lag.z + (home.z - br.lag.z) * sag;
    if (handler) {
      tx += (handler.pos.x - tx) * 0.18;
      tz += (handler.pos.z - tz) * 0.18;
      // Help at the rim when the dribbler has beaten his man.
      const hd = distToHoop(handler.pos.x, handler.pos.z, home);
      const hisDef = game.teams[p.team].players[handler.slot];
      if (hd < 3.4 && dist(hisDef, handler) > 1.6 && distToHoop(hisDef.pos.x, hisDef.pos.z, home) > hd) {
        const helpers = game.teams[p.team].players.filter((q) => q !== hisDef && !q.human);
        const nearest = helpers.reduce((a, q) => (!a || dist(q, handler) < dist(a, handler) ? q : a), null);
        if (nearest === p) {
          tx = handler.pos.x + (home.x - handler.pos.x) * 0.45;
          tz = handler.pos.z + (home.z - handler.pos.z) * 0.45;
        }
      }
    }
  }
  const look = handler || m;
  // Sliding back towards your own hoop is slower than running at the ball.
  const mx = tx - p.pos.x;
  const mz = tz - p.pos.z;
  const ml = Math.hypot(mx, mz) || 1;
  const lx = look.pos.x - p.pos.x;
  const lz = look.pos.z - p.pos.z;
  const ll = Math.hypot(lx, lz) || 1;
  const back = (mx * lx + mz * lz) / (ml * ll) < -0.3;
  seek(p, tx, tz, 0.45, back ? 0.86 : 1);
  p.stance = onBall && dist(p, m) < 3;
  p.faceTarget = angleTo(p, look.pos.x, look.pos.z);

  // Swipe when the ball is on our side; now and then gamble on a shielded one.
  if (onBall && b.state === 'held' && b.holder === m && !p.action && p.cool.steal <= 0) {
    const st = game.stealable(p, m);
    if ((st.exposed && Math.random() < diff.stealRate * dt) || (st.inRange && Math.random() < 0.1 * dt)) game.steal(p);
  }
}

// ---- loose balls ------------------------------------------------------------

function crash(game, p) {
  const s = game.ball.shot;
  if (s && s.shooter === p) {
    p.intent.x = 0;
    p.intent.z = 0;
    return;
  }
  const h = HOOPS[s?.hoop ?? 0];
  // Too far from the play to rebound: hang back near half court.
  if (game.full && distToHoop(p.pos.x, p.pos.z, h) > 13) {
    const t = onCourt({ x: p.pos.x * 0.5, z: h.z + h.dir * 9 }, h);
    seek(p, t.x, t.z, 0.8, 0.8);
    p.faceTarget = angleTo(p, h.x, h.z);
    return;
  }
  const dx = p.pos.x - h.x;
  const dz = Math.max(0.3, (p.pos.z - h.z) * h.dir);
  const d = Math.hypot(dx, dz) || 1;
  const r = clamp(d, 1.5, 2.6);
  seek(p, h.x + (dx / d) * r, h.z + (dz / d) * r * h.dir, 0.6, 0.85);
  p.faceTarget = angleTo(p, h.x, h.z);
}

function chase(game, p) {
  const b = game.ball;
  const t = b.pos.y > 1.6 ? clamp((b.pos.y - 1.2) / 6, 0.1, 0.6) : 0.12;
  const px = clamp(b.pos.x + b.vel.x * t, -7.3, 7.3);
  const pz = clamp(b.pos.z + b.vel.z * t, 0.3, BOUNDS.z1 - 0.4);
  const mates = game.teams[p.team].players;
  let chaser = null;
  let cd = 1e9;
  for (const m of mates) {
    if (m.action?.type === 'stumble') continue;
    const d = Math.hypot(m.pos.x - px, m.pos.z - pz);
    if (d < cd) {
      cd = d;
      chaser = m;
    }
  }
  const myD = Math.hypot(p.pos.x - px, p.pos.z - pz);
  if (chaser === p || myD < 1.6) {
    seek(p, px, pz, 0.25);
    const close = Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < 1.0;
    if (close && b.pos.y > 2.2 && b.pos.y < 3.7 && b.vel.y < 0 && Math.random() < 0.15) game.jump(p);
    return;
  }
  // Everyone else holds a sensible spot: shooters' team spaces out, the other
  // team stays between its man and the hoop it protects.
  if (p.team === game.offense) {
    const s = p.brain.spot || spotAt(SPOTS[p.slot], game.hoopOf(p.team));
    seek(p, s.x, s.z, 0.8, 0.8);
  } else {
    const m = p.mark;
    const home = game.hoopOf(m.team);
    seek(p, m.pos.x + (home.x - m.pos.x) * 0.3, m.pos.z + (home.z - m.pos.z) * 0.3, 0.6, 0.9);
  }
  p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
}
