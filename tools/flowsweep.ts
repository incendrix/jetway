/**
 * FLOW SWEEP: try hundreds of flow tunes in the flow lab and keep the best.
 *
 *   node tools/flowsweep.ts                       coarse pass over the grid below
 *   node tools/flowsweep.ts --seeds 6 --minutes 30 --out /tmp/sweep.json
 *   (add --first-seed 5000 to test on seeds the first pass never saw)
 *   node tools/flowsweep.ts --from /tmp/sweep.json --top 40 --seeds 24 --minutes 40
 *                                                 a closer look at the best of an earlier sweep
 *                                                 (the best 40 for each kind of first jam), on new seeds
 *
 * It splits the grid over the computer's cores (each core runs a copy of
 * this file with --worker), then prints the best tunes overall and the best
 * tune for each "first jam" (security line, kiosk, plane not full), and
 * writes every result to --out as JSON for a closer look.
 */
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import type { FlowTune } from '../src/data/tunes.ts';
import { runLab, type LabSummary } from './flowlab.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? undefined : args[i + 1];
};
const seeds = Number(option('seeds') ?? 6);
const minutes = Number(option('minutes') ?? 30);

/** The grid to try. Edit these lists to search somewhere else. */
const GRID = {
  arrivalSeconds: [8, 8.5, 9, 9.5, 10, 11, 12, 13, 14],
  kioskSeconds: [5, 6, 7, 8, 9],
  scanSeconds: [3, 4, 5, 6, 7],
  walkPace: [50, 60],
  flow: ['wobble', 'quick', 'pairs'] as FlowTune['flow'][],
  opening: [
    { waiting: 6, atKiosk: 1, atScanner: 1, inKioskLine: 0, inSecurityLine: 0, firstArrivalSeconds: 2 },
    { waiting: 5, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 1, firstArrivalSeconds: 3 },
    { waiting: 7, atKiosk: 1, atScanner: 1, inKioskLine: 1, inSecurityLine: 0, firstArrivalSeconds: 3 },
  ],
};

function grid(): FlowTune[] {
  const from = option('from');
  if (from) return bestOf(JSON.parse(readFileSync(from, 'utf8')), Number(option('top') ?? 40));
  const out: FlowTune[] = [];
  let n = 0;
  for (const arrivalSeconds of GRID.arrivalSeconds)
    for (const kioskSeconds of GRID.kioskSeconds)
      for (const scanSeconds of GRID.scanSeconds)
        for (const walkPace of GRID.walkPace)
          for (const flow of GRID.flow)
            GRID.opening.forEach((opening, oi) =>
              out.push({
                id: `g${n++}`,
                label: '',
                blurb: `opening ${oi}`,
                flow,
                arrivalSeconds,
                kioskSeconds,
                scanSeconds,
                walkPace,
                waitingRoom: 30,
                opening,
              }),
            );
  return out;
}

/** The best `top` tunes of an earlier sweep for each kind of first jam. */
function bestOf(results: LabSummary[], top: number): FlowTune[] {
  results.sort((a, b) => b.score - a.score);
  const picked: FlowTune[] = [];
  for (const kind of ['security', 'kiosk', 'plane']) {
    for (const r of results.filter((x) => firstOf(x) === kind).slice(0, top)) picked.push(r.tune);
  }
  return picked;
}

function firstOf(r: LabSummary): string {
  const j = r.firstJam;
  const best = Math.max(j.security, j.kiosk, j.plane, j.none);
  return best === j.security ? 'security' : best === j.kiosk ? 'kiosk' : best === j.plane ? 'plane' : 'none';
}

const worker = option('worker');
if (worker) {
  // A worker: run every k-th tune and send each summary back.
  const [k, of] = worker.split('/').map(Number);
  grid().forEach((t, i) => {
    if (i % of !== k) return;
    const sum = runLab(t, seeds, minutes, Number(option('first-seed') ?? 1));
    delete (sum as Partial<LabSummary>).perMinute;
    process.send!(sum);
  });
  process.exit(0);
} else {
  const all = grid();
  const workers = Math.max(1, cpus().length);
  const results: LabSummary[] = [];
  const started = Date.now();
  console.log(`Trying ${all.length} tunes, ${seeds} runs of ${minutes} min each, on ${workers} cores...`);
  await Promise.all(
    Array.from({ length: workers }, (_, k) =>
      new Promise<void>((done) => {
        const child = fork(process.argv[1], [...args, '--worker', `${k}/${workers}`]);
        child.on('message', (m) => {
          results.push(m as LabSummary);
          if (results.length % 100 === 0) console.log(`  ${results.length} done (${((Date.now() - started) / 1000).toFixed(0)} s)`);
        });
        child.on('exit', () => done());
      }),
    ),
  );
  const out = option('out') ?? '/tmp/flowsweep.json';
  writeFileSync(out, JSON.stringify(results));
  const line = (r: LabSummary) => {
    const t = r.tune;
    const m = r.median;
    const f = (n: number) => (n === Infinity || n === null ? 'never' : n.toFixed(1));
    return `${String(r.score).padStart(5)}  arr ${t.arrivalSeconds} kiosk ${t.kioskSeconds} scan ${t.scanSeconds} walk ${t.walkPace} ${t.flow.padEnd(6)} ${t.blurb}  | 1st plane ${f(m.firstPlaneMinute)} kiosk ${(m.kioskBusy * 100).toFixed(0)}% scan ${(m.scannerBusy * 100).toFixed(0)}% | jams sec ${f(m.securityJam)} kiosk ${f(m.kioskJam)} plane ${f(m.planeShort)} | first ${firstOf(r)} | ${r.notes.join('; ')}`;
  };
  results.sort((a, b) => b.score - a.score);
  console.log(`\nBest overall (written all ${results.length} to ${out}):`);
  results.slice(0, 15).forEach((r) => console.log(line(r)));
  for (const kind of ['security', 'kiosk', 'plane']) {
    console.log(`\nBest where the ${kind} jams first:`);
    results.filter((r) => firstOf(r) === kind).slice(0, 6).forEach((r) => console.log(line(r)));
  }
}
