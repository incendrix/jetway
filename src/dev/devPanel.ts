/**
 * DEVELOPER PANEL (the "sandbox")
 *
 * A hidden panel for testing: speed time up, skip ahead, give yourself
 * cash, switch features on and off, and reset the run. Open it with the
 * DEV button in the bottom-right corner, or the ` key (left of 1).
 *
 * It's plain HTML on top of the game, not part of the PixiJS drawing,
 * because ordinary buttons are quicker to build and easy to tap.
 *
 * Later, the App Store build will leave this panel out.
 */
import './devPanel.css';
import { advance } from '../game/simulation';
import { deleteSave, newGame, saveGame, type Features, type GameState } from '../game/state';

const SPEEDS = [1, 10, 60];
const SKIPS: [string, number][] = [
  ['10 min', 10 * 60],
  ['1 hour', 60 * 60],
  ['8 hours', 8 * 60 * 60],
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
        'Skip ahead (as if you were away)',
        SKIPS.map(([name, seconds]) => button(name, () => advance(holder.state, seconds))),
      ),
      row('Cash', [
        button('+$1K', () => (holder.state.cash += 1_000)),
        button('+$1M', () => (holder.state.cash += 1_000_000)),
      ]),
      row(
        'Features (switches for systems we haven\'t built yet)',
        FEATURE_NAMES.map(([key, name]) => checkbox(name, s.features[key], (on) => (holder.state.features[key] = on))),
      ),
      row('Run', [
        button('Save now', () => saveGame(holder.state)),
        resetButton(),
      ]),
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
  function resetButton(): HTMLButtonElement {
    const armed = Date.now() < resetArmedUntil;
    return button(
      armed ? 'Tap again to reset' : 'Reset run',
      () => {
        if (Date.now() < resetArmedUntil) {
          resetArmedUntil = 0;
          deleteSave();
          holder.state = newGame();
        } else {
          resetArmedUntil = Date.now() + 3000;
          setTimeout(render, 3100); // put the label back if you don't tap again
        }
      },
      false,
      'danger',
    );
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
