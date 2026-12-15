/**
 * UPGRADE PANEL (placeholder look)
 *
 * One tab per area of the airport (Website, Check-in, Security, Waiting,
 * Gate, Plane) plus General. Each tab lists that area's upgrades with a Buy
 * button. Upgrades that aren't unlocked yet show what they need, so you can
 * see what's coming. A tab with nothing unlocked yet shows a lock.
 *
 * The real upgrade screens (tap an area of the airport to open its tab,
 * plus the skill tree and lab) are being designed separately; this is
 * enough to play the playtest.
 *
 * Also holds two view buttons: see the whole airport, or zoom to the plane.
 */
import './upgradePanel.css';
import { AREA_NAMES, upgradeById, upgrades, type Area, type UpgradeDef, type Unit } from '../data/upgrades';
import { buy, canBuy, isUnlocked, levelOf, missingRequirement } from '../game/shop';
import type { GameState } from '../game/state';
import { computeStats } from '../game/stats';

/** Show a stat the way a player reads it. */
export function formatStat(unit: Unit, v: number): string {
  switch (unit) {
    case 'percent':
      return Math.round(v * 100) + '%';
    case 'money':
      return '$' + (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(2));
    case 'count':
      return v.toFixed(0);
    case 'seconds':
      return v.toFixed(2) + 's';
    case 'speed':
      return v.toFixed(2) + ' rows/s';
    case 'mult':
      return '×' + v.toFixed(2);
    case 'oneIn':
      return '1 in ' + (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1));
    case 'perMinute':
      // The stat is seconds between arrivals; players read it as people a minute.
      return (60 / v).toFixed(1) + ' a minute';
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

  let tab: Area = 'checkin';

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
    panel.append(h, tabs(state));

    const list = upgrades.filter((u) => u.area === tab);
    // Unlocked first, then the locked ones as a look at what's coming.
    const open = list.filter((u) => isUnlocked(state, u));
    const locked = list.filter((u) => !isUnlocked(state, u));
    for (const def of open) panel.append(card(state, def));
    if (locked.length > 0) {
      const head = document.createElement('div');
      head.className = 'up-area';
      head.textContent = open.length > 0 ? 'Still locked' : 'Nothing open here yet';
      panel.append(head);
      for (const def of locked) panel.append(lockedCard(state, def));
    }
    panel.scrollTop = scroll;
  }

  function tabs(state: GameState): HTMLElement {
    const row = document.createElement('div');
    row.className = 'up-tabs';
    for (const area of Object.keys(AREA_NAMES) as Area[]) {
      const list = upgrades.filter((u) => u.area === area);
      if (list.length === 0) continue;
      const anyOpen = list.some((u) => isUnlocked(state, u));
      const canAfford = list.some((u) => canBuy(state, u.id).ok);
      const b = document.createElement('button');
      b.textContent = (anyOpen ? '' : '🔒 ') + AREA_NAMES[area];
      if (area === tab) b.classList.add('on');
      if (!anyOpen) b.classList.add('locked');
      if (canAfford) b.classList.add('ready'); // a dot: something here you can buy now
      b.addEventListener('click', () => {
        tab = area;
        panel.scrollTop = 0;
        render();
      });
      row.append(b);
    }
    return row;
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
    else btn.textContent = '$' + check.cost.toLocaleString('en-US');
    btn.disabled = !check.ok;
    btn.addEventListener('click', () => {
      if (buy(holder.state, def.id)) render();
    });

    div.append(title, desc, value, btn);
    return div;
  }

  function lockedCard(state: GameState, def: UpgradeDef): HTMLElement {
    const need = missingRequirement(state, def)!;
    const div = document.createElement('div');
    div.className = 'up-card up-lockedcard';
    const title = document.createElement('div');
    title.className = 'up-title';
    title.textContent = '🔒 ' + def.name;
    const value = document.createElement('div');
    value.className = 'up-desc';
    const needName = upgradeById(need.id)?.name ?? need.id;
    value.textContent = `Unlocks at ${needName} level ${need.level} (now ${state.levels[need.id] ?? 0})`;
    div.append(title, value);
    return div;
  }
}
