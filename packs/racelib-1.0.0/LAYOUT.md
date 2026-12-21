# race.lib@1's layouts

`step(s, t, q, c, o)` takes five addresses in the caller's memory and returns the number of cars it wrote, or a number below 0 when it refuses the course. Every number is little-endian; `f64` fields sit on 8 bytes. The host builds `t`, the item's asset 0, from its `race`; the program fills `q` and `c` and reads `o`.

## `s`: the library's state

65,536 bytes, zeroed at `init`. What it holds is the library's own.

## `t`: `race.table@1`

| At | Type | Field |
| --- | --- | --- |
| 0 | u32 | P, the course's points, 3 to 7,680 |
| 4 | u32 | 1 when the line closes |
| 8 | f64 | the track's width, m |
| 16 | u32 | N, the cars, 1 to 16 |
| 24 | f64 | gravity, m/s² |
| 32 | f64 | the logic step's length, s |
| 40 | 64 × N | the cars |
| 40 + 64 N | 16 × P | the course's points, each x and z, f64, m |

The points sample the declared line evenly, at most 0.5 m apart; a closed line does not repeat its first.

A car: skill, drive_max (N), brake_max (N), line_error (m), wheelbase (m), its least wheel grip, steer_max (deg), each an f64, then 8 bytes of zero.

## `q`: the race's settings, 64 bytes

| At | Type | Field |
| --- | --- | --- |
| 0 | i32 | the player's car, or −1 |
| 4 | u32 | 1 for catch-up |
| 8 | f64 | look_ahead, m |
| 16 | f64 | gap, m |
| 24 | f64 | pass, m |
| 32 | f64 | lead, m |
| 40 | f64 | ease |
| 48 | f64 | push |
| 56 | u64 | the seed line_error is drawn from |

## `c`: the cars' readings, 40 bytes a car

x, y, z (m), yaw (deg) and speed (m/s), each an f64, as the bodies' outputs read.

## `o`: `race.out@1`, 704 bytes

| At | Type | Field |
| --- | --- | --- |
| 0 | f64 × 16 | drive, N |
| 128 | f64 × 16 | steer, deg |
| 256 | f64 × 16 | brake, N |
| 384 | f64 × 16 | lane, m to the left of the line |
| 512 | f64 × 16 | along, m from the course's first point, a line's length more each lap |
| 640 | i32 × 16 | state: 0 racing, 1 passing, 2 following, 3 waiting |
