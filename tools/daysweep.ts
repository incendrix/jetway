/**
 * DAY SWEEP: try many flow tunes over the first hour with the jam-aware
 * stand-in player (daylab.ts) and keep the ones whose jams hand off best.
 *
 *   node tools/daysweep.ts --seeds 6 --out /tmp/daysweep.json
 *
 * "Hands off best" means (see handoffScore):
 *   - the opening is calm, with planes leaving full
 *   - the first jam shows up around minute 8 to 15
 *   - it starts at a desk (kiosk or security) or as a plane leaving short,
 *     not as the waiting area filling (that's the plane being too small,
 *     which the player can't fix that early)
 *   - two or three different jams take turns in the first hour
 *   - nothing goes backwards (no stretch boards clearly fewer people)
 */
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { getTune, type FlowTune } from '../src/data/tunes.ts';
import { dayLab, type DaySummary } from './daylab.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? undefined : args[i + 1];
};
const seeds = Number(option('seeds') ?? 6);
const minutes = Number(option('minutes') ?? 60);

const GRID: { arrivalSeconds: number[]; kioskSeconds: number[]; scanSeconds: number[]; flow: FlowTune['flow'][]; opening?: FlowTune['opening'][] } = {
  arrivalSeconds: [9, 10, 11, 12, 13],
  kioskSeconds: [7, 8, 9, 10, 11],
  scanSeconds: [4, 5, 6, 7, 8, 9],
  flow: ['quick', 'wobble', 'pairs'],
};
// --grid '{"arrivalSeconds":[9,9.5],...}' replaces any of the lists above.
if (option('grid')) Object.assign(GRID, JSON.parse(option('grid')!));

function grid(): FlowTune[] {
  const base = getTune('security');
  const out: FlowTune[] = [];
  let n = 0;
  for (const arrivalSeconds of GRID.arrivalSeconds)
    for (const kioskSeconds of GRID.kioskSeconds)
      for (const scanSeconds of GRID.scanSeconds)
        for (const flow of GRID.flow)
          for (const opening of GRID.opening ?? [base.opening])
            out.push({ ...base, id: `d${n++}`, label: '', blurb: JSON.stringify(opening), flow, arrivalSeconds, kioskSeconds, scanSeconds, opening });
  return out;
}

export function handoffScore(s: DaySummary): { score: number; notes: string[] } {
  let score = 0;
  const notes: string[] = [];
  const order = s.order.split(' > ');
  const firstJam = order.find((j) => j !== 'calm') ?? 'none';
  const firstAt = Math.min(...Object.values(s.firstPhase).filter((v): v is number => v !== undefined));
  if (firstAt >= 8 && firstAt <= 15) score += 2;
  else notes.push(`first jam at ${firstAt}`);
  if (firstJam === 'kiosk' || firstJam === 'security' || firstJam === 'short') score += 1;
  const gateAt = s.firstPhase.gate ?? Infinity;
  if (gateAt >= 25) score += 2;
  else {
    score -= 2;
    notes.push(`waiting area full by ${gateAt}`);
  }
  const kinds = new Set(order.filter((j) => j !== 'calm')).size;
  score += Math.min(2, Math.max(0, kinds - 1));
  if (kinds < 2) notes.push('one jam only');
  const calm = s.byHour[0].calm;
  if (calm >= 0.15 && calm <= 0.4) score += 1;
  else notes.push(`calm ${Math.round(calm * 100)}%`);
  const opening = s.firstHour.slice(0, 6).reduce((a, h) => a + h.calm + h.short, 0) / 6;
  if (opening >= 0.8) score += 1;
  score -= s.stepsBack * 1.5;
  if (s.stepsBack) notes.push(`${s.stepsBack} steps back`);
  if (s.orderShare >= 0.5) score += 1;
  score += s.boardedPerMinute[0] / 4;
  return { score: Math.round(score * 100) / 100, notes };
}

const worker = option('worker');
if (worker) {
  const [k, of] = worker.split('/').map(Number);
  grid().forEach((t, i) => {
    if (i % of !== k) return;
    const sum = dayLab(t, seeds, minutes, 'jam', { name: 'now' }, Number(option('first-seed') ?? 1));
    process.send!({ tune: t, sum: { ...sum, firstHour: sum.firstHour.slice(0, 6) }, ...handoffScore(sum) });
  });
  process.exit(0);
} else {
  const all = grid();
  const workers = Math.max(1, cpus().length);
  const results: { tune: FlowTune; sum: DaySummary; score: number; notes: string[] }[] = [];
  const started = Date.now();
  console.log(`Trying ${all.length} tunes, ${seeds} runs of ${minutes} min each, on ${workers} cores...`);
  await Promise.all(
    Array.from({ length: workers }, (_, k) =>
      new Promise<void>((done) => {
        const child = fork(process.argv[1], [...args, '--worker', `${k}/${workers}`]);
        child.on('message', (m) => {
          results.push(m as (typeof results)[number]);
          if (results.length % 50 === 0) console.log(`  ${results.length} done (${((Date.now() - started) / 1000).toFixed(0)} s)`);
        });
        child.on('exit', () => done());
      }),
    ),
  );
  writeFileSync(option('out') ?? '/tmp/daysweep.json', JSON.stringify(results));
  results.sort((a, b) => b.score - a.score);
  for (const r of results.slice(0, 25)) {
    const t = r.tune;
    console.log(
      `${String(r.score).padStart(6)}  arr ${t.arrivalSeconds} kiosk ${t.kioskSeconds} scan ${t.scanSeconds} ${t.flow.padEnd(6)} ${GRID.opening ? t.blurb : ''} | ${r.sum.order} (${Math.round(r.sum.orderShare * 100)}%) | ${JSON.stringify(r.sum.firstPhase)} | ${r.sum.boardedPerMinute[0].toFixed(2)}/min | ${r.notes.join('; ')}`,
    );
  }
}
