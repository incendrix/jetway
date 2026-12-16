/**
 * DEVELOPER PANEL (the "sandbox")
 *
 * A hidden panel for testing: speed time up, skip ahead, give yourself
 * cash, set any upgrade's level for free, nudge the balance numbers with
 * sliders, switch features on and off, and reset the run. Open it with the
 * DEV button in the bottom-right corner, or the ` key (left of 1).
 *
 * Slider tweaks multiply the numbers in src/data/balance.ts for this run
 * only. When a tweak feels right, change the number in balance.ts itself.
 *
 * It's plain HTML on top of the game, not part of the PixiJS drawing,
 * because ordinary buttons are quicker to build and easy to tap.
 *
 * Later, the App Store build will leave this panel out.
 */
import './devPanel.css';
import { getTune, tuneList } from '../data/tunes';
import { upgrades } from '../data/upgrades';
import { advance } from '../game/simulation';
import { creditAway } from '../game/away';
import { dailyStartsIn } from '../game/daily';
import { setLevel } from '../game/shop';
import { deleteSave, newGame, saveGame, type Features, type FlowStyle, type GameState, type Tweaks } from '../game/state';

const SPEEDS = [1, 3, 10, 60];
const TWEAKS: [keyof Tweaks, string][] = [
  ['walk', 'Walking speed'],
  ['stow', 'Time to stow a bag'],
  ['arrivals', 'Passengers arriving'],
  ['flight', 'Flight time'],
  ['income', 'All income'],
];
const SKIPS: [string, number][] = [
  ['10 min', 10 * 60],
  ['1 hour', 60 * 60],
  ['8 hours', 8 * 60 * 60],
];
/** The flow styles to try (see FlowStyle in state.ts). Every one varies how long desks take. */
const FLOW_STYLES: [FlowStyle, string][] = [
  ['wobble', 'A: Wobble only'],
  ['quick', 'B: Quick check-ins'],
  ['pairs', 'C: Pairs'],
];
const FEATURE_NAMES: [keyof Features, string][] = [
  ['pilots', 'Pilots'],
  ['managers', 'Managers'],
  ['research', 'Research'],
  ['tags', 'Tags'],
];

