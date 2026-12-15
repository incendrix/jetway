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
 * A growth of 1.45 means each level costs 45% more than the last, which is
 * the classic idle-game curve: cheap at first, slower later. With these
 * numbers the simulator buys about 22 upgrades in the first 20 minutes and
 * about 44 in the first hour, then slows down.
 *
 * A "hump" is a bigger, one-time jump when a track reaches a set level,
 * the "getting over the hump" moment from the plan.
 *
 * Steps are deliberately small (often 1% or 2% a level) and there are many
 * levels, so progress is a steady trickle rather than big jumps.
 *
 * UNLOCKS: only three upgrades are open at the start. The rest list what
 * they need in `requires` (every entry must be met), so buying upgrades
 * opens new ones, a few at a time, area by area.
 */
import type { StatKey } from './balance.ts';

/** The tabs of the upgrade panel, one per area of the airport, plus General. */
export type Area = 'website' | 'checkin' | 'security' | 'waiting' | 'gate' | 'plane' | 'general';

/** Tab names, in the order the tabs appear. */
export const AREA_NAMES: Record<Area, string> = {
  website: 'Website',
  checkin: 'Check-in',
  security: 'Security',
  waiting: 'Waiting',
  gate: 'Gate',
  plane: 'Plane',
  general: 'General',
};

/** How the dev panel and upgrade list should show a stat. */
export type Unit = 'percent' | 'money' | 'count' | 'seconds' | 'speed' | 'mult' | 'oneIn' | 'unlock' | 'perMinute';

export interface Effect {
  stat: StatKey;
  op: 'add' | 'mul';
  amount: number;
}

export interface Requirement {
  id: string;
  level: number;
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
  /** Can't be bought until every listed upgrade reaches its level. */
  requires?: Requirement[];
}

