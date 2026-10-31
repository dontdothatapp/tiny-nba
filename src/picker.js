import * as THREE from 'three';
import { Player } from './player.js';
import { SPECIES, SPECIES_NAMES, PROFILES, SCORES } from './animals.js';
import { PALETTE } from './config.js';
import { addLights } from './lighting.js';
import { iconURL } from './icons.js';

// Your team on the menu: a slot per player, and a picker with a card per
// animal (a portrait, its name and its Sniper, Dribble and Defend pips).

// The fur your animals wear, in the picker and in the game.
export const furOf = (name) => SPECIES[name].furs[0];

const title = (s) => s[0].toUpperCase() + s.slice(1);

// Five pips per score, filled up to the animal's score.
function bars(name) {
  const rows = SCORES.map(({ key, label }) => {
    const n = PROFILES[name][key];
    const pips = [1, 2, 3, 4, 5].map((i) => `<i${i <= n ? ' class="on"' : ''}></i>`).join('');
    return `<span class="pip-row s-${key}"><span>${label}</span><span class="pips">${pips}</span></span>`;
  });
  return `<span class="pip-rows" aria-hidden="true">${rows.join('')}</span>`;
}

const scoresText = (name) => SCORES.map(({ key, label }) => `${label} ${PROFILES[name][key]}`).join(', ');

// Each animal in your kit, drawn once with the game's renderer and kept as
// an image: the same models and light as on the court.
const SIZE = 192;
const SUN = new THREE.Vector3(-0.24, 0.81, 0.54).normalize();
const RIM = new THREE.Vector3(0.55, 0.45, -0.7).normalize();

export function portraits(renderer) {
  const scene = new THREE.Scene();
  addLights(scene, { sun: SUN, rim: RIM, box: { x: 1.2, y: 2, far: 30 }, mapSize: 512, dist: 12 });
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 40);
  // Room above for the rabbit's ears, at the same size for every animal.
  camera.position.set(0, 1.5, 5.3);
  camera.lookAt(0, 1.02, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  // Drawn in the corner of the game's canvas, which the next frame paints over.
  // A page opened in a hidden tab can have no canvas size yet, so make room.
  const size = renderer.getSize(new THREE.Vector2());
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  const pr = renderer.getPixelRatio();
  const room = SIZE / pr;
  if (size.x < room || size.y < room) renderer.setSize(Math.max(size.x, room), Math.max(size.y, room), false);
  renderer.setClearColor(0x000000, 0);
  renderer.setViewport(0, 0, SIZE / pr, SIZE / pr);
  const out = {};
  for (const name of SPECIES_NAMES) {
    const p = new Player({ team: 0, slot: 0, number: 7, colors: PALETTE.teams[0], species: name, fur: furOf(name) });
    p.facing = -0.45;
    p.setExpression('happy', Infinity);
    for (let i = 0; i < 20; i++) p.animate(1 / 30, i / 30);
    scene.add(p.group);
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, SIZE, SIZE);
    // A soft shadow to stand on.
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(74, 48, 32, 0.3)');
    g.addColorStop(1, 'rgba(74, 48, 32, 0)');
    ctx.save();
    ctx.translate(SIZE / 2, SIZE * 0.9);
    ctx.scale(SIZE * 0.26, SIZE * 0.07);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.drawImage(renderer.domElement, 0, renderer.domElement.height - SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
    out[name] = canvas.toDataURL();
    scene.remove(p.group);
    p.dispose();
  }
  renderer.setSize(size.x, size.y, false);
  renderer.setClearColor(clear, alpha);
  return out;
}

export class TeamPicker {
  constructor({ renderer, audio, onChange }) {
    this.audio = audio;
    this.onChange = onChange;
    this.row = document.querySelector('#opt-team');
    this.el = document.querySelector('#picker');
    this.menu = document.querySelector('#menu .menu-wrap');
    this.grid = document.querySelector('#picker-grid');
    this.faces = portraits(renderer);
    this.team = [];
    this.slot = 0;
    document.querySelector('#picker-key').innerHTML = SCORES.map(({ key, label, what }) => `<li class="s-${key}"><i></i><b>${label}</b> ${what}</li>`).join('');
    this.row.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this.open(+b.dataset.slot);
    });
    this.grid.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this.pick(b.dataset.name);
    });
    document.querySelector('#picker-close').addEventListener('click', () => {
      this.audio.click();
      this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.isOpen) {
        e.preventDefault();
        this.close();
      }
    });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  // Show a team (an animal per slot): one slot in 1 on 1, three in 3 on 3.
  show(team) {
    this.team = [...team];
    const solo = team.length === 1;
    this.row.classList.toggle('solo', solo);
    this.row.innerHTML = this.team
      .map((name, i) => {
        const lead = !solo && i === 0 ? ' (starts with the ball)' : '';
        const label = `${solo ? 'Your player' : `Player ${i + 1}`}${lead}: ${title(name)}, ${scoresText(name)}. Change`;
        return `<button class="mate" data-slot="${i}" aria-label="${label}">
          ${!solo && i === 0 ? `<i class="lead" style="background-image:url(${iconURL('ball')})"></i>` : ''}
          <span class="portrait" style="background-image:url(${this.faces[name]})"></span>
          <span class="mate-name">${title(name)}</span>${solo ? bars(name) : ''}
        </button>`;
      })
      .join('');
  }

  open(slot) {
    this.audio.unlock();
    this.audio.click();
    this.slot = slot;
    const solo = this.team.length === 1;
    document.querySelector('#picker-title').textContent = solo ? 'Your player' : `Player ${slot + 1} of ${this.team.length}`;
    document.querySelector('#picker-sub').textContent = solo ? '' : `${slot === 0 ? 'Starts with the ball. ' : ''}Pick a teammate to swap places.`;
    this.grid.innerHTML = SPECIES_NAMES.map((name) => {
      const at = this.team.indexOf(name);
      const tag = at === slot ? 'Picked' : at >= 0 ? `Player ${at + 1}` : '';
      return `<button class="pick-card" data-name="${name}" aria-pressed="${at === slot}" aria-label="${title(name)}: ${scoresText(name)}${tag ? `. ${tag}` : ''}">
        <span class="portrait" style="background-image:url(${this.faces[name]})"></span>
        <span class="pick-name"><b>${title(name)}</b>${tag ? `<span class="badge">${tag}</span>` : ''}</span>
        ${bars(name)}
      </button>`;
    }).join('');
    this.menu.hidden = true;
    this.el.hidden = false;
    this.el.closest('.screen').scrollTop = 0;
    this.grid.querySelector('[aria-pressed="true"]')?.focus();
  }

  // An animal already in your team swaps places with this slot's.
  pick(name) {
    this.audio.click();
    const team = [...this.team];
    const at = team.indexOf(name);
    if (at >= 0) team[at] = team[this.slot];
    team[this.slot] = name;
    this.show(team);
    this.onChange(team);
    this.close();
  }

  close(focus = true) {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.menu.hidden = false;
    if (focus) this.row.querySelector(`[data-slot="${this.slot}"]`)?.focus();
  }
}
