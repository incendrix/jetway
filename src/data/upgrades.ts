/**
 * UPGRADES
 *
 * Every upgrade in the first playtest, as plain data. Each one changes one
 * or more of the numbers in `baseStats` (balance.ts) a little per level.
 *
 *   op 'add': the number goes up (or down) by `amount` each level.
 *   op 'mul': the number is multiplied by `amount` each level
 *             (0.92 means 8% less each level).
 *
 * Cost of the next level = cost.base × cost.growth ^ (levels owned).
 * A growth of 1.3 means each level costs 30% more than the last, which is
 * the classic idle-game curve: cheap at first, slower later.
 *
 * A "hump" is a bigger, one-time jump when a track reaches a set level,
 * the "getting over the hump" moment from the plan.
 */
import type { StatKey } from './balance.ts';

export type Area = 'website' | 'checkin' | 'security' | 'waiting' | 'gate' | 'plane' | 'passengers';

/** How the dev panel and upgrade list should show a stat. */
export type Unit = 'percent' | 'money' | 'count' | 'seconds' | 'speed' | 'mult' | 'oneIn' | 'unlock';

export interface Effect {
  stat: StatKey;
  op: 'add' | 'mul';
  amount: number;
}

export interface UpgradeDef {
  id: string;
  area: Area;
  name: string;
  /** One plain sentence on what it does and why you'd want it. */
  description: string;
  maxLevel: number;
  cost: { base: number; growth: number };
  /** The first effect is the one shown in the upgrade list. */
  effects: Effect[];
  unit: Unit;
  hump?: { level: number; effect: Effect; label: string };
  /** Can't be bought until another upgrade reaches a level. */
  requires?: { id: string; level: number };
}

export const upgrades: UpgradeDef[] = [
  {
    id: 'boardingPass',
    area: 'website',
    name: 'Boarding pass in hand',
    description: 'More people check in online and walk straight past the booths. They bring their bags on board, though.',
    maxLevel: 10,
    cost: { base: 20, growth: 1.3 },
    effects: [{ stat: 'passShare', op: 'add', amount: 0.07 }],
    unit: 'percent',
  },
  {
    id: 'bagFee',
    area: 'checkin',
    name: 'Bag fee',
    description: 'Each bag checked at a booth pays more.',
    maxLevel: 10,
    cost: { base: 15, growth: 1.3 },
    effects: [{ stat: 'bagFee', op: 'add', amount: 1 }],
    unit: 'money',
  },
  {
    id: 'checkinBooth',
    area: 'checkin',
    name: 'Another check-in booth',
    description: 'Open another booth so the check-in line moves faster.',
    maxLevel: 2,
    cost: { base: 60, growth: 3 },
    effects: [{ stat: 'checkinBooths', op: 'add', amount: 1 }],
    unit: 'count',
  },
  {
    id: 'fastPass',
    area: 'security',
    name: 'Fast pass chance',
    description: 'More passengers carry a fast pass and use the bypass lane at security.',
    maxLevel: 10,
    cost: { base: 25, growth: 1.3 },
    effects: [{ stat: 'fastPassOneIn', op: 'add', amount: -2 }],
    unit: 'oneIn',
  },
  {
    id: 'scanner',
    area: 'security',
    name: 'Faster scanner',
    description: 'The security scanner takes less time per passenger.',
    maxLevel: 10,
    cost: { base: 20, growth: 1.3 },
    effects: [{ stat: 'scanSeconds', op: 'mul', amount: 0.9 }],
    unit: 'seconds',
  },
  {
    id: 'waitingRoom',
    area: 'waiting',
    name: 'Waiting room',
    description: 'Room for two more people at the gate, and 10% more spending from everyone inside.',
    maxLevel: 10,
    cost: { base: 30, growth: 1.35 },
    effects: [
      { stat: 'waitingRoom', op: 'add', amount: 2 },
      { stat: 'waitingIncomeMult', op: 'mul', amount: 1.1 },
    ],
    unit: 'count',
  },
  {
    id: 'planeRows',
    area: 'plane',
    name: 'Plane seats',
    description: 'Add a row of 4 seats. More passengers pay more on landing, but the aisle jams worse.',
    maxLevel: 5,
    cost: { base: 50, growth: 1.9 },
    effects: [{ stat: 'planeRows', op: 'add', amount: 1 }],
    unit: 'count',
  },
  {
    id: 'zones',
    area: 'gate',
    name: 'More boarding zones',
    description: 'Board in two groups, the back half of the plane first. A smaller crowd at the gate moves faster.',
    // Only one level in the first playtest: in the simulator a third zone made
    // boarding slower on this plane. Bigger planes can add more.
    maxLevel: 1,
    cost: { base: 80, growth: 2 },
    effects: [{ stat: 'zones', op: 'add', amount: 1 }],
    unit: 'count',
  },
  {
    id: 'backToFront',
    area: 'gate',
    name: 'Back to front inside a zone',
    description: 'The gate agent lines people up by row, back first, so nobody climbs past a stowing passenger.',
    maxLevel: 1,
    cost: { base: 400, growth: 1 },
    effects: [{ stat: 'backToFront', op: 'add', amount: 1 }],
    unit: 'unlock',
    // Needs zones first, so buying zones afterwards can never slow boarding down.
    requires: { id: 'zones', level: 1 },
  },
  {
    id: 'walkSpeed',
    area: 'passengers',
    name: 'Walking speed',
    description: 'Passengers walk the jet bridge and aisle faster.',
    maxLevel: 15,
    cost: { base: 25, growth: 1.25 },
    effects: [{ stat: 'walkRowsPerSecond', op: 'mul', amount: 1.07 }],
    unit: 'speed',
  },
  {
    id: 'stowSpeed',
    area: 'passengers',
    name: 'Stowing speed',
    description: 'Bags go into the overhead bins faster. At level 6 the bins open wider: over the hump.',
    maxLevel: 15,
    cost: { base: 30, growth: 1.25 },
    effects: [{ stat: 'stowSeconds', op: 'mul', amount: 0.93 }],
    unit: 'seconds',
    hump: {
      level: 6,
      effect: { stat: 'stowSeconds', op: 'mul', amount: 0.7 },
      label: 'Wider bins: stowing 30% faster',
    },
  },
  {
    id: 'onTime',
    area: 'plane',
    name: 'On-time bonus',
    description: 'Landing pays more when boarding finishes on schedule. Only while you are watching.',
    maxLevel: 10,
    cost: { base: 40, growth: 1.35 },
    effects: [{ stat: 'onTimeMult', op: 'add', amount: 0.1 }],
    unit: 'mult',
  },
  {
    id: 'tier',
    area: 'passengers',
    name: 'Passenger tier: green',
    description: 'More new passengers are green. Green pays more on landing and spends more while waiting.',
    maxLevel: 10,
    cost: { base: 50, growth: 1.4 },
    effects: [{ stat: 'greenShare', op: 'add', amount: 0.1 }],
    unit: 'percent',
  },
];

/** Look up an upgrade by its id. */
export function upgradeById(id: string): UpgradeDef | undefined {
  return upgrades.find((u) => u.id === id);
}
