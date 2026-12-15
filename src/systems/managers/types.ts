/**
 * MANAGERS: the shapes of things (no numbers, no rules).
 *
 * A manager is a person you hire for one area of the airport. Each one has:
 *   - a PASSIVE bonus that is always on and grows with each training level,
 *   - a SIGNATURE MOVE: a small rule that kicks in when something happens in
 *     their area (for example "the check-in line reaches 8 people"),
 *   - a MASTERY TRICK that only switches on at the top training level.
 *
 * This file only describes those shapes. The numbers live in config.ts and
 * the rules live in managers.ts. Nothing here is wired into the game yet:
 * the playtest build does not import this folder, so it plays exactly the same.
 */

/**
 * The places a manager can work. These are the manager's own "slots", not
 * the upgrade screen's tabs. The tabs are being reworked into fewer groups,
 * so config.ts keeps a small table (SLOT_TO_TAB) that says which tab each
 * slot shows up in. Changing the tabs only means editing that table.
 */
export type ManagerSlot = 'booking' | 'checkin' | 'security' | 'waiting' | 'gate' | 'cabin';

/**
 * The numbers a manager can change. Most match the playtest's stat names in
 * src/data/balance.ts (scanSeconds, waitingIncomeMult, stowSeconds, ...), so
 * wiring managers in later is a short job. A few are new and only make sense
 * once managers exist (spareKiosks, awayWaitingKeep, awayOnTimeShare, ...).
 */
export type ManagerStat =
  | 'passShare'
  | 'checkinServiceSeconds'
  | 'spareKiosks'
  | 'scanSeconds'
  | 'regularsUseFastLane'
  | 'tagsUseFastLane'
  | 'waitingIncomeMult'
  | 'awayWaitingKeep'
  | 'waitingToZoneSeconds'
  | 'boxToLineSeconds'
  | 'awayOnTimeShare'
  | 'earlyGateCheck'
  | 'stowSeconds'
  | 'jamStowMult'
  | 'walkRowsPerSecond';

/**
 * One change to one number. Same shape as an upgrade's effect in the
 * playtest (src/data/upgrades.ts): 'add' adds the amount, 'mul' multiplies.
 */
export interface ManagerEffect {
  stat: ManagerStat;
  op: 'add' | 'mul';
  amount: number;
}

/**
 * An effect whose size grows with training. At level 1 it is `amount`;
 * each level after that adds `perLevel`, up to `cap` if one is given.
 */
export interface GrowingEffect extends ManagerEffect {
  perLevel?: number;
  cap?: number;
}

/** Things in the airport a manager keeps an eye on. All are plain numbers. */
export type Watch =
  | 'checkinLine' // people waiting in the check-in line
  | 'securityLine' // people in the main security line
  | 'fastLaneLine' // people in the fast lane at security
  | 'fastLaneOwned' // 1 once the fast lane is bought, else 0
  | 'waitingCount' // people in the waiting area
  | 'gatesBoarding' // how many gates are boarding right now
  | 'aisleJam' // people stuck behind someone stowing a bag
  | 'away'; // 1 while the player is away (offline), 0 while watching

/** What the manager can see at one moment. The game fills this in. */
export type Snapshot = Record<Watch, number>;

/** One test, like "checkinLine is at least 8". */
export interface Condition {
  watch: Watch;
  atLeast?: number;
  atMost?: number;
}

/** A rule that switches effects on while every condition is true. */
export interface Move {
  name: string;
  /** One plain sentence for the upgrade screen. */
  description: string;
  when: Condition[];
  /**
   * Training makes the manager react sooner: the FIRST condition's atLeast
   * drops by `perLevel` for each level after 1, but never below `floor`.
   */
  sooner?: { perLevel: number; floor: number };
  effects: GrowingEffect[];
}

/** How a manager becomes available to hire. */
export interface Unlock {
  /** Which running count to watch. */
  count: 'flightsFlown' | 'passengersServed';
  atLeast: number;
}

export interface ManagerDef {
  id: string;
  slot: ManagerSlot;
  /** The job title shown in the tab, like "Check-in manager". */
  title: string;
  /** One short line on what kind of help they bring. */
  pitch: string;
  unlock: Unlock;
  hireCost: number;
  training: { maxLevel: number; base: number; growth: number };
  /** Always on. Applied once for each training level, like an upgrade level. */
  passive: ManagerEffect;
  signature: Move;
  /** Only on at the top training level. */
  mastery: Move;
}

/** What you own: level 0 (or missing) means not hired. Level 1 = just hired. */
export type Roster = Record<string, number>;

/** The running counts that unlock managers. */
export interface Progress {
  flightsFlown: number;
  passengersServed: number;
}
