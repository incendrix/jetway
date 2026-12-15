/**
 * MANAGERS: the numbers.
 *
 * Every number here is a PLACEHOLDER for balancing. They come from the
 * 208-upgrade list's manager rows where it had them (hire costs, 10 training
 * levels, 3% steps), and from the proposal in docs/systems/managers.md for
 * the rest. Change them freely: the tests check the rules, not these values.
 *
 * Try it (once managers are wired in):
 *   - Make a hireCost tiny to meet a manager in the first minutes.
 *   - Raise training.growth to make the last levels feel like a long climb.
 *   - Change a signature's `atLeast` to make the manager react sooner or later.
 */
import type { ManagerDef, ManagerSlot } from './types.ts';

/**
 * Which upgrade tab each manager shows up in. The upgrade areas are being
 * tidied into fewer tabs, so this is the ONE place to change when that lands.
 * Two or more managers may share a tab: for example, if check-in and security
 * become one "Terminal" tab, set both to 'terminal'.
 *
 * Today's playtest tabs: website, checkin, security, waiting, gate, plane, general.
 */
export const SLOT_TO_TAB: Record<ManagerSlot, string> = {
  booking: 'website',
  checkin: 'checkin',
  security: 'security',
  waiting: 'waiting',
  gate: 'gate',
  cabin: 'plane',
};

/**
 * Which of the proposed four bottom toggles (Arrive, Terminal, Board, Fly)
 * each manager's area sits under, from the upgrade sorter's mock-ups. Not in
 * the game yet; kept beside SLOT_TO_TAB so both move together.
 */
export const SLOT_TO_TOGGLE: Record<ManagerSlot, 'Arrive' | 'Terminal' | 'Board' | 'Fly'> = {
  booking: 'Arrive',
  checkin: 'Arrive',
  security: 'Terminal',
  waiting: 'Terminal',
  gate: 'Board',
  cabin: 'Board',
};

/** The managers proposed for launch (open pick 1 in the proposal). */
export const LAUNCH_SLOTS: ManagerSlot[] = ['checkin', 'security', 'waiting', 'gate'];

/** At a second airport, a manager from your first airport helps at this strength. */
export const SHARED_STRENGTH = 0.5;

const TRAINING = { maxLevel: 10, growth: 1.3 };

