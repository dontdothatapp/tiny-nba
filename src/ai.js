import { COURT, PLAYER, SPOTS, distToHoop, isBeyondArc, clamp, rand } from './config.js';

const HOOP = COURT.hoop;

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

function nearestDefender(game, p) {
  let best = null;
  let bd = 1e9;
  const hx = HOOP.x - p.pos.x;
  const hz = HOOP.z - p.pos.z;
  const hl = Math.hypot(hx, hz) || 1;
  for (const q of game.opponents(p)) {
    const d = dist(p, q);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (!best) return null;
  const front = ((best.pos.x - p.pos.x) * hx + (best.pos.z - p.pos.z) * hz) / ((bd || 1) * hl);
  return { q: best, dist: bd, front };
}

export function thinkAI(game, p, dt) {
  const b = game.ball;
  const br = p.brain;
  p.faceTarget = null;
  p.stance = false;

  if (game.phase === 'check') {
    p.intent.x = 0;
    p.intent.z = 0;
    const t = p.team === game.offense ? HOOP : p.mark.pos;
    p.faceTarget = angleTo(p, t.x, t.z);
    return;
  }
  if (game.phase === 'dead' || game.phase === 'over') {
    const s = game.layout.get(p);
    if (br.celebrate > 0) {
      br.celebrate = 0;
      if (!p.action) p.action = { type: 'celebrate', t: 0, dur: 1.1, style: ['cheer', 'spin', 'flip', 'dance'][Math.floor(Math.random() * 4)] };
    }
    if (s && game.phase === 'dead' && game.phaseT > 0.5) seek(p, s.x, s.z, 1.2, 0.75);
    else {
      p.intent.x = 0;
      p.intent.z = 0;
    }
    if (game.phase === 'over' && game.winner === p.team && !p.action && Math.random() < dt * 1.5) {
      p.action = { type: 'celebrate', t: 0, dur: 1.1, style: Math.random() < 0.5 ? 'dance' : 'spin' };
    }
    p.faceTarget = angleTo(p, HOOP.x, HOOP.z);
    return;
  }

  if (p.hasBall) return withBall(game, p, dt);
  if (b.state === 'pass' && b.passInfo.to === p) {
    const c = br.catchAt || p.pos;
    seek(p, c.x, c.z, 0.35);
    p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
    return;
  }
  if (b.state === 'shot') return crash(game, p);
  if (b.state === 'loose') return chase(game, p);
  const ours = (b.state === 'held' && b.holder.team === p.team) || (b.state === 'pass' && b.passInfo.team === p.team);
  if (ours) return offBall(game, p, dt);
  return defend(game, p, dt);
}

function withBall(game, p, dt) {
  const br = p.brain;
  const diff = game.diffFor(p);
  const a = p.action;
  p.faceTarget = angleTo(p, HOOP.x, HOOP.z);
  if (a && (a.type === 'shot' || a.type === 'dunk' || a.type === 'hang' || a.type === 'hold')) {
    p.intent.x = 0;
    p.intent.z = 0;
    return;
  }
  const d = distToHoop(p.pos.x, p.pos.z);
  const def = nearestDefender(game, p);
  br.t = (br.t ?? rand(0.1, 0.3)) - dt;

  if (game.needsClear && game.offense === p.team) {
    let ux = p.pos.x - HOOP.x;
    let uz = p.pos.z - HOOP.z;
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    if (uz < 0.15) uz = 0.15;
    const tx = clamp(HOOP.x + ux * 7.7, -7.1, 7.1);
    const tz = clamp(HOOP.z + uz * 7.7, 0.6, 12.5);
    seek(p, tx, tz, 0.5);
    p.faceTarget = null;
    if (game.size > 1 && br.t <= 0) {
      br.t = 0.35;
      const r = game.openestMate(p, true);
      if (r && r.openness > 2.2 && Math.random() < 0.35) game.pass(p, null, r);
    }
    return;
  }

  if (br.t <= 0) {
    br.t = rand(0.18, 0.3);
    const contested = def && def.front > 0.25 && def.dist < 1.7;
    if (d < PLAYER.dunkRange - 0.1 && (!contested || Math.random() < 0.6)) {
      game.startShot(p);
      return;
    }
    // Take the shot when it is worth enough; the bar drops as the clock runs.
    // Shooting into a defender who's right there gets blocked, so don't.
    const bar = diff.shotBar * clamp(game.shotClock / 7, 0.45, 1);
    const smothered = contested && def.dist < 1.3 && game.shotClock > 3;
    if (d > 2.5 && !smothered && expectedPoints(game, p) > bar && Math.random() < 0.65) {
      game.startShot(p);
      return;
    }
    if (game.shotClock < 1.2 + Math.random() * 0.8) {
      game.startShot(p);
      return;
    }
    if (game.size > 1 && p.cool.pass <= 0) {
      const r = game.openestMate(p, false);
      if (r && r.openness > 2.6 && Math.random() < (contested ? 0.45 : 0.15)) {
        if (game.pass(p, null, r)) return;
      }
    }
    if (contested && def.dist < 1.6 && Math.random() < diff.jukeRate) {
      game.juke(p, null);
      br.driveT = 0;
    }
  }
  br.driveT = (br.driveT ?? 0) - dt;
  const reached = br.drive && Math.hypot(br.drive.x - p.pos.x, br.drive.z - p.pos.z) < 0.5;
  if (!br.drive || br.driveT <= 0 || reached) {
    br.drive = driveTarget(p, def);
    br.driveT = rand(0.45, 0.9);
  }
  seek(p, br.drive.x, br.drive.z, 0.4);
}

// Expected points of shooting from here right now, using the same reel odds
// the game rolls for CPU shots.
function expectedPoints(game, p) {
  const d = distToHoop(p.pos.x, p.pos.z);
  if (d < PLAYER.dunkRange) return 0.94 - 0.45 * game.contest(p);
  const pts = isBeyondArc(p.pos.x, p.pos.z) ? 2 : 1;
  const m = game.aiMakeChance(p);
  return m.p * pts + m.bonus;
}

function driveTarget(p, def) {
  let ux = HOOP.x - p.pos.x;
  let uz = HOOP.z + 0.6 - p.pos.z;
  const l = Math.hypot(ux, uz) || 1;
  ux /= l;
  uz /= l;
  let ang = rand(-0.25, 0.25);
  if (def && def.front > 0 && def.dist < 2.6) {
    // Attack the side away from the defender.
    const cross = ux * (def.q.pos.z - p.pos.z) - uz * (def.q.pos.x - p.pos.x);
    ang = (cross > 0 ? -1 : 1) * rand(0.55, 1.0);
    if (Math.random() < 0.16) ang = Math.PI + rand(-0.6, 0.6);
  }
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const rx = ux * c - uz * s;
  const rz = ux * s + uz * c;
  return { x: clamp(p.pos.x + rx * 3, -7.1, 7.1), z: clamp(p.pos.z + rz * 3, 1.2, 12.5) };
}

function offBall(game, p, dt) {
  const br = p.brain;
  const b = game.ball;
  const handler = b.state === 'held' ? b.holder : b.passInfo.to;
  br.spotT = (br.spotT ?? 0) - dt;
  const tooClose = br.spot && Math.hypot(br.spot.x - handler.pos.x, br.spot.z - handler.pos.z) < 2.8;
  if (!br.spot || br.spotT <= 0 || tooClose) {
    const mates = game.teams[p.team].players.filter((m) => m !== p && m !== handler);
    const options = SPOTS.filter((s, i) => {
      if (Math.hypot(s.x - handler.pos.x, s.z - handler.pos.z) < 3.2) return false;
      if (mates.some((m) => m.brain.spot && Math.hypot(s.x - m.brain.spot.x, s.z - m.brain.spot.z) < 2.6)) return false;
      if (game.needsClear && i > 6) return false;
      // Cuts to the rim are occasional.
      if (i > 6 && Math.random() < 0.6) return false;
      return true;
    });
    br.spot = options.length ? options[Math.floor(Math.random() * options.length)] : SPOTS[p.slot % SPOTS.length];
    br.spotT = rand(2.2, 4.2);
  }
  seek(p, br.spot.x, br.spot.z, 0.8, 0.85);
  p.faceTarget = angleTo(p, handler.pos.x, handler.pos.z);
}

function defend(game, p, dt) {
  const b = game.ball;
  const br = p.brain;
  const diff = game.diffFor(p);
  const m = p.mark;
  const handler = b.state === 'held' ? b.holder : b.state === 'pass' ? b.passInfo.to : null;
  if (!br.lag) br.lag = { x: m.pos.x, z: m.pos.z };
  br.lagBoost = Math.max(0, (br.lagBoost || 0) - dt);
  const k = Math.min(1, dt / (diff.lag + br.lagBoost));
  br.lag.x += (m.pos.x - br.lag.x) * k;
  br.lag.z += (m.pos.z - br.lag.z) * k;

  let hx = HOOP.x - br.lag.x;
  let hz = HOOP.z - br.lag.z;
  const hl = Math.hypot(hx, hz) || 1;
  hx /= hl;
  hz /= hl;
  const onBall = handler === m;
  const gap = Math.min(onBall ? diff.gap : 2.1, hl * 0.7);
  let tx = br.lag.x + hx * gap;
  let tz = br.lag.z + hz * gap;
  if (!onBall && handler) {
    tx += (handler.pos.x - tx) * 0.18;
    tz += (handler.pos.z - tz) * 0.18;
    // Help at the rim when the ball handler has beaten his man.
    const hd = distToHoop(handler.pos.x, handler.pos.z);
    const hisDef = game.teams[p.team].players[handler.slot];
    if (hd < 3.4 && dist(hisDef, handler) > 1.6 && distToHoop(hisDef.pos.x, hisDef.pos.z) > hd) {
      const helpers = game.teams[p.team].players.filter((q) => q !== hisDef && !q.human);
      const nearest = helpers.reduce((a, q) => (!a || dist(q, handler) < dist(a, handler) ? q : a), null);
      if (nearest === p) {
        tx = handler.pos.x + (HOOP.x - handler.pos.x) * 0.45;
        tz = handler.pos.z + (HOOP.z - handler.pos.z) * 0.45;
      }
    }
  }
  seek(p, tx, tz, 0.45);
  p.stance = onBall && dist(p, m) < 3;
  const look = handler || m;
  p.faceTarget = angleTo(p, look.pos.x, look.pos.z);

  // Swipe when the ball is on our side; now and then gamble on a shielded one.
  if (onBall && b.state === 'held' && b.holder === m && !p.action && p.cool.steal <= 0) {
    const st = game.stealable(p, m);
    if ((st.exposed && Math.random() < diff.stealRate * dt) || (st.inRange && Math.random() < 0.1 * dt)) game.steal(p);
  }
}

function crash(game, p) {
  const s = game.ball.shot;
  if (s && s.shooter === p) {
    p.intent.x = 0;
    p.intent.z = 0;
    return;
  }
  let dx = p.pos.x - HOOP.x;
  let dz = Math.max(0.3, p.pos.z - HOOP.z);
  const d = Math.hypot(dx, dz) || 1;
  const r = clamp(d, 1.5, 2.6);
  seek(p, HOOP.x + (dx / d) * r, HOOP.z + (dz / d) * r, 0.6, 0.85);
  p.faceTarget = angleTo(p, HOOP.x, HOOP.z);
}

function chase(game, p) {
  const b = game.ball;
  const t = b.pos.y > 1.6 ? clamp((b.pos.y - 1.2) / 6, 0.1, 0.6) : 0.12;
  const px = clamp(b.pos.x + b.vel.x * t, -7.3, 7.3);
  const pz = clamp(b.pos.z + b.vel.z * t, 0.3, 14.2);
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
  // team stays between its man and the hoop.
  if (p.team === game.offense) {
    const s = p.brain.spot || SPOTS[p.slot];
    seek(p, s.x, s.z, 0.8, 0.8);
  } else {
    const m = p.mark;
    seek(p, m.pos.x + (HOOP.x - m.pos.x) * 0.3, m.pos.z + (HOOP.z - m.pos.z) * 0.3, 0.6, 0.9);
  }
  p.faceTarget = angleTo(p, b.pos.x, b.pos.z);
}

