# Changelog

A plain-English record of what changed in Jetway, newest first. Every change that reaches `main` adds a line here, with the reason.

## 0.6.1 · 2026-12-16 · Flow tunes tested over the first day (pilots)

- The flow tunes were played for a whole first day with a stand-in player who buys what fixes the jam in front of them (tools/daylab.ts). Why: the coordinator asked that jams hand off from one area to the next as upgrades land, never a step back.
- Found: in last night's tunes 1 and 2 the waiting area filled by minute 13. The 4-seat plane was the real first jam; the security line only backed up behind it. Tunes 1 and 2 now have slower desks (1: scanner 8 s, kiosk 9 s, arrivals every 8.5 s; 2: kiosk 11.5 s, scanner 7 s, arrivals every 9 s), so a desk jams first and clears after 2 to 3 hours of upgrades.
- New tune "1+2 mix: kiosk, then security" (arrivals every 8.5 s, kiosk 10 s, scanner 7 s, pairs).
- Tune 3 (plane leaves short) is unchanged: it stays calm for about 90% of the first hour, and no setting tried made a short plane last long enough to be a jam.
- Also found, for the upgrade work: security has no big one-time fix like a second kiosk, so a slow scanner can jam all day (a lab-only second scanner clears it by hour 3 or 4); every tune goes calm from about hour 3 for the rest of day 1; money a minute drops 10 to 20% around hour 3 to 4 because café money falls when the waiting area empties; and on the 4-zone upgrade pilot, with the plane stretch at tier 5, the waiting area stays full all of day 1 (moving the stretch to tier 2 brings the hand-offs back).
- New tools: tools/daylab.ts (first hour and day, two upgrade layouts) and tools/daysweep.ts (tries many tunes for the smoothest hand-off).

## 0.6.0 · 2026-12-16 · One walking pace, flow tunes and a flow lab (pilots)

- Every walk in the terminal follows a route on the floor that the rules and the drawing share (src/game/routes.ts), and takes as long as that route is long at one walking pace. Why: before, each stretch had a fixed time, so people walked at about 80, 90 and 43 units a second on three stretches and 45 in the lines. The walking speed upgrade now speeds up every walk.
- Flow tunes (src/data/tunes.ts): pilot sets of starting numbers for arrivals, the kiosk, the scanner, walking pace, the waiting area and who is in the terminal at the start. The developer panel switches between them, and switching starts the run again. Why: Cory asked for serious iteration on the opening, with a few versions to compare.
  - 1, Security backs up (the default, my pick): busy desks from the start; around minute 14, after about 7 upgrades, the waiting area fills and the security line backs up.
  - 2, Kiosk line builds: the kiosk is the busy desk; between minutes 9 and 16 a line builds at check-in.
  - 3, Plane leaves short: a quieter terminal; between minutes 10 and 14 planes start leaving with an empty seat.
  - Dec 15 numbers, for comparison.
- The first of a pair waits at the front of the check-in line for their partner, so pairs always check in together.
- A tune can start people standing at the front of the check-in and security lines.
- New tools: tools/flowlab.ts measures the opening and the first jams over many runs; tools/flowsweep.ts tried about 7,500 tunes to find these. The stand-in player that buys upgrades is shared in tools/autobuy.ts. `npm run simulate -- --tune kiosk` runs one tune.
- Saves use format v8, so old saves start fresh.

## 0.5.0 · 2026-12-15 · A steady flow, closed lines and a balanced opening

- People walk in at a steady, uneven pace (on average one every 9 seconds), not in batches of 4 whenever a plane leaves. Why: Cory saw the waiting area stuck at 12, then 4 boarding, then 4 more walking in. Now the waiting area turns over.
- Every roped line is closed: a rope runs all the way round each snake, open only at the back where people step in and the front where they step out. Everyone steps in at the back and walks the whole snake (more walking, as Cory asked). The side walkways are gone.
- The waiting area starts with room for 30 (was 16).
- The game opens balanced but not perfect: 6 people in the waiting area (enough to fill the first plane with 2 to spare), one at the kiosk and one at the scanner.
- Desk times vary a little from person to person, so short lines come and go. Three flow styles to try in the developer panel: A, desk times vary only; B (the default), also about 1 in 4 kiosk users taps through in a moment; C, also about 1 in 4 arrivals walk in as a pair and check in together.
- The kiosk takes 5 seconds on average (was 3.5), so a couple of people waiting there is normal.
- In the simulator the opening stays calm, the waiting area fills around minute 20, and the security line backs up to about 10 people around minutes 25 to 40, until the plane stretch and second zone catch up. The first plane stretch comes around minute 22, the fast lane around minute 27, zone 2 around minute 40.
- The simulator shows how crowded each area was and how full the planes left. Saves use format v7, so old saves start fresh.