export function createDevPanel(holder: { state: GameState }): void {
  const toggle = document.createElement('button');
  toggle.className = 'dev-toggle';
  toggle.textContent = 'DEV';

  const panel = document.createElement('div');
  panel.className = 'dev-panel';
  panel.hidden = true;

  document.body.append(toggle, panel);

  const open = () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) render();
  };
  toggle.addEventListener('click', open);
  window.addEventListener('keydown', (e) => {
    if (e.key === '`') open();
  });

  /** Rebuild the panel's buttons so they show the current settings. */
  function render(): void {
    const s = holder.state;
    panel.replaceChildren();

    const h = document.createElement('h2');
    h.textContent = 'Developer panel';
    panel.append(h);

    panel.append(
      row(
        'Game speed',
        SPEEDS.map((n) =>
          button('×' + n, () => (holder.state.speed = n), s.speed === n),
        ),
      ),
      row(
        'Skip ahead (as if you were away, so no on-time bonus)',
        SKIPS.map(([name, seconds]) => button(name, () => advance(holder.state, seconds, { watching: false }))),
      ),
      row('Test away earnings (shows the welcome back card)', [
        button('Away 30 min', () => creditAway(holder.state, 30 * 60)),
        button('Away 3 h', () => creditAway(holder.state, 3 * 60 * 60)),
      ]),
      row('Test the daily reward', [
        button('Daily reward now', () => {
          const st = holder.state;
          // It first shows after about an hour of play, so skip ahead to that if needed.
          const wait = dailyStartsIn(st);
          if (wait > 0) advance(st, wait, { watching: false });
          // Forget today's claim, as if it were tomorrow.
          st.daily.lastClaimDate = '';
        }),
      ]),
      row('Cash', [
        button('+$1K', () => (holder.state.cash += 1_000)),
        button('+$1M', () => (holder.state.cash += 1_000_000)),
      ]),
      row(
        'Flow tune (a pilot set of starting numbers for walking, desks and arrivals; tapping one starts the run again). ' +
          getTune(s.tune).blurb,
        tuneList.map((t) => button(t.label, () => startWithTune(t.id), s.tune === t.id)),
      ),
      row(
        'Flow style, part of each tune (A: desk times vary a little. B: also some people tap through the kiosk in a moment. C: also some arrive as pairs and check in together)',
        FLOW_STYLES.map(([style, name]) => button(name, () => (holder.state.flow = style), s.flow === style)),
      ),
      row(
        'Features (switches for systems we haven\'t built yet)',
        FEATURE_NAMES.map(([key, name]) => checkbox(name, s.features[key], (on) => (holder.state.features[key] = on))),
      ),
      row('Run', [
        button('Save now', () => saveGame(holder.state)),
        resetButton(),
      ]),
      statsBlock(s),
      tweakBlock(s),
      levelBlock(s),
    );

    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Tip: press ` to open or close this panel.';
    panel.append(hint);
  }

  /**
   * "Reset run" needs two taps, so a stray tap can't wipe your progress.
   * (A pop-up "Are you sure?" box would be simpler, but some places that
   * show web pages block pop-ups.)
   */
  let resetArmedUntil = 0;

  /** Start a fresh run from a flow tune. */
  function startWithTune(id: string): void {
    deleteSave();
    const fresh = newGame();
    fresh.tune = id;
    fresh.flow = getTune(id).flow;
    holder.state = fresh;
    render();
  }
  function resetButton(): HTMLButtonElement {
    const armed = Date.now() < resetArmedUntil;
    return button(
      armed ? 'Tap again to reset' : 'Reset run',
      () => {
        if (Date.now() < resetArmedUntil) {
          resetArmedUntil = 0;
          startWithTune(holder.state.tune);
        } else {
          resetArmedUntil = Date.now() + 3000;
          setTimeout(render, 3100); // put the label back if you don't tap again
        }
      },
      false,
      'danger',
    );
  }

  /** Recent boarding times and where the money came from. */
  function statsBlock(s: GameState): HTMLElement {
    const st = s.stats;
    const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-');
    const pre = document.createElement('pre');
    pre.className = 'dev-stats';
    pre.textContent = [
      `Boarding, last 5 flights: ${st.boardingTimes.slice(-5).map((t) => t.toFixed(0) + 's').join(' ') || '-'}`,
      `Average boarding (last 20): ${avg(st.boardingTimes)}s`,
      `Aisle hold-ups (last 20): ${avg(st.jamTimes)} passenger-seconds`,
      `Earned: landing $${st.earnedLanding.toFixed(0)}, bags $${st.earnedBags.toFixed(0)}, waiting $${st.earnedWaiting.toFixed(0)}`,
      `Seed ${s.rng >>> 0} · game time ${(s.time / 60).toFixed(1)} min`,
    ].join('\n');
    const div = document.createElement('div');
    div.className = 'dev-row';
    const span = document.createElement('span');
    span.className = 'label';
    span.textContent = 'Stats (tap the panel to refresh)';
    div.append(span, pre);
    div.addEventListener('click', render);
    return div;
  }

  /** Sliders that multiply balance numbers for this run (×0.25 to ×4). */
  function tweakBlock(s: GameState): HTMLElement {
    const div = document.createElement('div');
    div.className = 'dev-row';
    const span = document.createElement('span');
    span.className = 'label';
    span.textContent = 'Tweaks (multiply the balance numbers, this run only)';
    div.append(span);
    for (const [key, name] of TWEAKS) {
      const lab = document.createElement('label');
      lab.className = 'dev-slider';
      const text = document.createElement('span');
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '-2';
      slider.max = '2';
      slider.step = '0.25';
      slider.value = String(Math.log2(s.tweaks[key]));
      const show = () => (text.textContent = `${name} ×${s.tweaks[key].toFixed(2)}`);
      show();
      slider.addEventListener('input', () => {
        holder.state.tweaks[key] = 2 ** Number(slider.value);
        show();
      });
      lab.append(text, slider);
      div.append(lab);
    }
    div.append(
      button('Reset tweaks', () => {
        for (const [key] of TWEAKS) holder.state.tweaks[key] = 1;
      }),
    );
    return div;
  }

  /** Set any upgrade's level for free. */
  function levelBlock(s: GameState): HTMLElement {
    const div = document.createElement('div');
    div.className = 'dev-row';
    const span = document.createElement('span');
    span.className = 'label';
    span.textContent = 'Upgrade levels (free)';
    div.append(span);
    for (const u of upgrades) {
      const line = document.createElement('div');
      line.className = 'dev-level';
      const name = document.createElement('span');
      name.textContent = `${u.name} ${s.levels[u.id] ?? 0}/${u.maxLevel}`;
      line.append(
        name,
        button('−', () => setLevel(holder.state, u.id, (holder.state.levels[u.id] ?? 0) - 1)),
        button('+', () => setLevel(holder.state, u.id, (holder.state.levels[u.id] ?? 0) + 1)),
      );
      div.append(line);
    }
    div.append(
      button('All max', () => upgrades.forEach((u) => setLevel(holder.state, u.id, u.maxLevel))),
      button('All zero', () => upgrades.forEach((u) => setLevel(holder.state, u.id, 0))),
    );
    return div;
  }

  function row(label: string, controls: HTMLElement[]): HTMLElement {
    const div = document.createElement('div');
    div.className = 'dev-row';
    const span = document.createElement('span');
    span.className = 'label';
    span.textContent = label;
    div.append(span, ...controls);
    return div;
  }

  function button(text: string, onClick: () => void, on = false, extraClass = ''): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = text;
    if (on) b.classList.add('on');
    if (extraClass) b.classList.add(extraClass);
    b.addEventListener('click', () => {
      onClick();
      render();
    });
    return b;
  }

  function checkbox(text: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement {
    const lab = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.addEventListener('change', () => onChange(box.checked));
    lab.append(box, text);
    return lab;
  }
}
