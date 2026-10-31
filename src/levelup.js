import { iconURL } from './icons.js';
import { offerOdds } from './scoring.js';

const $ = (s) => document.querySelector(s);
const pc = (x) => `${Math.round(x * 100)}%`;

// What a card says it's worth: a chance on a typical shot without and with
// it (LV 1 and LV 2 for a power-up), or a plain note when the shot maths
// can't see it.
function oddsHTML(o, team) {
  const r = offerOdds(o, team);
  if (!r) return o.def.note ? `<span class="odds note">${o.def.note}</span>` : '';
  let shot = r.shot;
  if (r.points) shot = `Bonus point, ${shot.toLowerCase()}`;
  else if (o.def.odds.behind) shot += ' while behind';
  else if (o.def.odds.makes) shot += ` after ${r.makes} basket${r.makes > 1 ? 's' : ''}`;
  const [was, will] = o.upgrade ? ['LV 1', 'LV 2'] : ['now', 'with it'];
  const up = Math.round(r.after * 100) > Math.round(r.before * 100) ? ' gain' : '';
  // Never break "1-pointer" at its hyphen.
  shot = shot.replace(/\d-pointer/g, '<span class="nw">$&</span>');
  return `<span class="odds"><small>${shot}</small><span class="nums"><span class="pc"><em>${pc(r.before)}</em><small>${was}</small></span><i>→</i><span class="pc after${up}"><em>${pc(r.after)}</em><small>${will}</small></span></span></span>`;
}

// The bonuses you hold and what each does at its level, for the pause screen.
export function heldHTML(charms = []) {
  if (!charms.length) return '';
  const rows = charms.map((c) => {
    const kind = c.def.kind ? ` <span class="kind k-${c.def.kind.toLowerCase()}">${c.def.kind}</span>` : '';
    return `<li><i class="ico" style="background-image:url(${iconURL(c.def.icon)})"></i><span><b>${c.def.name} <small>LV ${c.level}</small></b>${kind}<br>${c.def.text?.(c.level) ?? ''}</span></li>`;
  });
  return `<p>Your bonuses</p><ul>${rows.join('')}</ul>`;
}

// The level-up pick: three bonus cards, tap one and play on. Number keys
// 1-3 pick too, and arrow keys move between the cards.
export class LevelUp {
  constructor(audio) {
    this.audio = audio;
    this.el = $('#levelup');
    this.cards = $('#lvl-cards');
    this.open_ = false;
    window.addEventListener('keydown', (e) => {
      if (!this.open_) return;
      const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
      if (n !== undefined && this.buttons[n]) {
        e.preventDefault();
        this.pick(n);
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const i = this.buttons.indexOf(document.activeElement);
        const step = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1;
        this.buttons[(i + step + this.buttons.length) % this.buttons.length]?.focus();
      }
    });
  }

  // { level, offers: [{ def, level, upgrade }], cpuPicks,
  //   team: { charms, slip, behind, makes } (to rate the offers), onPick(offer) }
  open({ level, offers, cpuPicks, team, onPick }) {
    this.offers = offers;
    this.onPick = onPick;
    this.open_ = true;
    this.openedAt = performance.now();
    $('#lvl-level').textContent = `Level ${level}`;
    this.cards.innerHTML = '';
    this.buttons = offers.map((o, i) => {
      const b = document.createElement('button');
      b.className = `lvl-card${o.upgrade ? ' up' : ''}`;
      b.style.setProperty('--i', i);
      const kind = o.def.kind ? `<span class="kind k-${o.def.kind.toLowerCase()}">${o.def.kind}</span>` : '';
      b.innerHTML = `<i class="ico" style="background-image:url(${iconURL(o.def.icon)})"></i>
        <span class="txt"><span class="tags"><span class="tag">${o.upgrade ? 'Power up · LV 2' : 'New'}</span>${kind}</span><b>${o.def.name}</b><span class="what">${o.def.text(o.level)}</span>${oddsHTML(o, team)}</span>
        <kbd class="key">${i + 1}</kbd>`;
      b.addEventListener('click', () => this.pick(i));
      this.cards.appendChild(b);
      return b;
    });
    const cpu = cpuPicks.map((o) => `${o.def.name}${o.upgrade ? ' LV 2' : ''}`);
    $('#lvl-cpu').textContent = cpu.length ? `CPU levelled up too: ${cpu.join(', ')}` : '';
    this.el.hidden = false;
    this.audio.levelUp();
    // Focus for keyboard players, after the cards have popped in (not on
    // touch screens, where it would look like a pick was already made).
    if (!document.body.classList.contains('touch')) setTimeout(() => this.open_ && this.buttons[0]?.focus({ preventScroll: true }), 350);
  }

  pick(i) {
    // Ignore taps in the first moment, so a button still held from the last
    // play can't pick by accident.
    if (!this.open_ || performance.now() - this.openedAt < 450) return;
    const offer = this.offers[i];
    this.open_ = false;
    this.buttons.forEach((b, k) => b.classList.add(k === i ? 'picked' : 'gone'));
    this.audio.coin();
    this.audio.slotWin();
    setTimeout(() => {
      this.el.hidden = true;
      this.onPick(offer);
    }, 420);
  }
}
