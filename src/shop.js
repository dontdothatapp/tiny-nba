import { rollCharms, rollFruit } from './charms.js';
import { iconURL } from './icons.js';
import { faceTexture } from './animals.js';

const $ = (s) => document.querySelector(s);
const RARITY = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare' };
const LINES = [
  'Timeout! Bells burning a hole in your pocket?',
  'Back so soon? I saved the shiny ones for you.',
  'Psst. The defence is getting tougher out there.',
  'Fresh charms, fresh fruit, fair prices. Mostly fair.',
];
const sellPrice = (def) => Math.max(1, Math.floor(def.price / 2));
const bellIcon = () => `<i class="bell-ico" style="background-image:url(${iconURL('bell')})"></i>`;

// Biscuit the bear runs the timeout shop: charms, fruit, rerolls and selling.
export class Shop {
  constructor(audio) {
    this.audio = audio;
    this.el = $('#shop');
    this.list = $('#shop-list');
    this.owned = $('#shop-owned');
    $('#keeper-face').src = faceTexture('bear', 'happy', '#d9a066').image.toDataURL();
    $('#shop-done').addEventListener('click', () => this.close());
    $('#shop-reroll').addEventListener('click', () => this.reroll());
    window.addEventListener('keydown', (e) => {
      if (!this.el.hidden && e.code === 'Escape' && this.kind === 'shop') this.close();
    });
  }

  open({ game, kind, cpuPicks, onClose }) {
    this.game = game;
    this.team = game.teams[game.humanTeam];
    this.kind = kind;
    this.onClose = onClose;
    this.rerolls = 0;
    this.selected = null;
    const owned = this.team.charms.map((c) => c.def.id);
    if (kind === 'draft') {
      this.items = rollCharms(3, owned, Math.random).map((def) => ({ type: 'charm', def }));
      this.say('Welcome to the island! Pick a charm to start. On the house.');
      $('#shop-round').textContent = 'Starter charm';
    } else {
      this.items = [...rollCharms(3, owned).map((def) => ({ type: 'charm', def })), ...rollFruit(2).map((def) => ({ type: 'fruit', def }))];
      this.say(LINES[(game.round - 1) % LINES.length]);
      $('#shop-round').textContent = `Round ${game.round + 1} · Targets +${game.round * 10}%`;
    }
    const cpu = cpuPicks.length ? `CPU picked ${cpuPicks.join(' and ')}.` : '';
    $('#shop-cpu').textContent = cpu;
    $('#shop-reroll').hidden = kind === 'draft';
    $('#shop-done').hidden = kind === 'draft';
    this.el.hidden = false;
    this.render();
  }

  say(text) {
    $('#shop-say').textContent = text;
    this.audio.babble(text, 380);
  }

  close() {
    this.el.hidden = true;
    this.audio.click();
    this.onClose?.();
  }

  rerollCost() {
    return 1 + this.rerolls;
  }

  reroll() {
    const cost = this.rerollCost();
    if (this.team.bells < cost) return this.audio.deny();
    this.team.bells -= cost;
    this.rerolls++;
    const owned = this.team.charms.map((c) => c.def.id);
    const fruit = this.items.filter((i) => i.type === 'fruit');
    this.items = [...rollCharms(3, owned).map((def) => ({ type: 'charm', def })), ...fruit];
    this.audio.reelStop();
    this.render();
  }

  buy(item) {
    const t = this.team;
    const free = this.kind === 'draft';
    if (item.sold) return;
    if (!free && t.bells < item.def.price) return this.audio.deny();
    if (item.type === 'charm') {
      if (t.charms.length >= t.slots) return this.audio.deny();
      t.charms.push({ def: item.def, state: {} });
    } else if (item.def.hand) {
      t.levels[item.def.hand]++;
    } else if (item.def.slot) {
      t.slots = Math.min(7, t.slots + 1);
    }
    if (!free) t.bells -= item.def.price;
    item.sold = true;
    this.audio.coin();
    this.audio.slotWin();
    this.say(free ? `${item.def.name}! Good eye. Now go get 'em.` : `${item.def.name}, coming right up!`);
    if (free) {
      this.render();
      setTimeout(() => this.close(), 650);
      return;
    }
    this.render();
  }

