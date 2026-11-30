# 0031: The host's tally

Status: accepted (#3827, for #1788). #3827's third criterion reads the lifecycle tally #1788 describes, and #1788 is open, so the part of the tally that criterion reads is built here. The rest stays #1788's.

- **The host writes it, and no package reports its own.** `packages/extension-host/src/tally.ts`, `tally`; `host.ts`, `Host.tally`. One row for each loaded package, by package and version, read from what the host itself holds for that load.
- **One count for each slot in the contract's slot list.** `HELD`. The rows are `hubSlots()`'s, named by method, and by method and variant where the list gives one. A slot of the list that `HELD` has no reading for gets no count, never 0, so a slot added to the list and not counted is seen as missing.
- **Beside the slots: its handlers and its schedules.** `handlers` is the event kinds its `deep.on` calls subscribed, since the host holds the kinds and the handlers stay with the package. `schedules` is the schedules the scheduler holds for it, each with its next run pending.
- **Its processes are the record's.** `running`. The count is the processes the supervisor recorded as tracked under the load's run and not yet as ended. A package the hub runs in its own process has no run and counts 0.
- **A sleeping package is counted as held.** Its slots, handlers and schedules read as they did while it ran, and its processes read 0 (see [0030](0030-a-sandboxed-packages-process.md)).
- **Left to #1788.** Its keymap chords, which the app holds and this host doesn't; its calls under way; its leases; a version staged beside the one in use; and the kit part that compares the tally with its baseline after each move.
