# #1649 criterion 3, blind redraft: the Needs-you row

Written blind from the issue body, the design sections `node scripts/design-section.mjs --issue 1649` prints, the
"Wrong programs" paragraph of docs/technical-design.md and the base's source for its surfaces, at efa050ea8d.

## What it runs

`row.test.ts` (`#1649.bc21a6ee`), in one vitest process with its HOME and PATH set to a temp home:

- the record a setup that found no Codex leaves: `~/.deepbuild/claude-hooks.json` and no `codex-hooks.json`;
- a stand-in `codex` script, alone on PATH, dated as when it appeared, then three Codex session files under
  `~/.codex/sessions/`, one dated before it appeared and two after, with no hook event in the record;
- a real record and asks store, and the hub's own `DoctorTasks`, whose `tick()` raises the doctor's item as an ask.

It reads the open Needs-you ask for `doctor codex.hooks` (shown by `needsYou()`) and its question, why and steps as
raised, and asserts they read "2 Codex sessions ran unwatched", name both later sessions and not the earlier one. A
failure names the sessions, with the temp home written as `~`.

Nothing builds or runs deep-hook: no setup runs, the record names `deep-hook` only in its Claude Code entry, and PATH
holds the stand-in `codex` alone. No hub, app or cargo build runs.

## Wrong programs

`twins.json` names four planted twins, each kept as its wrong lines:

- `row-says-the-fix-not-the-evidence`: the row is raised with the item's fix as its why, not its evidence
  (`packages/hub/src/doctor-tasks.ts`), so it says nothing of the sessions.
- `row-keeps-the-first-clause`: the row keeps the evidence's first clause alone, dropping the count and names
  (`packages/hub/src/doctor-tasks.ts`).
- `counts-sessions-before-codex`: the doctor counts every session file, the one before Codex appeared too, so it reads
  3 (`packages/hub/src/doctor.ts`).
- `since-the-bin-folder-changed`: the doctor dates Codex's appearance by its folder's last change, not the binary's, so
  the row shows none (`packages/hub/src/doctor.ts`).
