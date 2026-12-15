# System proposal: managers

Status: **proposal**, not in the game. The groundwork code in `src/systems/managers/` is standalone: nothing in the playtest imports it, so the game plays exactly the same.

Written overnight on December 15, 2026 for Cory to review. Every number is a placeholder for the balance work.

## The idea in one line

A manager is a person you hire for one area of the airport. Pilots make **planes** better. Managers make an **area** run smarter, mostly by reacting to jams for you, and they keep things going while you're away.

## What's already locked

- One manager per area, each with a unique effect or a passive bonus. Separate from pilots.
- Hired inside each area's upgrade tab, with training levels. Managers sit with their area's upgrades.
- A tab appears when its first upgrade unlocks.
- Gentle steps for ordinary upgrades; lab timers are the only real-time waits that Miles can skip.
- One continuous game, no prestige. No loot boxes.
- On your first hour board, the first manager arrives between day 3 and week 1.

## How a manager works

Every manager has three parts:

1. **Passive bonus**: always on, and it grows a little with every training level. Like an upgrade level.
2. **Signature move**: a small rule that kicks in when something happens in their area, like "8 people are waiting to check in". Training makes them react sooner.
3. **Mastery trick**: a second move that switches on at the top training level (level 10).

```mermaid
flowchart LR
  U["Unlock<br/>milestone reached"] --> H["Hire<br/>cash, in the area tab"]
  H --> T["Train<br/>levels 1 to 10, cash"]
  T --> P["Passive bonus<br/>grows each level"]
  T --> S["Signature move<br/>reacts sooner each level"]
  T -->|level 10| M["Mastery trick"]
```

### Where they sit in the airport

```mermaid
flowchart LR
  B["Booking website"] --> C["Check-in"] --> S["Security"] --> W["Waiting area"] --> G["Gate"] --> P["Plane cabin"]
  MB(["Booking manager<br/>later"]) -.-> B
  MC(["Check-in manager<br/>spare kiosk"]) -.-> C
  MS(["Security manager<br/>opens the fast lane"]) -.-> S
  MW(["Waiting area manager<br/>shops stay open"]) -.-> W
  MG(["Gate manager<br/>on-time call"]) -.-> G
  MP(["Cabin manager<br/>bag help"]) -.-> P
  PI(["Pilots<br/>fly the plane"]) ==> P
```

Managers are tied to an **area** and react to its lines. Pilots are tied to a **plane** and travel with it. That's the line between the two systems.

## The managers

| Manager | Unlocks at | Hire | Passive (each level) | Signature move | Mastery (level 10) |
|---|---|---|---|---|---|
| **Check-in** | 1,500 flights | $600 | Kiosks 3% faster | When 8 wait in line, opens a spare kiosk until the line is short. Reacts at 4 by level 10. | Rush hour: kiosks 10% faster while 2 gates board |
| **Security** | 3,000 flights | $900 | Scanner 3% faster | When 6 wait and the fast lane is empty, regulars use the fast lane. Reacts at 2 by level 10. Needs the fast lane. | Tag spotter: tagged passengers go to the fast lane |
| **Waiting area** | 25,000 passengers | $1,200 | Waiting income +3% | While you're away, keeps 50% of waiting income, up to 95% at level 10 | Clear path: people reach their zone box 20% faster while a gate boards |
| **Gate** | 6,000 flights | $1,500 | Zone box to desk 3% faster | While you're away, flights still earn 25% of the on-time bonus, up to 70% at level 10 | Gate-check judge: oversized carry-ons are gate-checked before boarding |
| **Cabin** (pick 1) | 10,000 flights | $2,000 | Stowing 2% faster | When 2 are stuck behind someone stowing, that bag goes up 25% faster (43% at level 10) | Seat finder: aisle walking 10% faster |
| **Booking** (pick 1) | 100,000 passengers | $3,000 | +1% arrive with a pass | When 10 wait to check in, 10% more arrive with a pass | Away sales: +5% with a pass while away |

