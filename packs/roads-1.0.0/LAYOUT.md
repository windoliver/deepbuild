# roads@1's layouts

Every address is a byte offset in the caller's memory, every number little-endian, every angle in radians and every
length in metres on the map's plane, x east and y south.

## The calls

| Call | What it does |
| --- | --- |
| `graph(s: i32, g: i32)` | Opens the library's state at `s` on the table at `g`. Called once, in the program's `init`. |
| `vehicle(s: i32, lane: i32, before: f64, speed: f64, class: i32)` | Seats one vehicle in `lane`, its nose `before` m before the lane's end, at `speed` m/s. Called after `graph` and before the first step. |
| `go(s: i32, k: i64, o: i32)` | Steps the traffic to step `k` and writes every array at `o`, the program's write region. Step 0 writes the seated vehicles where they stand. |

The state is the library's own. It begins at a multiple of 8 and holds no pointer out of itself but the table's
address, so a checkpoint restores it. The reference library's takes 64 bytes, 64 a lane or connector, 16 a junction,
16 a counted entry, 8 a track, and 292 a vehicle slot.

Declare only the memory pages that the arrays, the table and the state fill: the canvas copies a program's whole memory
at every step, and in a web page 16 MiB of it takes about 50 ms. A table that doesn't fit is refused with the byte it
ends at. The 6 × 4 grid of the acceptance tests, with 176 slots, fits in 10 pages.

## The arrays `go` writes

`n` is the item's `max_vehicles`. The table holds each array's place, so an item may declare them in any order.

| Array | Type | What it holds |
| --- | --- | --- |
| `pos` | vec2 × n | The middle of the vehicle on the map, in map units |
| `heading` | f64 × n | The way it faces: 0 along x, a quarter turn along y |
| `speed` | f64 × n | m/s |
| `class` | i32 × n | Its class's place among the item's `classes`, sorted by name |
| `state` | i32 × n | 0 driving, 1 waiting at a light, 2 queued, 3 dwelling. One that picks up speed or pulls in to its own stop is driving |
| `lane` | i32 × n | Its lane's index in the table; from the table's number of lanes on, a connector's |
| `alive` | bool × n | Whether the slot holds a vehicle: 1 or 0, in 4 bytes |
| `entered`, `left` | i32 | Vehicles that came in, seated ones among them, and that drove out, since the start |

A slot that isn't alive reads 0 in every array. Vehicles take slots in order from 0; one that has left is given out
again after every other free slot.

## The table: roads.table@1

The check builds it from the item's `roads` field and carries it as asset 0, so a program that exports `assets_at`
finds it 4 bytes on. Rows sit back to back in each section, whose place the header gives from the table's start.

Header, 168 bytes:

| At | Type | Field |
| --- | --- | --- |
| 0 | u32 | lanes |
| 4 | u32 | connectors |
| 8 | u32 | junctions |
| 12 | u32 | counted entries |
| 16 | u32 | tracks |
| 20 | u32 | vehicle slots |
| 24 | u32 | steps between a vehicle's looks at the next lane |
| 28 | u32 | lanes that end at a junction |
| 32 | f64 | seconds a step |
| 40 | i64 | flicks a step |
| 48 | u64 | seed |
| 56 | f64 | map units a metre |
| 64 | u32 × 15 | where each section starts: paths, points, bars, moves, edges, junctions, approaches, phases, entries, rates, classes, tracks, hops, stops, times |
| 128 | u32 × 9 | where each array starts in the write region, in the order above |

A path is a lane or a connector, the lanes first. 80 bytes:

| At | Type | Field |
| --- | --- | --- |
| 0 | f64 | length |
| 8 | f64 | speed limit, m/s |
| 16 | u32 × 2 | first point, points |
| 24 | i32 × 2 | a connector's lane in and lane out, or −1 |
| 32 | u32 × 2 | a lane's first connector out, connectors out |
| 40 | i32 × 2 | the lane to its left and to its right, or −1 |
| 48 | u32 | a lane's edge, or a connector's movement |
| 52 | i32 | the junction a lane ends at or a connector crosses, or −1 at a boundary |
| 56 | u32 × 2 | a connector's first bar, bars |
| 64 | u32 | a bit for each phase that lets the connector go; 0 where no light stands |
| 68 | u32 | 1 on a one-way street |
| 72 | f64 | metres at a lane's start that vehicles turning into other lanes sweep, where none may stop; or seconds a connector gives way by to one that came as early |

| Row | Bytes | Fields |
| --- | --- | --- |
| point | 56 | f64 x, y, distance along the path, unit way x and y to the next, its heading, the speed limit there: the bend's own, or one that slows in time for the next bend |
| bar | 16 | u32 the other connector, u32 1 where both start from one lane, f64 how far that one's rear must be along before this one may start |
| move | 8 | f64 the share of the approach that takes this movement or one before it |
| edge | 16 | u32 first lane, lanes, first movement, movements |
| junction | 16 | u32 first phase, phases, 0 of them where no light stands, i64 the cycle in flicks |
| approach | 4 | u32 a lane that ends at a junction |
| phase | 24 | i64 when its green, its amber and its all-red end, in flicks from the cycle's start |
| entry | 32 | u32 edge, first rate, rates, its key for the seed, f64 seconds a rate holds, u32 class, 0 |
| rate | 8 | f64 vehicles a second |
| class | 64 | f64 length, share of the limit it drives at, headway T, a, b, least gap s0, 1 / (2 √(a b)), width |
| track | 40 | u32 first hop, hops, first stop, stops, its lane at the start, class, first time, times, f64 headway or 0 |
| hop | 4 | u32 the connector taken at the next junction |
| stop | 16 | u32 lane, steps it dwells, f64 where the nose stands along the lane |
| time | 8 | f64 seconds |

## How the check lays the roads

A street's lanes are 3.5 m wide and sit side by side about its line, the way they drive on the right. A lane ends at its
stop line, short of the junction by half the widest crossing street and 5 m for the corner. Each movement allowed gives
each lane that may take it a connector to a lane out.

A vehicle is a rectangle whose nose keeps to its path. It points there from the point of the path one length back, so the
rear of a long one cuts a corner. The check drives the shortest and the longest vehicle that use each connector along it:

- A stop line moves back until whoever waits there is clear of every vehicle that turns past.
- Two connectors bar each other where their vehicles would touch.
- The start of a lane that vehicles turning into others sweep is kept clear of any that would stop there.
- A street too short for its longest vehicle to stand clear of the junctions at both ends is refused.

A corner in a line is rounded to a curve its lanes can keep to. Where the longest vehicle would still leave its lane, the
corner is a junction of its own with one connector a lane; nearer a junction than two vehicle lengths, it is part of that
junction.
