import * as THREE from 'three';
import {
  PLAYER,
  HEIGHTS,
  METER_PERFECT,
  METER_PERFECT_WINDOW,
  METER_GOOD_WINDOW,
  METER_AUTO_RELEASE,
  distToHoop,
} from './config.js';

const $ = (s) => document.querySelector(s);
const v = new THREE.Vector3();

export class UI {
  constructor() {
    this.world = $('#world');
    this.meter = $('#meter');
    this.meterFillEl = this.meter.querySelector('.m-fill');
    this.meterGood = this.meter.querySelector('.m-good');
    this.meterPerfect = this.meter.querySelector('.m-perfect');
    this.bannerEl = $('#banner');
    this.bannerTitle = this.bannerEl.querySelector('.b-title');
    this.bannerSub = this.bannerEl.querySelector('.b-sub');
    this.scoreEls = [$('#score0'), $('#score1')];
    this.nameEls = [$('#name0'), $('#name1')];
    this.possEls = [$('#poss0'), $('#poss1')];
    this.clockEl = $('#clock');
    this.targetEl = $('#target');
    this.clearTag = $('#clear-tag');
    this.btn = { a: $('#btn-a'), b: $('#btn-b'), c: $('#btn-c') };
    this.hint = $('#keys-hint');
    this.pops = [];
    this.meterOn = false;
    this.meterHold = 0;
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

  setTeams(teams, demo) {
    teams.forEach((t, i) => {
      this.nameEls[i].textContent = demo ? (i === 0 ? 'SUN' : 'ROSE') : t.colors.name;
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

  banner(title, sub = '', ms = 1000) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.bannerSub.hidden = !sub;
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
    this.bannerTimer = ms / 1000;
  }

  popup(text, pos, cls = '') {
    const el = document.createElement('div');
    el.className = `pop ${cls}`;
    const inner = document.createElement('span');
    inner.textContent = text;
    el.appendChild(inner);
    this.world.appendChild(el);
    this.pops.push({ el, pos: pos.clone(), t: 0, life: 1.15 });
  }

  clearPops() {
    for (const p of this.pops) p.el.remove();
    this.pops = [];
    this.meter.classList.remove('show');
    this.meterOn = false;
  }

  meterStart(windowScale) {
    const toPct = (f) => `${(f / METER_AUTO_RELEASE) * 100}%`;
    const g = METER_GOOD_WINDOW * windowScale;
    const p = METER_PERFECT_WINDOW * windowScale;
    this.meterGood.style.bottom = toPct(METER_PERFECT - g);
    this.meterGood.style.height = toPct(g * 2);
    this.meterPerfect.style.bottom = toPct(METER_PERFECT - p);
    this.meterPerfect.style.height = toPct(p * 2);
    this.meter.className = 'show';
    this.meterOn = true;
    this.meterHold = 0;
    this.meterFill(0);
  }

  meterFill(f) {
    this.meterFillEl.style.height = `${Math.min(1, f / METER_AUTO_RELEASE) * 100}%`;
  }

  meterRelease(quality) {
    this.meter.className = `show q-${quality}`;
    this.meterHold = 0.5;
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
      v.copy(p.pos).project(camera);
      const x = ((v.x + 1) / 2) * this.w;
      const y = ((1 - v.y) / 2) * this.h;
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }

    const c = game.controlled;
    if (this.meterOn && c) {
      if (this.meterHold > 0) {
        this.meterHold -= dt;
        if (this.meterHold <= 0) {
          this.meter.classList.remove('show');
          this.meterOn = false;
        }
      }
      v.set(c.pos.x, c.y + HEIGHTS.head - 0.3, c.pos.z).project(camera);
      const x = ((v.x + 1) / 2) * this.w + 34;
      const y = ((1 - v.y) / 2) * this.h;
      this.meter.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }

    this.updateButtons(game);
  }

  updateButtons(game) {
    const p = game.controlled;
    if (!p) return;
    let ctx;
    if (p.hasBall) {
      const dunk = distToHoop(p.pos.x, p.pos.z) < PLAYER.dunkRange;
      const blocked = game.needsClear && game.offense === p.team;
      ctx = `o|${dunk ? 'DUNK' : 'SHOOT'}|${blocked ? 1 : 0}|${game.size > 1 ? 1 : 0}`;
    } else {
      const b = game.ball;
      const defending = (b.state === 'held' && b.holder.team !== p.team) || (b.state === 'pass' && b.passInfo.team !== p.team);
      ctx = `d|${defending ? 'BLOCK' : 'JUMP'}`;
    }
    if (ctx === this.lastCtx) return;
    this.lastCtx = ctx;
    const [side, aLabel, blocked, pass] = ctx.split('|');
    const offense = side === 'o';
    this.btn.a.querySelector('span').textContent = aLabel;
    this.btn.a.classList.toggle('dim', blocked === '1');
    this.btn.b.querySelector('span').textContent = offense ? 'JUKE' : 'STEAL';
    this.btn.c.hidden = !(offense && pass === '1');
    this.btn.a.classList.toggle('def', !offense);
    this.btn.b.classList.toggle('def', !offense);
    if (this.hint) {
      const shoot = aLabel === 'DUNK' ? '<b>Space</b> dunk' : '<b>Hold Space</b> shoot, let go in the green';
      this.hint.innerHTML = offense
        ? `${shoot} · <b>Shift</b> juke${pass === '1' ? ' · <b>E</b> pass' : ''}`
        : `<b>Space</b> ${aLabel === 'BLOCK' ? 'block' : 'jump'} · <b>Shift</b> steal`;
    }
  }
}