### Training costs (sample)

Cash only, 10 levels, each level about 30% more than the last.

| Manager | Level 1 to 2 | 2 to 3 | 5 to 6 | 9 to 10 | Hire plus all training |
|---|---|---|---|---|---|
| Check-in | $900 | $1,170 | $2,570 | $7,342 | $29,413 |
| Security | $1,300 | $1,690 | $3,713 | $10,604 | $42,519 |
| Waiting area | $1,600 | $2,080 | $4,570 | $13,052 | $52,425 |
| Gate | $2,000 | $2,600 | $5,712 | $16,315 | $65,531 |
| Cabin | $2,500 | $3,250 | $7,140 | $20,393 | $82,037 |
| Booking | $3,000 | $3,900 | $8,568 | $24,472 | $99,045 |

Notes for the balance work:

- Unlock counts are guesses. The playtest flies about 70 flights an hour while watching, so "first manager between day 3 and week 1" means a few thousand flights. The balance run should set these from its multi-day simulator.
- A full passive is strong: 3% a level is about 26% faster at level 10. Managers are chunky buys (10 levels), unlike the 1% upgrade steps, so this may be fine, but it should be checked against the upgrade curve.
- The gate manager's away share touches the open "on-time bonus, watching versus away" issue. Its numbers wait on that.
- The waiting area manager's away share needs offline earnings (the nightly build's saving work) before it means anything.

## How it fits the upgrade screen

In each area's tab, the manager is a card at the top:

```mermaid
flowchart TB
  subgraph Tab["Security tab"]
    direction TB
    MC["Manager card<br/>portrait badge, level pips 3 of 10<br/>Train $1,690"]
    U1["Faster scanner Lv 12"]
    U2["Longer security line Lv 4"]
    U3["Fast lane"]
  end
```

Before the unlock, the card shows a grey outline with the milestone bar ("1,240 of 1,500 flights"), like Gate 2's building site.

## Easy to remap

The upgrade areas are being tidied into fewer tabs. Managers don't name tabs directly. Each manager has its own **slot** (booking, check-in, security, waiting, gate, cabin), and one small table, `SLOT_TO_TAB` in `src/systems/managers/config.ts`, says which tab each slot shows in. If check-in and security become one "Terminal" tab, that table changes two lines and nothing else does. Two managers can share a tab.

## Open picks

My recommendation is first in each.

1. **Which managers come at launch?** Four: check-in, security, waiting area and gate (my pick) / Five, adding the cabin manager / All six, adding the booking manager.
2. **How is training paid?** Cash only, no timers (my pick, since Miles only skip real-time waits and this adds none) / Cash plus a real-time training timer that Miles could skip.
3. **When do managers work?** All the time, with some moves only while you're away (my pick) / Only while you're away / Only while you're watching.
4. **How do you get a manager?** Reach a milestone, then hire with cash (my pick, matches the upgrade list) / Cash only / Some from the rare Miles store.
5. **What happens at a second airport?** Your first airport's managers help there at half strength until you hire local ones (my pick) / Every new airport starts with no managers.
6. **How do managers look?** A simple badge in their area with level pips, no names, keeping the clean schematic look (my pick) / Named characters with portraits.

## The groundwork code

- `src/systems/managers/types.ts`: the shapes (manager, move, condition, roster).
- `src/systems/managers/config.ts`: the six managers, the slot-to-tab table, launch slots, shared strength.
- `src/systems/managers/managers.ts`: small rules: unlock, hire, train, training cost, when a move switches on, the effects to apply, half strength, apply effects.
- `tests/managers.test.ts`: 15 tests. Run with `node --test tests/managers.test.ts`. One test checks that the game doesn't import managers yet.

Wiring it in later is about three steps: keep a roster in the save, fill in a snapshot each tick (line lengths, away or watching), and apply `managerEffects()` in `computeStats()` right after upgrades.
