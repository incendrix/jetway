/**
 * REWARD CARDS: the "Welcome back" card, the daily reward card and
 * milestone notes.
 *
 * Like the upgrade list and dev panel, these are plain HTML on top of the
 * game. They only show what the rules in src/game/away.ts, daily.ts and
 * milestones.ts worked out; they never change numbers themselves, except
 * through those files.
 *
 * Only one card shows at a time, in this order:
 *
 *   Welcome back card ──(close)──▶ daily reward card (if it's ready)
 *
 * Milestone notes slide in at the top on their own and fade after a few
 * seconds.
 */
import './rewardCards.css';
import { rewards } from '../data/rewards';
import { dismissAwayReport } from '../game/away';
import { claimDaily, dailyAvailable, todaysReward } from '../game/daily';
import { milestoneTitle } from '../game/milestones';
import type { AwayReport, MilestoneNews } from '../game/rewardState';
import type { GameState } from '../game/state';

const money = (n: number) => '$' + Math.floor(n).toLocaleString('en-US');
const count = (n: number) => Math.round(n).toLocaleString('en-US');

/** "2 h 5 min", "14 min", "45 s" */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function createRewardCards(holder: { state: GameState }): void {
  const layer = document.createElement('div');
  layer.className = 'rw-layer';
  layer.hidden = true;
  const toasts = document.createElement('div');
  toasts.className = 'rw-toasts';
  document.body.append(layer, toasts);

  /** What the card on screen is, so it isn't rebuilt every check. */
  let showing: 'away' | 'daily' | null = null;
  /** "Later" on the daily card hides it until the page is reloaded. */
  let dailySnoozed = false;

  function close(): void {
    showing = null;
    layer.hidden = true;
    layer.replaceChildren();
  }

  function check(): void {
    const s = holder.state;
    // A reset run in the dev panel swaps the state: drop any card from the old run.
    if (showing === 'away' && !s.away.report) close();

    if (!showing && s.away.report) {
      showing = 'away';
      layer.replaceChildren(awayCard(s.away.report));
      layer.hidden = false;
    } else if (!showing && !dailySnoozed && dailyAvailable(s, Date.now())) {
      showing = 'daily';
      layer.replaceChildren(dailyCard(s));
      layer.hidden = false;
    }

    while (s.milestones.unseen.length) showToast(s.milestones.unseen.shift()!);
  }

  function awayCard(r: AwayReport): HTMLElement {
    const card = el('div', 'rw-card');
    card.append(el('div', 'rw-kicker', 'While you were away'), el('h2', '', 'Welcome back'));

    // A bar for the time away: the part that earned, and the part past the cap.
    const bar = el('div', 'rw-timebar');
    const fill = el('div', 'rw-timefill');
    fill.style.width = `${Math.max(4, (100 * r.countedSeconds) / Math.max(1, r.awaySeconds))}%`;
    bar.append(fill);
    card.append(
      el('p', 'rw-line', r.capped
        ? `You were away ${duration(r.awaySeconds)}. Your airport kept flying for ${duration(r.countedSeconds)}.`
        : `You were away ${duration(r.awaySeconds)}, and your airport kept flying.`),
      bar,
    );

    card.append(el('div', 'rw-big', '+' + money(r.cash)));
    const grid = el('div', 'rw-grid');
    grid.append(stat(count(r.flights), r.flights === 1 ? 'flight landed' : 'flights landed'));
    grid.append(stat(count(r.passengers), 'passengers flown'));
    // Landing Miles need you watching; Miles here come from milestones reached while away.
    if (r.miles > 0) grid.append(stat('+' + count(r.miles), 'Miles from milestones'));
    if (r.skillPoints > 0) grid.append(stat('+' + count(r.skillPoints), r.skillPoints === 1 ? 'skill point' : 'skill points'));
    card.append(grid);

    card.append(el('p', 'rw-note', 'Away pay is regular landing pay. The on-time bonus only pays while you watch.'));
    if (r.capped) {
      card.append(el('p', 'rw-note', `Your airport earns for up to ${rewards.away.capHours} hours while you're away. Lounge upgrades will raise that later.`));
    }
    card.append(buttons([['Back to the airport', true, () => { dismissAwayReport(holder.state); close(); }]]));
    return card;
  }

  function dailyCard(s: GameState): HTMLElement {
    const today = todaysReward(s);
    const card = el('div', 'rw-card');
    card.append(el('div', 'rw-kicker', `Day ${today.day + 1} of ${rewards.daily.calendar.length}`), el('h2', '', 'Daily reward'));

    // The week: days already claimed, today, and days still to come.
    const week = el('div', 'rw-week');
    rewards.daily.calendar.forEach((d, i) => {
      const box = el('div', 'rw-day' + (i < today.day ? ' done' : i === today.day ? ' today' : '') + (d.miles ? ' miles' : ''));
      box.append(el('div', 'rw-dayn', `Day ${i + 1}`), el('div', 'rw-dayv', d.miles ? `${d.miles} Miles` : 'Cash'));
      week.append(box);
    });
    card.append(week);

    const what = today.miles ? `${today.miles} Miles` : money(today.cash);
    card.append(el('div', 'rw-big', what));
    if (!today.miles) card.append(el('p', 'rw-note', `About ${rewards.daily.calendar[today.day].cashMinutes} minutes of what your airport has been earning.`));
    card.append(el('p', 'rw-note', 'Come back each day for the next one. Missing a day pauses the week. It never starts over.'));
    card.append(
      buttons([
        ['Claim', true, () => { claimDaily(holder.state, Date.now()); close(); }],
        ['Later', false, () => { dailySnoozed = true; close(); }],
      ]),
    );
    return card;
  }

  function showToast(m: MilestoneNews): void {
    const t = el('div', 'rw-toast');
    t.append(el('div', 'rw-kicker', 'Milestone'), el('div', 'rw-toast-title', milestoneTitle(m)));
    const parts = [`+${m.miles} Miles`];
    if (m.landingBonus) parts.push(`+${Math.round(m.landingBonus * 100)}% landing pay for good`);
    t.append(el('div', 'rw-toast-line', parts.join(' · ')));
    toasts.append(t);
    setTimeout(() => t.classList.add('out'), 4500);
    setTimeout(() => t.remove(), 5200);
  }

  check();
  setInterval(check, 500);
}

function stat(value: string, label: string): HTMLElement {
  const box = el('div', 'rw-stat');
  box.append(el('div', 'rw-statv', value), el('div', 'rw-statl', label));
  return box;
}

function buttons(list: [string, boolean, () => void][]): HTMLElement {
  const row = el('div', 'rw-buttons');
  for (const [label, main, onClick] of list) {
    const b = el('button', main ? 'rw-main' : '', label) as HTMLButtonElement;
    b.addEventListener('click', onClick);
    row.append(b);
  }
  return row;
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
