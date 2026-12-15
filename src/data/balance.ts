/**
 * BALANCE NUMBERS
 *
 * Every number that sets how the game feels lives here or in upgrades.ts,
 * the file next to this one. Nothing in these two files draws anything or
 * runs any rules: they are plain data. That means:
 *   - you can change a number, save, and the game in your browser reloads,
 *   - the headless simulator (tools/simulate.ts) can run hours of play with
 *     different numbers in a few seconds, which is how background balancing
 *     will work later.
 *
 * Good first experiments:
 *   - Make cabin.stowSeconds bigger and watch the jet bridge back up.
 *   - Make baseStats.arrivalSeconds smaller and watch check-in fill up.
 *   - Make cabin.shuffleSeconds bigger: window passengers take longer when
 *     the person in the aisle seat has to stand up for them.
 */

/** Starting values for every number an upgrade can change. See upgrades.ts. */
export const baseStats = {
  /** A new traveller walks in the entrance every this many seconds (while seats are left to sell). */
  arrivalSeconds: 2.6,
  /** Share of passengers who arrive with a boarding pass from the website (0.1 = 10%). */
  passShare: 0.1,
  /** Dollars paid for each bag checked at the check-in booths. */
  bagFee: 1.5,
  /** How many check-in booths are open. */
  checkinBooths: 1,
  /** A passenger has a 1-in-this chance of a fast pass (bypass lane at security). */
  fastPassOneIn: 25,
  /** Seconds the security scanner takes per passenger. */
  scanSeconds: 2.0,
  /** How many people fit in the waiting area. It's open floor; anyone past the limit stands outside and spends nothing. */
  waitingRoom: 8,
  /** Multiplies what waiting passengers spend. */
  waitingIncomeMult: 1,
  /** Rows of seats on the plane. Each row is 4 seats: window, aisle | aisle, window. */
  planeRows: 3,
  /** How many boarding zones the gate calls, back of the plane first. */
  zones: 1,
  /** 1 once the gate lines people up back to front inside each zone. */
  backToFront: 0,
  /** How fast passengers walk down the jet bridge and aisle, in rows per second. */
  walkRowsPerSecond: 1.3,
  /** Seconds a passenger stands in the aisle putting a bag in the overhead bin. */
  stowSeconds: 4.5,
  /** Landing pay is multiplied by this when the plane leaves on time and you're watching. */
  onTimeMult: 1,
  /** Share of new passengers who are green (the second tier) instead of grey. */
  greenShare: 0,
};

export type StatKey = keyof typeof baseStats;

/** The fixed numbers that no upgrade touches (yet). */
export const balance = {
  plane: {
    /** Seats per row. 4 = window and aisle on each side. Don't change this one yet. */
    seatsPerRow: 4,
  },

  arrivals: {
    /** Tickets go on sale for this many flights after the one boarding now. */
    bookAheadFlights: 1,
  },

  /** Seconds to walk each stretch of the terminal. */
  walk: {
    entranceToCheckin: 3,
    checkinToSecurity: 3,
    securityToWaiting: 4,
    /** From the waiting area to their zone box, once their flight is at the gate. */
    waitingToZone: 2.5,
    /** From a zone box to the back of the line at the desk. */
    boxToLine: 1.2,
  },

  checkin: {
    /** Seconds a booth takes per passenger. */
    serviceSeconds: 3.5,
    /** Share of passengers who travel with a bag at all. */
    bagChance: 0.85,
    /** Of passengers with a bag who go to a booth, the share who check it (and pay the fee). */
    checkBagChance: 0.45,
  },

  security: {
    /** Seconds to walk through the bypass lane with a fast pass. */
    bypassSeconds: 0.6,
  },

  gate: {
    /** Seconds the gate agent takes to scan each boarding pass, with a small crowd. */
    scanSeconds: 0.8,
    /** A crowd at the gate slows the agent down: up to this many people in line is fine... */
    crowdFree: 4,
    /** ...and each extra person adds this share to the scan time (0.04 = 4% slower each). */
    crowdPenalty: 0.04,
    /** 'rows': zones are blocks of rows, back first. 'mixed': each zone is a random mix of seats. */
    zoneStyle: 'rows' as 'rows' | 'mixed',
    /** Seconds after landing before boarding starts again (cleaning, crew swap). */
    turnaroundSeconds: 4,
    /** The gate agent lets one person out of the called zone's box every this many seconds. */
    releaseSeconds: 0.5,
    /** The next zone is called once the current zone's box is down to this many people. */
    nextZoneWhenBoxDownTo: 2,
    /**
     * Zone 1 is called once every ticket holder is in a zone box. If some are
     * still on their way, it's called anyway after the plane has been at the
     * gate this many seconds. After that the groups are closed: anyone late
     * waits for the next plane.
     */
    maxBoxWaitSeconds: 25,
  },

  cabin: {
    /** Length of the jet bridge, measured in rows. */
    jetwayRows: 4,
    /** How close (in rows) a passenger walks behind the one in front. */
    gapRows: 0.8,
    /** A passenger held up this close to their row (in rows) can already reach the bins and sit. */
    reachRows: 0.85,
    /** Seconds a seated aisle passenger takes to stand up and let the window passenger in. */
    shuffleSeconds: 3.5,
    /** Seconds to sit down and buckle up. */
    sitSeconds: 1.2,
  },

  flight: {
    /** Seconds the plane spends in the air before it lands. */
    flightSeconds: 15,
    /** Each landing also pays this much per seat on the plane, full or not (the fee by plane size). */
    feePerSeat: 0.5,
    /** On-time target: boarding should finish within this many seconds... */
    scheduleBaseSeconds: 30,
    /** ...plus this many seconds per seat. */
    schedulePerSeatSeconds: 3,
  },

  /** Passenger tiers. A passenger keeps one color for the whole trip. */
  tiers: [
    { name: 'Grey', color: 0x9aa6b2, landingValue: 2, waitingPerSecond: 0.012 },
    { name: 'Green', color: 0x4fe08a, landingValue: 5, waitingPerSecond: 0.03 },
  ],
};
