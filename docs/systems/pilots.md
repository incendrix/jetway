# System proposal: pilots

Status: **proposal**, not in the game and no code yet. Written December 15, 2026 for Cory to review, alongside the managers proposal (docs/systems/managers.md). Every number is a placeholder for balancing.

## The idea in one line

A pilot is a rare person who flies one plane and makes its landings pay more. You get very few, from your own academy and a handful of other places, and each one changes how a plane earns.

## What's already locked

- Getting pilots: your own academy (research), milestone unlocks, a rare store, and Miles. Rare and pricey, all the same to start, with upgrades later.
- The game assigns each pilot to one plane. You don't send them anywhere.
- A new pilot arrives on the next plane that lands, then stays.
- Which gate gets a pilot is random at first; choosing unlocks later as an upgrade.
- Miles buy pilots only in the rare pilot store, one a week.
- At a second airport, rested pilots get moved automatically.
- Still open: rest hours or stamina (issue), pilot upgrades or modules (later).
- On your first hour board: first pilot on day 2, the pilot academy in day 3 to week 1.

## Pilots and managers side by side

| | Managers | Pilots |
|---|---|---|
| Belong to | An **area** of one airport | A **plane** |
| How many | One per area, per airport | A few in the whole game |
| How you get one | Reach a milestone, then hire with cash | A milestone gift, your academy, a rare store, Miles only in that store |
| What they do | React to the lines in their area, and help while you're away | Make their plane's landings pay more |
| How they get better | Each one trains from level 1 to 10, with cash | One academy training line lifts every pilot together |
| Where you see them | A card at the top of their area, inside its toggle | The Pilots section of the Fly toggle |
| Do they rest | No | Yes, after a duty shift (open pick) |

```mermaid
flowchart LR
  subgraph Airport["One airport"]
    C["Check-in"] --> S["Security"] --> W["Waiting area"] --> G["Gate"]
  end
  G --> P1["Plane"]
  MC(["Manager"]) -.-> C
  MS(["Manager"]) -.-> S
  MW(["Manager"]) -.-> W
  MG(["Manager"]) -.-> G
  PI(["Pilot"]) ==> P1
```

## How you get pilots

```mermaid
flowchart LR
  D2["Day 2<br/>first pilot<br/>milestone gift, 300 flights"] --> W1["Week 1<br/>academy opens<br/>lab project"]
  W1 --> AC["Academy classes<br/>1 pilot per class<br/>12 h research"]
  W1 --> ST["Pilot store<br/>from 2,500 flights<br/>1 offer a week"]
  AC --> M2["Month 2<br/>second airport<br/>rested pilots rotate"]
  ST --> M2
```

| Source | When | Price (sample) |
|---|---|---|
| Milestone gift | 300 flights, around day 2 | Free |
| Academy class 1 | Lab project, 4 hours, after Gate 2 | $2,500 |
| Academy class 2 | Lab project, 12 hours, after academy training level 10 | $150,000 |
| Pilot store | Shows up once a week from 2,500 flights | Cash, or Miles |
| Later milestones | Every new airport | Free |

## What a pilot does

- **Landing boost:** their plane's landing pay is +10%.
- **Academy training:** one line of 20 levels, +2% landing boost a level for every pilot, $4,000 to start, about 28% more each level. At level 20 a pilot adds +50%.
- **Duty shift (open pick 2):** a pilot flies 30 flights, then rests for 20 minutes. Their plane still flies while they rest, without the boost. The rest clock runs while you're away. This gives a second pilot a job before you have a second plane.
- **Arrival:** a new pilot arrives on the next landing, as locked. The gate is random until "Choose which gate gets a pilot" is bought.

```mermaid
flowchart LR
  F["Flying<br/>+10% landing pay<br/>30 flights"] --> R["Resting<br/>20 minutes<br/>plane flies without boost"] --> F
```

## Where pilots show on screen

The upgrade screens are moving to four toggles: Arrive, Terminal, Board and Fly. Pilots sit in the **Fly** toggle, in a Pilots section that lists each plane, who flies it, their shift clock, and the academy training line. The academy itself is a lab project, as the upgrade sorter already has it.

## Open picks

My recommendation is first in each.

1. **What a pilot boosts:** landing pay +10% (my pick, simple and easy to see) / flights 10% shorter / a bit of both.
2. **Do pilots rest?** A duty shift of 30 flights, then 20 minutes of rest (my pick) / no rest at launch / a stamina bar that drains with each flight.
3. **How pilots train:** one academy line that lifts every pilot together (my pick, matches "all the same to start") / each pilot trains on their own.
4. **The first pilot:** a milestone gift around day 2, then the academy (my pick, matches your first hour board) / only from the academy.
5. **How pilots look:** a small cap badge on the plane's nose, no names (my pick, keeps the clean schematic look) / named pilots with ranks.
