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
 * the classic idle-game curve: cheap at first, slower later. The order and
 * prices follow Cory's first-hour board (first-hour/board-cory-v3): faster
 * scanner and walking speed in minutes 2 to 5, bag fee and stowing by 10,
 * feed rate and boarding pass by 15, the first stretch, a bigger waiting
 * room and green passengers by 20, the fast lane, fast pass chance and the
 * on-time bonus by 30. The simulator buys roughly 16 to 20 in the first hour.
 *
 * A "hump" is a bigger, one-time jump when a track reaches a set level,
 * the "getting over the hump" moment from the plan.
 *
 * Steps are deliberately small (often 1% or 2% a level) and there are many
 * levels, so progress is a steady trickle rather than big jumps.
 *
 * UNLOCKS: only two upgrades are open at the start. The rest list what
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
    name: 'Pip feed rate',
    description: 'Travellers walk in 3% more often. More people means more money, and longer lines.',
    maxLevel: 40,
    cost: { base: 85, growth: 2 },
    effects: [{ stat: 'arrivalSeconds', op: 'mul', amount: 0.97 }],
    unit: 'perMinute',
    requires: [{ id: 'stowSpeed', level: 1 }],
  },
  {
    id: 'boardingPass',
    area: 'website',
    name: 'Boarding pass in hand',
    description: 'Two more travellers in a hundred check in online. They skip the kiosk and walk the roped lane by the wall.',
    maxLevel: 40,
    cost: { base: 95, growth: 2 },
    effects: [{ stat: 'passShare', op: 'add', amount: 0.02 }],
    unit: 'percent',
    requires: [{ id: 'stowSpeed', level: 1 }],
  },

  /* ---------- Check-in ---------- */
  {
    id: 'bagFee',
    area: 'checkin',
    name: 'Bag fee',
    description: 'Each bag checked at the kiosk pays 10 cents more. Checked bags vanish onto the belt.',
    maxLevel: 40,
    cost: { base: 55, growth: 2 },
    effects: [{ stat: 'bagFee', op: 'add', amount: 0.1 }],
    unit: 'money',
    requires: [{ id: 'scanner', level: 1 }, { id: 'walkSpeed', level: 1 }],
  },
  {
    id: 'checkinBooth',
    area: 'checkin',
    name: 'Another check-in kiosk',
    description: 'Opens one of the two locked kiosks, so the check-in line moves faster.',
    maxLevel: 2,
    cost: { base: 700, growth: 4 },
    effects: [{ stat: 'checkinBooths', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'fastLane', level: 1 }, { id: 'arrivals', level: 3 }],
  },

  /* ---------- Security ---------- */
  {
    id: 'scanner',
    area: 'security',
    name: 'Faster scanner',
    description: 'The security scanner works 3% faster.',
    maxLevel: 40,
    cost: { base: 20, growth: 2 },
    effects: [{ stat: 'scanSeconds', op: 'mul', amount: 0.97 }],
    unit: 'seconds',
  },
  {
    id: 'fastLane',
    area: 'security',
    name: 'Fast lane at security',
    description: 'Opens the fast lane with its own quicker scanner. Fast pass holders (the ringed dots) use it.',
    maxLevel: 1,
    cost: { base: 130, growth: 1 },
    effects: [{ stat: 'fastLane', op: 'add', amount: 1 }],
    unit: 'unlock',
    requires: [{ id: 'planeRows', level: 1 }],
  },
  {
    id: 'fastPass',
    area: 'security',
    name: 'Fast pass chance',
    description: 'Fast passes turn up a little more often.',
    maxLevel: 30,
    cost: { base: 120, growth: 2 },
    effects: [{ stat: 'fastPassOneIn', op: 'add', amount: -0.5 }],
    unit: 'oneIn',
    requires: [{ id: 'fastLane', level: 1 }],
  },
  {
    id: 'securityLine',
    area: 'security',
    name: 'Longer security line',
    description: 'Lengthens the ropes so the security line holds 12 more people before it backs up into check-in.',
    maxLevel: 4,
    cost: { base: 500, growth: 2.2 },
    effects: [{ stat: 'securityPlaces', op: 'add', amount: 12 }],
    unit: 'count',
    requires: [{ id: 'fastLane', level: 1 }, { id: 'scanner', level: 8 }],
  },

  /* ---------- Waiting area ---------- */
  {
    id: 'waitingRoom',
    area: 'waiting',
    name: 'Bigger waiting room',
    description: 'Room for 2 more people. When it’s full, the scanner has to hold people and the security line backs up.',
    maxLevel: 30,
    cost: { base: 90, growth: 2 },
    effects: [{ stat: 'waitingRoom', op: 'add', amount: 2 }],
    unit: 'count',
    requires: [{ id: 'boardingPass', level: 1 }],
  },
  {
    id: 'foodStall',
    area: 'waiting',
    name: 'Café menu',
    description: 'People waiting spend 5% more at the café (the soft glow around them).',
    maxLevel: 40,
    cost: { base: 200, growth: 2 },
    effects: [{ stat: 'waitingIncomeMult', op: 'mul', amount: 1.05 }],
    unit: 'mult',
    requires: [{ id: 'waitingRoom', level: 2 }],
  },

  /* ---------- Gate ---------- */
  {
    id: 'zone2',
    area: 'gate',
    name: 'Second boarding zone',
    description: 'Split the plane into two groups, back rows first. Smaller groups jam the aisle less. Opens once the plane has been stretched.',
    maxLevel: 1,
    cost: { base: 120, growth: 1 },
    effects: [{ stat: 'zones', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'planeRows', level: 1 }],
  },
  {
    id: 'zones',
    area: 'gate',
    name: 'Third boarding zone',
    description: 'Split the plane into three groups. Smaller groups jam the aisle less, but the plane needs to be long enough.',
    maxLevel: 1,
    cost: { base: 20000, growth: 1 },
    effects: [{ stat: 'zones', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'zone2', level: 1 }, { id: 'planeRows', level: 4 }],
  },
  {
    id: 'backToFront',
    area: 'gate',
    name: 'Back to front inside a zone',
    description: 'The gate agent lines each zone up back row first, so fewer people climb past someone stowing a bag.',
    maxLevel: 1,
    cost: { base: 60000, growth: 1 },
    effects: [{ stat: 'backToFront', op: 'add', amount: 1 }],
    unit: 'unlock',
    requires: [{ id: 'zones', level: 1 }],
  },

  /* ---------- Plane ---------- */
  {
    id: 'walkSpeed',
    area: 'plane',
    name: 'Walking speed',
    description: 'Passengers walk the jet bridge and aisle 3% faster.',
    maxLevel: 40,
    cost: { base: 25, growth: 2 },
    effects: [{ stat: 'walkRowsPerSecond', op: 'mul', amount: 1.03 }],
    unit: 'speed',
  },
  {
    id: 'stowSpeed',
    area: 'plane',
    name: 'Stowing speed',
    description: 'Bags go into the overhead bins 3% faster. At level 20 the bins open wider: over the hump.',
    maxLevel: 40,
    cost: { base: 65, growth: 2 },
    effects: [{ stat: 'stowSeconds', op: 'mul', amount: 0.97 }],
    unit: 'seconds',
    requires: [{ id: 'bagFee', level: 1 }],
    hump: {
      level: 20,
      effect: { stat: 'stowSeconds', op: 'mul', amount: 0.7 },
      label: 'Wider bins: stowing 30% faster',
    },
  },
  {
    id: 'planeRows',
    area: 'plane',
    name: 'Stretch the plane',
    description: 'Stretch the plane by one row of 2 seats. More passengers pay more, but the aisle gets longer to fill.',
    maxLevel: 4,
    cost: { base: 60, growth: 7.5 },
    effects: [{ stat: 'planeRows', op: 'add', amount: 1 }],
    unit: 'count',
    requires: [{ id: 'arrivals', level: 1 }, { id: 'boardingPass', level: 1 }],
  },
  {
    id: 'onTime',
    area: 'plane',
    name: 'On-time bonus',
    description: 'Flights pay 3% more when boarding finishes on schedule. Only while you are watching.',
    maxLevel: 40,
    cost: { base: 120, growth: 2 },
    effects: [{ stat: 'onTimeMult', op: 'add', amount: 0.03 }],
    unit: 'mult',
    requires: [{ id: 'planeRows', level: 1 }],
  },

  /* ---------- General ---------- */
  {
    id: 'tier',
    area: 'general',
    name: 'Green pips',
    description: 'Three more new passengers in a hundred are green. Green pays more on landing and spends more while waiting.',
    maxLevel: 30,
    cost: { base: 90, growth: 2 },
    effects: [{ stat: 'greenShare', op: 'add', amount: 0.03 }],
    unit: 'percent',
    requires: [{ id: 'boardingPass', level: 1 }],
  },
];

/** Look up an upgrade by its id. */
export function upgradeById(id: string): UpgradeDef | undefined {
  return upgrades.find((u) => u.id === id);
}
