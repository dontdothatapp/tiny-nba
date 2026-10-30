import { iconURL } from './icons.js';

const $ = (s) => document.querySelector(s);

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

  // { level, offers: [{ def, level, upgrade }], cpuPicks, onPick(offer) }
  open({ level, offers, cpuPicks, onPick }) {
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
      b.innerHTML = `<i class="ico" style="background-image:url(${iconURL(o.def.icon)})"></i>
        <span class="txt"><span class="tag">${o.upgrade ? 'Power up · LV 2' : 'New'}</span><b>${o.def.name}</b><span class="what">${o.def.text(o.level)}</span></span>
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
