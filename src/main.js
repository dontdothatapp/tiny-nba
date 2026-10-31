import * as THREE from 'three';
import { buildCourt } from './court.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { FX } from './fx.js';
import { SlotMachine } from './slots.js';
import { iconURL } from './icons.js';
import { LevelUp, heldHTML } from './levelup.js';
import { DIFFICULTY, MODES, HEIGHTS } from './config.js';
import { setupRenderer } from './lighting.js';
import { SPECIES_NAMES } from './animals.js';
import { TeamPicker, furOf } from './picker.js';

const $ = (s) => document.querySelector(s);
const STORE_KEY = 'tiny-hoops-settings';
// Your team is kept for each mode: the first animal is the one you start with.
const DEFAULTS = { mode: '1v1', difficulty: 'pro', target: 11, team1v1: ['dog'], team3v3: ['cat', 'duck', 'bear'] };
const teamKey = (mode) => `team${mode}`;

// A saved team: animals the game knows, none twice, as many as the mode
// needs (topped up from the defaults).
function validTeam(list, mode) {
  const size = MODES[mode].size;
  const team = (Array.isArray(list) ? list : []).filter((n, i, all) => SPECIES_NAMES.includes(n) && all.indexOf(n) === i).slice(0, size);
  for (const n of [...DEFAULTS[teamKey(mode)], ...SPECIES_NAMES]) if (team.length < size && !team.includes(n)) team.push(n);
  return team;
}

function loadSettings() {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') };
    if (!MODES[s.mode]) s.mode = DEFAULTS.mode;
    if (!DIFFICULTY[s.difficulty]) s.difficulty = DEFAULTS.difficulty;
    for (const mode in MODES) s[teamKey(mode)] = validTeam(s[teamKey(mode)], mode);
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* storage blocked */
  }
}

