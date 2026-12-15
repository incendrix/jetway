/**
 * BALANCE NUMBERS
 *
 * Every number that sets how the game feels lives here, in one place.
 * This is the safest file to experiment with: change a number, save,
 * and the game in your browser reloads with the new value.
 *
 * Good first experiments:
 *   - Make walkRowsPerSecond bigger and passengers hurry down the aisle.
 *   - Make stowSeconds bigger and you'll see the aisle jam up.
 *   - Change landingBonus and watch the cash counter.
 */
export const balance = {
  plane: {
    /** Rows of seats. The starter plane is tiny on purpose. */
    rows: 6,
    /** Seats in each row (one each side of the aisle). */
    seatsPerRow: 2,
  },

  boarding: {
    /** A new passenger reaches the gate every this many seconds. */
    arriveEverySeconds: 1.2,
    /** How fast a passenger walks down the aisle, in rows per second. */
    walkRowsPerSecond: 1.6,
    /** Seconds a passenger stands in the aisle stowing a bag before sitting. */
    stowSeconds: 2.5,
    /** How close (in rows) a passenger will walk behind the one in front. */
    gapRows: 0.8,
  },

  flight: {
    /** Seconds the plane spends in the air before it lands. */
    flightSeconds: 15,
    /** Dollars paid when the plane lands. The plan calls this the landing bonus. */
    landingBonus: 20,
  },
} as const;

/** Total seats on the plane, worked out from the numbers above. */
export const seatCount = balance.plane.rows * balance.plane.seatsPerRow;
