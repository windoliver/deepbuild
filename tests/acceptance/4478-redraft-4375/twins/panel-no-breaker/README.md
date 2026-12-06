# panel-no-breaker

The wrong program: the strike count never trips, so every crash loads the same panel again.

After the 3rd crash `panel_state` answers `live` on v2 with `crashes: 3`, so the rollback test fails at "the 3rd crash
quarantines v2 and rolls back to v1" and the no-`v1` test at "the 3rd crash quarantines the panel with nothing to roll
back to".

This folder holds no lines yet. The in-process breaker that #4375 ports isn't known to this blind redraft, so its
lines can't be found here. A later redraft against the change writes this twin as a `lines.json` in the line form
(`tests/acceptance/1832/README.md`, "The line form"), as `tests/acceptance/4478/README.md` describes for the first
`panel-no-breaker`: the one line where the breaker asks whether this is the 3rd crash within 10 minutes, replaced so
it never is.