export const MANAGERS: ManagerDef[] = [
  {
    id: 'checkinMgr',
    slot: 'checkin',
    title: 'Check-in manager',
    pitch: 'Opens a spare kiosk when the line gets long.',
    unlock: { count: 'flightsFlown', atLeast: 1500 },
    hireCost: 600,
    training: { ...TRAINING, base: 900 },
    passive: { stat: 'checkinServiceSeconds', op: 'mul', amount: 0.97 },
    signature: {
      name: 'Spare kiosk',
      description: 'When 8 people are waiting to check in, opens a spare kiosk until the line is short again.',
      when: [{ watch: 'checkinLine', atLeast: 8 }],
      sooner: { perLevel: 0.5, floor: 4 },
      effects: [{ stat: 'spareKiosks', op: 'add', amount: 1 }],
    },
    mastery: {
      name: 'Rush hour',
      description: 'While two gates board at once, every kiosk works 10% faster.',
      when: [{ watch: 'gatesBoarding', atLeast: 2 }],
      effects: [{ stat: 'checkinServiceSeconds', op: 'mul', amount: 0.9 }],
    },
  },
  {
    id: 'securityMgr',
    slot: 'security',
    title: 'Security manager',
    pitch: 'Sends regular passengers through the fast lane when it sits empty.',
    unlock: { count: 'flightsFlown', atLeast: 3000 },
    hireCost: 900,
    training: { ...TRAINING, base: 1300 },
    passive: { stat: 'scanSeconds', op: 'mul', amount: 0.97 },
    signature: {
      name: 'Open the fast lane',
      description: 'When 6 people wait in the main line and the fast lane is empty, regulars use the fast lane scanner.',
      when: [
        { watch: 'securityLine', atLeast: 6 },
        { watch: 'fastLaneLine', atMost: 0 },
        { watch: 'fastLaneOwned', atLeast: 1 },
      ],
      sooner: { perLevel: 0.5, floor: 2 },
      effects: [{ stat: 'regularsUseFastLane', op: 'add', amount: 1 }],
    },
    mastery: {
      name: 'Tag spotter',
      description: 'Passengers with a tag are waved into the fast lane.',
      when: [{ watch: 'fastLaneOwned', atLeast: 1 }],
      effects: [{ stat: 'tagsUseFastLane', op: 'add', amount: 1 }],
    },
  },
  {
    id: 'waitingMgr',
    slot: 'waiting',
    title: 'Waiting area manager',
    pitch: 'Keeps the shops busy while you are away.',
    unlock: { count: 'passengersServed', atLeast: 25000 },
    hireCost: 1200,
    training: { ...TRAINING, base: 1600 },
    passive: { stat: 'waitingIncomeMult', op: 'mul', amount: 1.03 },
    signature: {
      name: 'Shops stay open',
      description: 'While you are away, the waiting area keeps 50% of its income, plus 5% a training level.',
      when: [{ watch: 'away', atLeast: 1 }],
      effects: [{ stat: 'awayWaitingKeep', op: 'add', amount: 0.5, perLevel: 0.05, cap: 0.95 }],
    },
    mastery: {
      name: 'Clear path',
      description: 'While a gate boards, people reach their zone box 20% faster.',
      when: [{ watch: 'gatesBoarding', atLeast: 1 }],
      effects: [{ stat: 'waitingToZoneSeconds', op: 'mul', amount: 0.8 }],
    },
  },
  {
    id: 'gateMgr',
    slot: 'gate',
    title: 'Gate manager',
    pitch: 'Calls boarding on time while you are away.',
    unlock: { count: 'flightsFlown', atLeast: 6000 },
    hireCost: 1500,
    training: { ...TRAINING, base: 2000 },
    passive: { stat: 'boxToLineSeconds', op: 'mul', amount: 0.97 },
    signature: {
      name: 'On-time call',
      description: 'While you are away, flights still earn 25% of the on-time bonus, plus 5% a training level.',
      when: [{ watch: 'away', atLeast: 1 }],
      effects: [{ stat: 'awayOnTimeShare', op: 'add', amount: 0.25, perLevel: 0.05, cap: 0.7 }],
    },
    mastery: {
      name: 'Gate-check judge',
      description: 'Carry-ons that will not fit are gate-checked before boarding starts, so they never slow the line.',
      when: [],
      effects: [{ stat: 'earlyGateCheck', op: 'add', amount: 1 }],
    },
  },
  {
    id: 'cabinMgr',
    slot: 'cabin',
    title: 'Cabin manager',
    pitch: 'Clears aisle jams by helping with bags.',
    unlock: { count: 'flightsFlown', atLeast: 10000 },
    hireCost: 2000,
    training: { ...TRAINING, base: 2500 },
    passive: { stat: 'stowSeconds', op: 'mul', amount: 0.98 },
    signature: {
      name: 'Bag help',
      description: 'When 2 people are stuck behind someone stowing a bag, that bag goes up 25% faster, and faster with training.',
      when: [{ watch: 'aisleJam', atLeast: 2 }],
      effects: [{ stat: 'stowSeconds', op: 'mul', amount: 0.75, perLevel: -0.02, cap: 0.57 }],
    },
    mastery: {
      name: 'Seat finder',
      description: 'Passengers walk the aisle 10% faster.',
      when: [],
      effects: [{ stat: 'walkRowsPerSecond', op: 'mul', amount: 1.1 }],
    },
  },
  {
    id: 'bookingMgr',
    slot: 'booking',
    title: 'Booking manager',
    pitch: 'Pushes online check-in when the kiosks are busy.',
    unlock: { count: 'passengersServed', atLeast: 100000 },
    hireCost: 3000,
    training: { ...TRAINING, base: 3000 },
    passive: { stat: 'passShare', op: 'add', amount: 0.01 },
    signature: {
      name: 'Check in online',
      description: 'When 10 people wait to check in, 10% more new travellers arrive with a pass already.',
      when: [{ watch: 'checkinLine', atLeast: 10 }],
      sooner: { perLevel: 0.5, floor: 5 },
      effects: [{ stat: 'passShare', op: 'add', amount: 0.1, perLevel: 0.01, cap: 0.2 }],
    },
    mastery: {
      name: 'Away sales',
      description: 'While you are away, 5% more travellers book with a pass.',
      when: [{ watch: 'away', atLeast: 1 }],
      effects: [{ stat: 'passShare', op: 'add', amount: 0.05 }],
    },
  },
];
