import * as THREE from 'three';
import { PLAYER, DEFENSE, MOMENTUM, distToHoop } from './config.js';
import { iconURL } from './icons.js';

const $ = (s) => document.querySelector(s);
const v = new THREE.Vector3();
const key = (k, pad) => `<b><span class="kb">${k}</span><span class="gp gp-${pad.toLowerCase()}">${pad}</span></b>`;

export class UI {
  constructor() {
    this.world = $('#world');
    this.bannerEl = $('#banner');
    this.bannerTitle = this.bannerEl.querySelector('.b-title');
    this.bannerSub = this.bannerEl.querySelector('.b-sub');
    this.flashEl = $('#flash');
    this.scoreEls = [$('#score0'), $('#score1')];
    this.nameEls = [$('#name0'), $('#name1')];
    this.possEls = [$('#poss0'), $('#poss1')];
    this.sideEls = [$('.side.s0'), $('.side.s1')];
    this.clockEl = $('#clock');
    this.targetEl = $('#target');
    this.clearTag = $('#clear-tag');
    this.eventTag = $('#event-tag');
    this.btn = { a: $('#btn-a'), b: $('#btn-b'), c: $('#btn-c') };
    this.hint = $('#keys-hint');
    this.lvBox = $('#lvbox');
    this.lvEl = $('#lv');
    this.lvFill = $('#lvfill');
    this.lvText = $('#lvtext');
    this.lastLv = '';
    this.heatEls = [$('.s0 .heat b'), $('.s1 .heat b')];
    this.moEls = [$('.s0 .mo'), $('.s1 .mo')];
    this.lastMo = [{ n: 0, key: '' }, { n: 0, key: '' }];
    $('#bells-ico').style.backgroundImage = `url(${iconURL('bell')})`;
    this.pops = [];
    this.bannerTimer = 0;
    this.lastClock = null;
    this.lastCtx = '';
    this.w = window.innerWidth;
    this.h = window.innerHeight;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  project(pos, camera) {
    v.copy(pos).project(camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }

  setTeams(teams, demo) {
    teams.forEach((t, i) => {
      this.nameEls[i].textContent = demo ? (i === 0 ? 'SUNS' : 'BERRIES') : t.colors.name;
      document.documentElement.style.setProperty(`--team${i}`, t.colors.jersey);
    });
  }

  setScores(a, b, target) {
    [a, b].forEach((s, i) => {
      const el = this.scoreEls[i];
      if (el.textContent !== String(s)) {
        el.textContent = String(s);
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
    });
    this.targetEl.textContent = `FIRST TO ${target}`;
  }

  setShotClock(t, warn) {
    const s = Math.max(0, Math.ceil(t));
    if (s !== this.lastClock) {
      this.clockEl.textContent = String(s);
      this.lastClock = s;
    }
    this.clockEl.classList.toggle('warn', warn);
  }

  setPossession(team, needsClear) {
    this.possEls.forEach((el, i) => el.classList.toggle('on', i === team));
    this.clearTag.hidden = !needsClear;
  }

  setFire(team, on) {
    this.sideEls[team].classList.toggle('fire', on);
  }

  // The level bar: bells towards the next level, or a level-up waiting to
  // be picked at the next dead ball.
  setLevel(level, bells, need, ready, max) {
    const key = `${level}|${bells}|${need}|${ready}|${max}`;
    if (key === this.lastLv) return;
    const grew = this.lastLv && !ready;
    this.lastLv = key;
    this.lvEl.textContent = max ? 'MAX' : `LV ${ready ? level - 1 : level}`;
    this.lvFill.style.width = `${ready || max ? 100 : Math.min(100, (bells / need) * 100)}%`;
    this.lvText.textContent = max ? 'All bonuses' : ready ? 'LEVEL UP!' : `${bells}/${need}`;
    this.lvBox.classList.toggle('ready', ready);
    this.lvBox.classList.toggle('max', max);
    if (grew) {
      this.lvBox.classList.remove('bump');
      void this.lvBox.offsetWidth;
      this.lvBox.classList.add('bump');
    }
  }

  levelFlash() {
    this.flash('#fff3b0', 0.45);
  }

  setHeat(team, v) {
    this.heatEls[team].style.width = `${Math.max(0, Math.min(100, v))}%`;
  }

  // Momentum pips by each heat bar: one lit per stack, draining as the time
  // left runs out, and blinking near the end.
  updateMomentum(game) {
    game.teams.forEach((t, i) => {
      const left = t.momentum ? Math.max(0, Math.min(1, (t.momentumUntil - game.time) / MOMENTUM.last)) : 0;
      const last = this.lastMo[i];
      const key = `${t.momentum}|${left.toFixed(2)}`;
      if (key === last.key) return;
      const el = this.moEls[i];
      el.dataset.n = t.momentum;
      el.style.setProperty('--left', left.toFixed(2));
      el.classList.toggle('low', left > 0 && left < 0.25);
      if (t.momentum > last.n) {
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
      last.n = t.momentum;
      last.key = key;
    });
  }

  setEvent(title, left) {
    this.eventTag.hidden = !title;
    if (title) this.eventTag.textContent = `${title} · ${left}`;
  }

  banner(title, sub = '', ms = 1000) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.bannerSub.hidden = !sub;
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
    this.bannerTimer = ms / 1000;
  }

  hideBanner() {
    this.bannerTimer = 0;
    this.bannerEl.classList.remove('show');
  }

  flash(color = '#ffffff', strength = 0.6) {
    const el = this.flashEl;
    el.style.background = color;
    el.style.setProperty('--flash', strength);
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
  }

  addPop(el, pos, life = 1.15) {
    this.world.appendChild(el);
    this.pops.push({ el, pos: pos.clone(), t: 0, life });
  }

  popup(text, pos, cls = '') {
    const el = document.createElement('div');
    el.className = `pop ${cls}`;
    const inner = document.createElement('span');
    inner.textContent = text;
    el.appendChild(inner);
    this.addPop(el, pos);
  }

  // What the CPU's reels rolled, floated over the shooter.
  reelPopup(syms, pos, label, kind) {
    const el = document.createElement('div');
    el.className = `pop reelpop ${kind}`;
    const inner = document.createElement('span');
    const icons = document.createElement('b');
    for (const s of syms) {
      const i = document.createElement('i');
      i.style.backgroundImage = `url(${iconURL(s)})`;
      icons.appendChild(i);
    }
    const text = document.createElement('em');
    text.textContent = label;
    inner.append(icons, text);
    el.appendChild(inner);
    this.addPop(el, pos, 1.4);
  }

  clearPops() {
    for (const p of this.pops) p.el.remove();
    this.pops = [];
  }

  update(dt, camera, game) {
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      if (p.t > p.life) {
        p.el.remove();
        this.pops.splice(i, 1);
        continue;
      }
      const s = this.project(p.pos, camera);
      p.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }
    this.updateMomentum(game);
    this.updateButtons(game);
  }

  updateButtons(game) {
    const p = game.controlled;
    if (!p) return;
    let ctx;
    if (game.slot.isOpen) {
      const counting = !!game.slot.seq;
      ctx = `s|${counting ? 'FASTER' : game.slot.opts.mode === 'jinx' ? 'JINX' : 'STOP'}`;
    } else if (p.hasBall) {
      const dunk = distToHoop(p.pos.x, p.pos.z) < PLAYER.dunkRange;
      const blocked = game.needsClear && game.offense === p.team;
      ctx = `o|${dunk ? 'DUNK' : 'SHOOT'}|${blocked ? 1 : 0}|${game.size > 1 ? 1 : 0}`;
    } else {
      // B swipes at a dribbler in reach; anywhere else it dashes.
      ctx = `d|${game.cue.block ? 'BLOCK!' : 'JUMP'}|0|0|${game.cue.canSteal ? 'STEAL' : 'DASH'}`;
    }
    // Glows: STEAL when the ring is green, BLOCK when a shot is going up
    // next to you, JUMP under a high loose ball. B shows its cooldown.
    const def = ctx[0] === 'd';
    const stealing = def && game.cue.canSteal;
    this.btn.a.classList.toggle('hot', def && (game.cue.block || game.cue.jump));
    this.btn.b.classList.toggle('hot', def && game.cue.steal);
    const cool = !def ? 0 : stealing ? p.cool.steal / DEFENSE.stealCool : p.cool.dash / PLAYER.dashCool;
    this.btn.b.style.setProperty('--cool', cool.toFixed(2));
    this.btn.b.classList.toggle('cooling', cool > 0.02);
    if (ctx === this.lastCtx) return;
    this.lastCtx = ctx;
    const [side, aLabel, blocked, pass, bLabel] = ctx.split('|');
    const slot = side === 's';
    const offense = side === 'o';
    this.btn.a.querySelector('span').textContent = aLabel;
    this.btn.a.classList.toggle('dim', blocked === '1');
    this.btn.a.classList.toggle('def', side === 'd');
    this.btn.a.classList.toggle('reeling', slot);
    this.btn.b.querySelector('span').textContent = offense ? 'JUKE' : bLabel || 'STEAL';
    this.btn.b.classList.toggle('def', !offense);
    this.btn.b.hidden = slot;
    this.btn.c.hidden = !(offense && pass === '1');
    if (this.hint) {
      // Each key comes with its gamepad button; CSS shows whichever you used last.
      const A = key('Space', 'A');
      const B = key('Shift', 'X');
      if (slot) {
        const what = { JINX: 'stop their last reel on a dud', STOP: 'stop the next reel', FASTER: 'speed up the count' }[aLabel];
        this.hint.innerHTML = `${A} ${what}`;
      }
      else if (offense) {
        const shoot = aLabel === 'DUNK' ? `${A} dunk` : `${A} shoot (spin the reels)`;
        this.hint.innerHTML = `${shoot} · ${B} juke${pass === '1' ? ` · ${key('E', 'B')} pass` : ''}`;
      } else {
        const b = bLabel === 'STEAL' ? 'steal (when the ring is green)' : 'dash';
        this.hint.innerHTML = `${A} ${aLabel === 'JUMP' ? 'jump' : 'block'} · ${B} ${b}`;
      }
    }
  }
}