async function fontsReady() {
  if (!document.fonts) return;
  try {
    await Promise.race([document.fonts.load('64px "Lilita One"'), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* fall back to system fonts */
  }
}

async function boot() {
  await fontsReady();
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  setupRenderer(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 140);
  const rig = new CameraRig(camera);
  const court = buildCourt(scene, renderer);
  const ui = new UI();
  const audio = new Sound();
  const fx = new FX(scene);
  const slot = new SlotMachine($('#app'), audio);
  const game = new Game({ scene, court, ui, audio, rig, fx, slot });
  const levelUp = new LevelUp(audio);
  // A level-up pauses the game for a pick at the next dead ball.
  game.onLevelUp = ({ level, offers, cpuPicks, team, done }) => {
    show('levelup');
    levelUp.open({
      level,
      offers,
      cpuPicks,
      team,
      onPick: (offer) => {
        show('play');
        done(offer);
      },
    });
  };
  const settings = loadSettings();
  document.querySelectorAll('.sym').forEach((el) => (el.style.backgroundImage = `url(${iconURL(el.dataset.sym)})`));
  let screen = 'menu';
  const input = new Input({ onPause: () => togglePause(), onPad: (action) => padAction(action) });
  document.body.classList.toggle('touch', input.touchMode);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    rig.resize(w, h);
    ui.resize(w, h);
    document.body.classList.toggle('portrait', w / h < 0.85);
  }
  window.addEventListener('resize', resize);
  resize();

  // The Team row and its picker (portraits are drawn now, once).
  const picker = new TeamPicker({
    renderer,
    audio,
    onChange: (team) => {
      settings[teamKey(settings.mode)] = team;
      saveSettings(settings);
    },
  });
  picker.show(settings[teamKey(settings.mode)]);

  function bindSeg(id, key, parse = (v) => v) {
    const buttons = $(id).querySelectorAll('button');
    const sync = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(String(settings[key]) === b.dataset.v)));
    buttons.forEach((b) =>
      b.addEventListener('click', () => {
        settings[key] = parse(b.dataset.v);
        saveSettings(settings);
        sync();
        audio.unlock();
        audio.click();
        if (key === 'mode') picker.show(settings[teamKey(settings.mode)]);
        if (key === 'mode' && screen === 'menu') startDemo();
      }),
    );
    sync();
  }
  bindSeg('#opt-mode', 'mode');
  bindSeg('#opt-level', 'difficulty');
  bindSeg('#opt-target', 'target', Number);

  function syncSound() {
    document.querySelectorAll('.sound-toggle').forEach((b) => {
      b.setAttribute('aria-pressed', String(!audio.muted));
      b.querySelector('span').textContent = audio.muted ? 'Sound off' : 'Sound on';
    });
    document.querySelectorAll('.music-toggle').forEach((b) => {
      b.setAttribute('aria-pressed', String(audio.musicOn));
      b.querySelector('span').textContent = audio.musicOn ? 'Music on' : 'Music off';
    });
  }
  document.querySelectorAll('.sound-toggle').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      audio.setMuted(!audio.muted);
      syncSound();
      audio.click();
    }),
  );
  document.querySelectorAll('.music-toggle').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      audio.setMusic(!audio.musicOn);
      syncSound();
      audio.click();
    }),
  );
  syncSound();
  // Browsers only allow sound after a tap or key press, and iOS is picky about
  // which events count, so try on all of them until audio is running.
  const wake = () => {
    if (audio.asleep) audio.unlock();
  };
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(type, wake, { capture: true, passive: true });
  }
  // Open the game with #sound on the end of the address to see what the
  // sound is doing (handy on a phone, where there are no dev tools), or with
  // #pad to see every controller the browser has found.
  const status = { '#sound': () => audio.status(), '#pad': () => input.padStatus() }[location.hash];
  if (status) {
    const el = document.createElement('div');
    el.id = 'debug-status';
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.7);color:#fff;font:12px/1.3 ui-monospace,monospace;white-space:pre;pointer-events:none';
    document.body.appendChild(el);
    setInterval(() => (el.textContent = status()), 100);
  }

  // A gamepad drives the menus by moving focus: the stick or d-pad goes to
  // the nearest button that way, A presses it, B backs out, and Start plays,
  // resumes or rematches.
  const FIRST = { menu: '#btn-play', pause: '#btn-resume', over: '#btn-again', levelup: '.lvl-card' };
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  let shownAt = 0;

  function padAction(action) {
    if (screen === 'play') {
      if (action === 'start') togglePause();
      return;
    }
    const root = $(`#${screen}`);
    if (action === 'start') {
      if (screen === 'pause') togglePause();
      else if (screen !== 'levelup') $(FIRST[screen]).click();
      return;
    }
    if (action === 'back') {
      if (screen === 'pause') togglePause();
      else if (screen === 'over') $('#btn-menu').click();
      else if (screen === 'menu' && picker.isOpen) picker.close();
      else if (screen === 'menu' && $('#how').open) {
        $('#how').open = false;
        $('#how summary').focus();
      }
      return;
    }
    const items = [...root.querySelectorAll('button, summary')].filter((el) => el.getClientRects().length && !el.disabled);
    const cur = items.includes(document.activeElement) ? document.activeElement : null;
    // The first press on a screen just shows where you are. The open picker
    // starts on the animal that slot has.
    if (!cur) {
      root.querySelector(screen === 'menu' && picker.isOpen ? '.pick-card[aria-pressed="true"]' : FIRST[screen])?.focus();
      return;
    }
    if (action === 'ok') {
      // Not straight away, so A mashed at the final buzzer can't skip the score.
      if (performance.now() - shownAt > 400) cur.click();
      return;
    }
    const centre = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const [dx, dy] = DIRS[action];
    const from = centre(cur);
    let best = null;
    let bestScore = Infinity;
    for (const el of items) {
      const to = centre(el);
      const along = (to.x - from.x) * dx + (to.y - from.y) * dy;
      const across = Math.abs((to.x - from.x) * dy - (to.y - from.y) * dx);
      const score = along + across * 2;
      if (along > 4 && score < bestScore) [best, bestScore] = [el, score];
    }
    best?.focus();
  }

  function show(name) {
    screen = name;
    shownAt = performance.now();
    $('#menu').hidden = name !== 'menu';
    $('#pause').hidden = name !== 'pause';
    $('#over').hidden = name !== 'over';
    $('#levelup').hidden = name !== 'levelup';
    $('#hud').hidden = !(name === 'play' || name === 'pause' || name === 'over' || name === 'levelup');
    $('#controls').hidden = name !== 'play';
    input.enabled = name === 'play';
    rig.menu = name === 'menu';
    audio.setDucked(name !== 'play');
    if (name !== 'play') input.reset();
    // The level-up focuses its own first card once the cards are in.
    if (input.padMode && name !== 'play' && name !== 'levelup') $(FIRST[name])?.focus({ preventScroll: true });
  }

  function startDemo() {
    ui.clearPops();
    game.paused = false;
    game.start({ mode: settings.mode, difficulty: 'pro', target: 21, demo: true });
  }

  function startGame() {
    audio.unlock();
    picker.close(false);
    document.activeElement?.blur?.();
    ui.clearPops();
    game.paused = false;
    show('play');
    audio.whistle();
    audio.call('TIP OFF');
    const roster = settings[teamKey(settings.mode)].map((species) => ({ species, fur: furOf(species) }));
    game.start({ mode: settings.mode, difficulty: settings.difficulty, target: settings.target, demo: false, roster });
  }

  function togglePause() {
    if (screen === 'play') {
      game.paused = true;
      $('#pause-bonuses').innerHTML = heldHTML(game.teams[game.humanTeam]?.charms);
      show('pause');
    } else if (screen === 'pause') {
      game.paused = false;
      show('play');
    }
  }

  function toMenu() {
    show('menu');
    startDemo();
  }

  game.onOver = (winner, teams) => {
    if (game.demo) {
      setTimeout(() => screen === 'menu' && startDemo(), 800);
      return;
    }
    const won = winner === 0;
    $('#over-title').textContent = won ? 'YOU WIN' : 'CPU WINS';
    $('#over').classList.toggle('lost', !won);
    $('#over-eyebrow').textContent = `Final · ${MODES[game.mode].label} · ${game.diff.label}`;
    $('#final0').textContent = teams[0].score;
    $('#final1').textContent = teams[1].score;
    const s0 = teams[0].stats;
    const s1 = teams[1].stats;
    const pct = (m, a) => (a ? `${m}/${a}` : '0/0');
    const rows = [
      ['Field goals', pct(s0.fgm, s0.fga), pct(s1.fgm, s1.fga)],
      ['2-pointers', pct(s0.twoM, s0.twoA), pct(s1.twoM, s1.twoA)],
      ['Dunks', s0.dunks, s1.dunks],
      ['Jinxes', s0.jinxes, s1.jinxes],
      ['Blocks', s0.blocks, s1.blocks],
      ['Steals', s0.steals, s1.steals],
      ['Ankle-breakers', s0.ankles, s1.ankles],
    ];
    $('#stats-body').innerHTML = rows.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
    setTimeout(() => {
      if (game.phase === 'over' && !game.demo) show('over');
    }, 900);
  };

  $('#btn-play').addEventListener('click', startGame);
  $('#btn-pause').addEventListener('click', togglePause);
  $('#btn-resume').addEventListener('click', togglePause);
  $('#btn-restart').addEventListener('click', startGame);
  $('#btn-quit').addEventListener('click', toMenu);
  $('#btn-again').addEventListener('click', startGame);
  $('#btn-menu').addEventListener('click', toMenu);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') togglePause();
  });

  show('menu');
  startDemo();
  document.body.classList.add('ready');

  // Fixed-step simulation, render every frame. The world can run slower
  // than real time (reels, hit-stops); the reels and camera never do.
  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    input.poll();
    const ts = game.timeScale(dt);
    if (!game.paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 6) {
        game.update(STEP * ts, input);
        input.consumeEdges();
        acc -= STEP;
        n++;
      }
      if (n === 6) acc = 0;
      if (slot.isOpen && game.slotShooter) {
        const sh = game.slotShooter;
        const head = ui.project({ x: sh.pos.x, y: sh.y + HEIGHTS.head, z: sh.pos.z }, camera);
        const foot = ui.project({ x: sh.pos.x, y: 0, z: sh.pos.z }, camera);
        const avoid = input.touchMode ? $('#buttons').getBoundingClientRect() : null;
        slot.update(dt, { x: head.x, headY: head.y, footY: foot.y }, window.innerWidth, window.innerHeight, rig.portrait, avoid);
      }
    }
    const simDt = dt * ts;
    game.render(simDt);
    rig.update(dt, game.cameraFocus(), now / 1000, game.cameraHoop(), game.full);
    court.update(now / 1000, simDt, { camera, look: rig.look, realDt: dt });
    ui.update(game.paused ? 0 : dt, camera, game);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  // Exposed for automated smoke tests.
  window.__tinyHoops = { game, startGame, settings, show, input, renderer };
}

boot();
