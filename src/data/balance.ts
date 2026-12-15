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
 *   - Make baseStats.stowSeconds bigger and watch the jet bridge back up.
 *   - Make baseStats.waitingRoom small (say 4) and watch people stand in the
 *     security line because the waiting area is full.
 *   - Make cabin.jetwayRows bigger for a longer jet bridge.
 */

/** Starting values for every number an upgrade can change. See upgrades.ts. */
export const baseStats = {
  /**
   * On average, a new traveller walks in the side entrance every this many
   * seconds, in a steady stream (some gaps shorter, some longer). Set so the
   * starter plane's seats roughly keep up, and the first upgrades tip it.
   */
  arrivalSeconds: 9,
  /** Share of passengers who arrive with a boarding pass from the website (0.1 = 10%). */
  passShare: 0.1,
  /** Dollars paid for each bag checked at the kiosk. */
  bagFee: 1.5,
  /** How many check-in kiosks are open (up to 3). */
  checkinBooths: 1,
  /** A passenger has a 1-in-this chance of a fast pass. */
  fastPassOneIn: 20,
  /** 1 once security has a fast lane with its own scanner. Until then fast pass holders queue with everyone. */
  fastLane: 0,
  /** Seconds the security scanner takes per passenger. */
  scanSeconds: 2.0,
  /** How many people the roped security line holds. More places = longer ropes. */
  securityPlaces: 96,
  /** How many people fit in the waiting area. When it's full, the scanner holds people and the security line backs up. */
  waitingRoom: 30,
  /** Multiplies what waiting passengers spend at the café. */
  waitingIncomeMult: 1,
  /** Rows of seats on the plane, 2 seats a row. The plane is stretched a row at a time. */
  planeRows: 2,
  /** How many boarding zones the gate calls, back of the plane first. One at the start; "Second boarding zone" opens after the first stretch. */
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
    /** Seats per row: one each side of the aisle. */
    seatsPerRow: 2,
    /** The longest the starter plane can be stretched, in rows. */
    maxRows: 6,
    /** Seconds to taxi from the runway to the gate, and from the gate back out. */
    taxiSeconds: 5,
    /** Seconds between the last passenger sitting down and the plane pushing back. */
    closeSeconds: 1.2,
  },

  /** How uneven the flow is. See FlowStyle in state.ts; the dev panel switches style. */
  flow: {
    /** Gaps between people walking in vary this much either way (0.65 = from 35% to 165% of the average). */
    arrivalSpread: 0.65,
    /** Kiosk and scanner times vary this much either way (0.4 = from 60% to 140%). */
    serviceWobble: 0.4,
    /** The gate agent's scan varies less. */
    gateWobble: 0.2,
    /** "quick": the share of kiosk users who tap through in a moment, and how long that takes. */
    quickShare: 0.25,
    quickSeconds: 0.6,
    /** "pairs": the share of arrivals who walk in as a pair, and how much longer a kiosk takes for two. */
    pairShare: 0.25,
    pairServiceMult: 1.4,
  },

  /**
   * The opening (Cory, Dec 15): balanced but not perfect. People already in
   * the waiting area fill the first plane with a couple left for the next;
   * someone is at the kiosk and someone at the security scanner.
   */
  opening: { waiting: 6, atKiosk: 1, atScanner: 1, firstArrivalSeconds: 2 },

  /** Seconds to walk each stretch of the terminal. */
  walk: {
    entranceToCheckin: 4,
    checkinToSecurity: 3.5,
    securityToWaiting: 2.5,
    /** From the waiting area to their zone box, once their flight is next. */
    waitingToZone: 3,
    /** From a zone box to the back of the line at the desk. */
    boxToLine: 1.4,
    /** Arriving passengers, from the jet bridge out to the arrivals exit. */
    bridgeToExit: 5,
  },

  /** Walking along a roped line, in layout units a second (the walking speed upgrade speeds it up). */
  lines: { walkUnitsPerSecond: 45 },
  checkin: {
    /** Seconds a kiosk takes per passenger, on average. */
    serviceSeconds: 5,
    /** Share of passengers who travel with a bag at all. */
    bagChance: 0.85,
    /** Of passengers with a bag who use a kiosk, the share who check it (and pay the fee). */
    checkBagChance: 0.45,
    /** How many people the roped check-in line holds. When it's full, nobody new walks in. */
    linePlaces: 64,
  },

  security: {
    /** The fast lane's own scanner is this much quicker than the main one. */
    fastScanMult: 0.6,
    /** People the fast lane holds. If it's full, fast pass holders join the main line. */
    fastLanePlaces: 12,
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
    /** The gate agent lets one person out of the called zone's box every this many seconds. */
    releaseSeconds: 0.5,
    /** The next zone is called once the current zone's box is down to this many people. */
    nextZoneWhenBoxDownTo: 2,
    /**
     * Zone 1 is called once the plane has finished unloading and every ticket
     * holder is in a zone box. If some are still on their way, it's called
     * anyway after this many seconds. After that the groups are closed:
     * anyone late waits for the next plane.
     */
    maxBoxWaitSeconds: 20,
  },

  cabin: {
    /** Length of the jet bridge, measured in rows. */
    jetwayRows: 8,
    /** How close (in rows) a passenger walks behind the one in front. */
    gapRows: 0.8,
    /** A passenger held up this close to their row (in rows) can already reach the bins and sit. */
    reachRows: 0.85,
    /** Seconds to sit down and buckle up. */
    sitSeconds: 1.2,
    /** Seconds an arriving passenger takes to stand up and step into the aisle. */
    standSeconds: 0.8,
    /** An arriving passenger with a bag takes this share of the stowing time to get it down. */
    unstowShare: 0.6,
  },

  /** What each landing gives besides money (Cory, Dec 15): a Mile and some experience. */
  progress: {
    /** Watched landings for 1 Mile. Landings while away give none (for now). */
    landingsPerMile: 10,
    xpPerLanding: 1,
    /** Experience for one skill point, so about one every 10 flights. */
    xpPerSkillPoint: 10,
  },
  flight: {
    /** Seconds the plane is away between pushing back and taxiing in again. */
    flightSeconds: 3,
    /** Each flight also pays this much per seat on the plane, full or not (the fee by plane size). */
    feePerSeat: 1,
    /** On-time target: boarding should finish within this many seconds... */
    scheduleBaseSeconds: 25,
    /** ...plus this many seconds per seat. */
    schedulePerSeatSeconds: 3,
  },

  /** Passenger tiers. A passenger keeps one color for the whole trip. */
  tiers: [
    { name: 'Grey', color: 0x9aa6b2, landingValue: 3, waitingPerSecond: 0.008 },
    { name: 'Green', color: 0x4fe08a, landingValue: 7, waitingPerSecond: 0.02 },
  ],
};