  sell(i) {
    const c = this.team.charms[i];
    if (!c) return;
    this.team.bells += sellPrice(c.def);
    this.team.charms.splice(i, 1);
    this.selected = null;
    this.audio.coin();
    this.say(`I'll take good care of ${c.def.name}.`);
    this.render();
  }

  render() {
    const t = this.team;
    const free = this.kind === 'draft';
    $('#shop-bells').textContent = t.bells;
    $('#shop-reroll').innerHTML = `Reroll · ${this.rerollCost()} ${bellIcon()}`;
    $('#shop-reroll').disabled = t.bells < this.rerollCost();
    this.list.innerHTML = '';
    for (const item of this.items) {
      const d = item.def;
      const li = document.createElement('li');
      li.className = `item ${item.type === 'charm' ? `r-${d.rarity}` : 'r-fruit'}${item.sold ? ' sold' : ''}`;
      const tag = item.type === 'charm' ? RARITY[d.rarity] : d.hand ? 'Fruit · level up' : 'Fruit';
      li.innerHTML = `<i class="ico" style="background-image:url(${iconURL(d.icon)})"></i>
        <div class="txt"><b>${d.name}</b><span class="rar">${tag}</span><p>${d.text}</p></div>`;
      const btn = document.createElement('button');
      btn.className = 'buy';
      const full = item.type === 'charm' && t.charms.length >= t.slots;
      if (item.sold) btn.textContent = free ? 'Taken' : 'Sold';
      else if (full) btn.textContent = 'Full';
      else btn.innerHTML = free ? 'Take' : `${d.price} ${bellIcon()}`;
      btn.disabled = item.sold || full || (!free && t.bells < d.price);
      btn.addEventListener('click', () => this.buy(item));
      li.appendChild(btn);
      this.list.appendChild(li);
    }
    // Your charms: tap one to sell it.
    $('#shop-slots').textContent = `Your charms ${t.charms.length}/${t.slots}`;
    this.owned.innerHTML = '';
    t.charms.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = `charm-tile r-${c.def.rarity}${this.selected === i ? ' sel' : ''}`;
      b.style.backgroundImage = `url(${iconURL(c.def.icon)})`;
      b.setAttribute('aria-label', c.def.name);
      b.addEventListener('click', () => {
        this.selected = this.selected === i ? null : i;
        this.render();
      });
      this.owned.appendChild(b);
    });
    const tip = $('#shop-tip');
    tip.innerHTML = '';
    if (this.selected !== null && t.charms[this.selected]) {
      const c = t.charms[this.selected];
      const status = c.def.status ? ` (${c.def.status(c.state)})` : '';
      tip.innerHTML = `<b>${c.def.name}</b>${status}: ${c.def.text}. `;
      if (!free) {
        const sell = document.createElement('button');
        sell.className = 'ghost sell';
        sell.innerHTML = `Sell · ${sellPrice(c.def)} ${bellIcon()}`;
        sell.addEventListener('click', () => this.sell(this.selected));
        tip.appendChild(sell);
      }
    } else if (t.charms.length) {
      tip.textContent = free ? '' : 'Tap one of your charms to see it or sell it.';
    }
    const lv = t.levels;
    const lvls = Object.entries(lv)
      .filter(([, n]) => n > 1)
      .map(([h, n]) => `${h === 'high' ? 'High Roll' : h[0].toUpperCase() + h.slice(1)} LV${n}`);
    $('#shop-levels').textContent = lvls.length ? `Hands: ${lvls.join(' · ')}` : '';
  }
}