export const upgrades: UpgradeDef[] = [
  /* ---------- Website ---------- */
  {
    id: 'arrivals',
    area: 'website',
    name: 'More travellers',
    description: 'Better ads on the booking site: travellers walk in a little more often.',
    maxLevel: 30,
    cost: { base: 23, growth: 1.45 },
    effects: [{ stat: 'arrivalSeconds', op: 'mul', amount: 0.97 }],
    unit: 'perMinute',
    requires: [{ id: 'bagFee', level: 3 }],
  },
  {
    id: 'boardingPass',
    area: 'website',
    name: 'Boarding pass in hand',
    description: 'One more traveller in a hundred checks in online and walks straight past the booths. They bring their bags on board, though.',
    maxLevel: 50,
    cost: { base: 32, growth: 1.45 },
    effects: [{ stat: 'passShare', op: 'add', amount: 0.01 }],
    unit: 'percent',
    requires: [{ id: 'arrivals', level: 3 }],
  },

  /* ---------- Check-in ---------- */
  {
    id: 'bagFee',
    area: 'checkin',
    name: 'Bag fee',
    description: 'Each bag checked at a booth pays 10 cents more.',
    maxLevel: 30,
    cost: { base: 10, growth: 1.45 },
    effects: [{ stat: 'bagFee', op: 'add', amount: 0.1 }],
    unit: 'money',
  },
  {
    id: 'checkinBooth',
    area: 'checkin',
    name: 'Another check-in booth',
    description: 'Open another booth so the check-in line moves faster.',
    maxLevel: 2,
    cost: { base: 325, growth: 4 },
    effects: [{ stat: 'checkinBooths', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'bagFee', level: 8 }],
  },

  /* ---------- Security ---------- */
  {
    id: 'scanner',
    area: 'security',
    name: 'Faster scanner',
    description: 'The security scanner takes 3% less time per passenger.',
    maxLevel: 30,
    cost: { base: 13, growth: 1.45 },
    effects: [{ stat: 'scanSeconds', op: 'mul', amount: 0.97 }],
    unit: 'seconds',
  },
  {
    id: 'fastPass',
    area: 'security',
    name: 'Fast pass chance',
    description: 'A few more passengers carry a fast pass and use the bypass lane at security.',
    maxLevel: 30,
    cost: { base: 39, growth: 1.45 },
    effects: [{ stat: 'fastPassOneIn', op: 'add', amount: -0.5 }],
    unit: 'oneIn',
    requires: [{ id: 'scanner', level: 5 }],
  },

  /* ---------- Waiting area ---------- */
  {
    id: 'waitingRoom',
    area: 'waiting',
    name: 'Waiting room space',
    description: 'Room for one more person in the waiting area. Anyone outside spends nothing.',
    maxLevel: 24,
    cost: { base: 26, growth: 1.45 },
    effects: [{ stat: 'waitingRoom', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'scanner', level: 3 }],
  },
  {
    id: 'foodStall',
    area: 'waiting',
    name: 'Food stall',
    description: 'Everyone in the waiting area spends 4% more.',
    maxLevel: 40,
    cost: { base: 32, growth: 1.45 },
    effects: [{ stat: 'waitingIncomeMult', op: 'mul', amount: 1.04 }],
    unit: 'mult',
    requires: [{ id: 'waitingRoom', level: 2 }],
  },

  /* ---------- Gate ---------- */
  {
    id: 'zones',
    area: 'gate',
    name: 'More boarding zones',
    description: 'Board in two groups, the back half of the plane first. A smaller crowd at the gate moves faster.',
    // Only one level in the first playtest: in the simulator a third zone made
    // boarding slower on this plane. Bigger planes can add more.
    maxLevel: 1,
    cost: { base: 390, growth: 2 },
    effects: [{ stat: 'zones', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'stowSpeed', level: 8 }],
  },
  {
    id: 'backToFront',
    area: 'gate',
    name: 'Back to front inside a zone',
    description: 'The gate agent lines people up by row, back first, so nobody climbs past a stowing passenger.',
    maxLevel: 1,
    cost: { base: 1170, growth: 1 },
    effects: [{ stat: 'backToFront', op: 'add', amount: 1 }],
    unit: 'unlock',
    // Needs zones first, so buying zones afterwards can never slow boarding down.
    requires: [{ id: 'zones', level: 1 }],
  },

  /* ---------- Plane ---------- */
  {
    id: 'stowSpeed',
    area: 'plane',
    name: 'Stowing speed',
    description: 'Bags go into the overhead bins 2% faster. At level 20 the bins open wider: over the hump.',
    maxLevel: 40,
    cost: { base: 16, growth: 1.45 },
    effects: [{ stat: 'stowSeconds', op: 'mul', amount: 0.98 }],
    unit: 'seconds',
    hump: {
      level: 20,
      effect: { stat: 'stowSeconds', op: 'mul', amount: 0.7 },
      label: 'Wider bins: stowing 30% faster',
    },
  },
  {
    id: 'walkSpeed',
    area: 'plane',
    name: 'Walking speed',
    description: 'Passengers walk the jet bridge and aisle 2% faster.',
    maxLevel: 40,
    cost: { base: 26, growth: 1.45 },
    effects: [{ stat: 'walkRowsPerSecond', op: 'mul', amount: 1.02 }],
    unit: 'speed',
    requires: [{ id: 'stowSpeed', level: 3 }],
  },
  {
    id: 'planeRows',
    area: 'plane',
    name: 'Plane seats',
    description: 'Add a row of 4 seats. More passengers pay more on landing, but the aisle jams worse.',
    maxLevel: 5,
    cost: { base: 195, growth: 2.3 },
    effects: [{ stat: 'planeRows', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'stowSpeed', level: 5 }],
  },
  {
    id: 'onTime',
    area: 'plane',
    name: 'On-time bonus',
    description: 'Landing pays 2% more when boarding finishes on schedule. Only while you are watching.',
    maxLevel: 40,
    cost: { base: 46, growth: 1.45 },
    effects: [{ stat: 'onTimeMult', op: 'add', amount: 0.02 }],
    unit: 'mult',
    requires: [{ id: 'walkSpeed', level: 5 }],
  },

  /* ---------- General ---------- */
  {
    id: 'tier',
    area: 'general',
    name: 'Passenger tier: green',
    description: 'Two more new passengers in a hundred are green. Green pays more on landing and spends more while waiting.',
    maxLevel: 50,
    cost: { base: 78, growth: 1.45 },
    effects: [{ stat: 'greenShare', op: 'add', amount: 0.02 }],
    unit: 'percent',
    requires: [{ id: 'foodStall', level: 3 }],
  },
];

/** Look up an upgrade by its id. */
export function upgradeById(id: string): UpgradeDef | undefined {
  return upgrades.find((u) => u.id === id);
}