## 0.4.4 · 2026-12-15 · Miles while you watch, and three visual picks

- Miles now come from landings you watch: 1 Mile for every 10 landings while the game is on screen. Landings while you're away give no Miles for now. Experience and skill points are unchanged. Why: Cory's call, to keep Miles scarce (about 7 an hour instead of about 72). The top line shows progress to the next Mile.
- Tag rings breathe softly: each fast pass ring slowly brightens and dims over 5 seconds, each on its own timing (Cory's pick).
- The serving timer is a thin white bar that fills up from the bottom, standing at the desk side of the kiosk, scanner or gate desk instead of riding on the dot (Cory's pick).
- The plane has a small entry area ahead of row 1, and the door, outlined in yellow, opens into it (Cory's pick; larger planes may change this later).

## 0.4.3 · 2026-12-15 · Miles and skill points from landings

- Every landing gives 1 Mile and 1 experience. Ten experience give a skill point, so about one every 10 flights (Cory's rule). The top line shows Miles, skill points and the experience toward the next one. Nothing spends them yet: the skill tree is being designed.

## 0.4.2 · 2026-12-15 · Quicker flights, live crowd counts

- A flight is away for 3 seconds between taking off and coming back (was 15). Why: Cory wants only a 2 or 3 second pause. In the simulator that's about 72 flights in the first hour instead of 61.
- A new line at the top shows how many people are at check-in, in the security line (out of how many it holds), in the waiting area (out of its room) and in the zone boxes, so you can see whether lines are growing or clearing.

## 0.4.1 · 2026-12-15 · Real lines, first come first served, one zone to start

- Lines are walked for real. Each person has a place along the ropes, the rules and the drawing use the same paths, and nobody is served until they've walked up to the front. Why: Cory saw people leaving the queue lines; the rules served people before their dot had reached the front.
- Newcomers walk up a walkway beside the ropes and step in at the end of the lane the line has reached, so short lines don't make people walk the whole empty snake.
- Seats are handed out in the waiting area, to whoever has waited longest, whatever their color. Why: Cory saw new greens going straight to the boxes ahead of greys who had waited longer. (Before, everyone bought a seat on a set flight as they walked in.)
- The plane starts with one boarding zone. "Second boarding zone" opens once the plane has been stretched, and you buy it from there (about minute 53 in the simulator). The third zone now needs the second.
- Saves use format v6, so old saves start fresh.

## 0.4.0 · 2026-12-15 · Rebuilt on layout version 3

- The airport is redrawn on layout version 3: a side entrance, one check-in kiosk off the main path (two more drawn locked), a roped lane for boarding-pass holders along the wall, security, the waiting area with its café, and the gate room, all joined as one terminal. Gate 2, the priority box and the skip-it-all lane are drawn locked for later.
- The plane parks at Stand 1 and the jet bridge is longer, reaching the door only while the plane is parked. Planes taxi in and out along the taxiway.
- A new plane cycle: the plane taxis in, the arriving passengers get off front row first (with their bags), and only then does boarding start. Pay for a flight is worked out at takeoff and paid when the plane lands back. (Cory's v3 layout notes.)
- The starter plane is 2 rows of 2 seats and stretches a row at a time, up to 6 rows. (First-hour board v3.)
- No more standing outside: when the waiting area is full, the scanner holds the person it just scanned, so the security line backs up instead. When the security line is full, the kiosk holds its person and check-in backs up. Why: Cory saw people piling up beside the waiting area.
- The waiting area starts much bigger (16 people) and grows with "Bigger waiting room".
- The security line is longer (96 people) and a new upgrade, "Longer security line", adds 12 places a level, up to 144. The ropes stretch to fit. Why: Cory liked the shorter line but wants it to grow with upgrades.
- Security has a fast lane with its own scanner, bought as an upgrade around minute 30. Fast-pass holders use it once it's built.
- Upgrades now open in the order of the first-hour board v3: only the scanner and walking speed are open at the start.
- Saves use format v5, so old saves start fresh.

## 0.3.1 · 2026-12-15 · Zone boxes and rope lines that hold

- Zone boxes: as soon as the plane is at the gate, everyone for that flight walks from the waiting area to their zone's box, so every box is full before zone 1 is called. Boxes are compact, with a spot for each seat, zone 1 nearest the desk.
- The gate agent lets people out of the called zone's box one at a time into a single line to the desk. The next zone is called when the current box is down to its last two. (From the layout picks.)
- Rope lines open one lane at a time as the line grows. Newcomers walk in through the open end of the bottom lane, and people move up along the lanes, so nobody walks through a rope. Why: people were cutting across the ropes.
- Online boarding-pass holders have a roped lane along the wall.
- Tag rings now fade slowly in and out, and a small bar beside a dot fills while it's being served (booth, scanner, desk, stowing). (From the layout picks.)
- Boarding groups close once zone 1 is called (Cory's rule): zone 1 waits until every ticket holder is in a box, or until the plane has waited 25 seconds. Anyone later keeps waiting and takes the next plane, and their seat flies empty. In the simulator about 1 in 100 passengers misses their plane with no upgrades.
- The on-time clock starts when zone 1 is called, so it measures boarding, not waiting for latecomers.
- A landing now pays a fee by plane size (50 cents a seat, full or not) plus each passenger. (Layout pick.)
- Saves use format v4, so old saves start fresh.

## 0.3.0 · 2026-12-15 · Playtest feedback, round 2

- New Website upgrade, "More travellers": more people walk in the entrance.
- Upgrades unlock in steps. Only bag fees, the scanner and stowing speed are open at the start; buying levels opens the rest. Each locked card says what opens it.
- The upgrade list has a tab per area: Website, Check-in, Security, Waiting, Gate, Plane and General. A green dot marks a tab with something you can afford.
- Much smaller steps per level (boarding pass +1%, bag fee +10 cents) with steeper costs. Why: the old numbers sold 78 upgrades in an hour and each level jumped too far. The simulator now buys about 22 in the first 20 minutes and 44 in the first hour.
- Real queue lanes: check-in and security have rope lines that snake back and forth, people walk to the back of the line, and the line moves up in order. Why: people looked like they were jumping to the front.
- People who find the waiting area full now wait in a line beside its door, in the order they arrived, instead of on top of the security area.
- The gate is bigger, with one lane per boarding zone leading to the desk.
- People who checked in online walk a side path past the check-in lines.
- The carry-on bag is now the only marker on a passenger. The white boarding-pass card is gone.
- Saves use a new format, so old saves start fresh.

## 0.2.0 · 2026-12-15 · Passenger flow for the first playtest

- Passengers now take the whole trip: entrance, check-in booths (boarding-pass holders skip them and keep their bags), the security scanner or the bypass lane with a fast pass, an open-floor waiting area with a room limit, the gate, the jet bridge and their seat.
- The cabin jams the way the plan describes: stowing a bag, an aisle neighbor standing up for the window passenger, and sitting down all block the aisle, and nobody can pass.
- Boarding zones are called back of the plane first, with random order inside a zone. "Back to front inside a zone" lines people up in sweeps so several rows stow at once.
- 13 upgrades from the plan's first-playtest list, kept as data in `src/data/upgrades.ts`, with a placeholder upgrade list to buy them.
- Landing pays per passenger by tier (grey $2, green $5). The on-time multiplier only pays while you're watching. Waiting passengers spend a little, shown as a soft glow.
- Zoom and pan the airport. Gate 2 shows as being built.
- Dev panel: ×3 speed, free upgrade levels, balance sliders and boarding stats.
- Rule tests (`npm test`) and a headless simulator (`npm run simulate`). CI runs the tests.
- Why only 2 zones for now: in the simulator a third zone made boarding slower on this plane, and a strict row-by-row back-to-front order was slower than random. Both match real boarding research.

## 0.1.0 · 2026-12-15 · Starter project

- Set up the toolchain: TypeScript (checks the code), Vite (builds it and runs a local server) and PixiJS (draws the graphics).
- Added the game's rules in their own folder, apart from the graphics, so they can later be tested at high speed with no screen.
- Put every balance number in one file, `src/data/balance.ts`.
- Drew a placeholder screen: one gate, a jet bridge and a tiny 12-seat plane. Passengers stop to stow bags, which holds up the aisle. A full plane flies, lands and pays a $20 landing bonus.
- Added the developer panel: game speed, skip ahead, free cash, feature switches and reset.
- Made the game run where browsers block pop-ups and on-the-fly code (needed for some preview links and app wrappers).
- Added a GitHub Actions workflow that builds the game on every push and can publish it to GitHub Pages once Pages is switched on.
