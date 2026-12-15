/**
 * UPGRADE LIST (placeholder)
 *
 * A plain list of every upgrade, grouped by area of the airport, with a
 * Buy button. The real upgrade screens (tap an area of the airport to see
 * its tabs, plus the skill tree and lab) are being designed separately;
 * this is just enough to play the first playtest.
 *
 * Also holds two view buttons: see the whole airport, or zoom to the plane.
 */
import './upgradePanel.css';
import { upgrades, type Area, type UpgradeDef, type Unit } from '../data/upgrades';
import { buy, canBuy, levelOf } from '../game/shop';
import type { GameState } from '../game/state';
import { computeStats } from '../game/stats';

const AREA_NAMES: Record<Area, string> = {
  website: 'Website',
  checkin: 'Check-in',
  security: 'Security',
  waiting: 'Waiting area',
  gate: 'Gate',
  plane: 'Plane',
  passengers: 'Passengers',
};

/** Show a stat the way a player reads it. */
export function formatStat(unit: Unit, v: number): string {
  switch (unit) {
    case 'percent':
      return Math.round(v * 100) + '%';
    case 'money':
      return '$' + v.toFixed(0);
    case 'count':
      return v.toFixed(0);
    case 'seconds':
      return v.toFixed(1) + 's';
    case 'speed':
      return v.toFixed(2) + ' rows/s';
    case 'mult':
      return '×' + v.toFixed(1);
    case 'oneIn':
      return '1 in ' + Math.round(v);
    case 'unlock':
      return v >= 1 ? 'on' : 'off';
  }
}

export function createUpgradePanel(holder: { state: GameState }, focus: (on: 'airport' | 'plane') => void): void {
  const bar = document.createElement('div');
  bar.className = 'up-bar';
  const open = document.createElement('button');
  open.textContent = 'Upgrades';
  open.className = 'up-open';
  const airport = document.createElement('button');
  airport.textContent = 'Airport';
  const plane = document.createElement('button');
  plane.textContent = 'Plane';
  bar.append(open, airport, plane);

  const panel = document.createElement('div');
  panel.className = 'up-panel';
  panel.hidden = true;
  document.body.append(bar, panel);

  open.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) render();
  });
  airport.addEventListener('click', () => focus('airport'));
  plane.addEventListener('click', () => focus('plane'));

  // Prices and cash change all the time, so refresh while it's open.
  setInterval(() => {
    if (!panel.hidden) render();
  }, 500);

  function render(): void {
    const state = holder.state;
    const scroll = panel.scrollTop;
    panel.replaceChildren();
    const h = document.createElement('h2');
    h.textContent = 'Upgrades · $' + Math.floor(state.cash).toLocaleString('en-US');
    panel.append(h);

    for (const area of Object.keys(AREA_NAMES) as Area[]) {
      const list = upgrades.filter((u) => u.area === area);
      if (list.length === 0) continue;
      const head = document.createElement('div');
      head.className = 'up-area';
      head.textContent = AREA_NAMES[area];
      panel.append(head);
      for (const def of list) panel.append(card(state, def));
    }
    panel.scrollTop = scroll;
  }

  function card(state: GameState, def: UpgradeDef): HTMLElement {
    const level = levelOf(state, def);
    const stat = def.effects[0].stat;
    const now = computeStats(state)[stat];
    const next = computeStats(state, { ...state.levels, [def.id]: level + 1 })[stat];

    const div = document.createElement('div');
    div.className = 'up-card';
    const title = document.createElement('div');
    title.className = 'up-title';
    title.textContent = `${def.name}  ·  ${level}/${def.maxLevel}`;
    const desc = document.createElement('div');
    desc.className = 'up-desc';
    desc.textContent = def.description;
    const value = document.createElement('div');
    value.className = 'up-value';
    value.textContent =
      level >= def.maxLevel
        ? 'Now ' + formatStat(def.unit, now)
        : `Now ${formatStat(def.unit, now)} → next ${formatStat(def.unit, next)}`;
    if (def.hump && level < def.hump.level) value.textContent += `  ·  level ${def.hump.level}: ${def.hump.label}`;

    const check = canBuy(state, def.id);
    const btn = document.createElement('button');
    if (check.ok) btn.textContent = 'Buy $' + check.cost.toLocaleString('en-US');
    else if (check.reason === 'maxed') btn.textContent = 'Maxed';
    else if (check.reason === 'locked') btn.textContent = 'Needs ' + (upgrades.find((u) => u.id === def.requires?.id)?.name ?? 'another upgrade');
    else btn.textContent = '$' + check.cost.toLocaleString('en-US');
    btn.disabled = !check.ok;
    btn.addEventListener('click', () => {
      if (buy(holder.state, def.id)) render();
    });

    div.append(title, desc, value, btn);
    return div;
  }
}
