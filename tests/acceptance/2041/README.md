# Acceptance tests for #2041: listing descriptions that say something

Written first, blind, from issue #2041 (its Scope and five acceptance criteria), the design sections it links
(canvas primitives: Registry and seal: registries, the paragraph from "An entry with no description carries none";
Canvas module; technical design: the `deep_kinds` part of Five ways in, all onto the same core) and base commit
`6f374693a`, by a job that saw no implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft. One test per criterion, no comments.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node --test --test-concurrency=1 tests/acceptance/2041/ac1-undescribed-entry.test.mjs tests/acceptance/2041/ac2-restated-and-copied.test.mjs tests/acceptance/2041/ac3-length.test.mjs tests/acceptance/2041/ac4-dump-counts.test.mjs tests/acceptance/2041/ac5-kind-line.test.mjs
```

Each file builds `deep-show` in this checkout with `cargo build --locked --bin deep-show --no-default-features
--features core,<feature>` (the core build set and one test feature below), copies the binary to a temporary folder
and runs it from there; a failed build fails the test `BLOCKED` with cargo's error. Run them one at a time: each
feature's build replaces the last one's binary in `target/debug` (`lane.json`).

## Tests and criteria

| File | Criterion | Surface |
|---|---|---|
| `ac1-undescribed-entry.test.mjs` | AC1 | `test-bare`: `deep_kinds list` (registry `test.bare@1`) gives `knob` no description; the `deep_kinds sheet` line for it is `- knob (test.bare@1)` (with its example hash, if any) and nothing more; the dump counts `test.bare@1` described 0 of total 1; the lane with `test.bare@1` recorded at 0 exits 1 with a FAIL line naming `knob` and leaves the counts file as it was; the lane planted `raises_recorded_count` doesn't |
| `ac2-restated-and-copied.test.mjs` | AC2 | the lane on the dump of `test-rounded-restated` exits 1 with a FAIL line naming `test.rounded_rect@1`; on `test-rounded` exits 0 with no FAIL line; on `test-rounded-copied` exits 1 with a FAIL line naming `test.rounded_rect@1` and `test.rounded_square@1` |
| `ac3-length.test.mjs` | AC3 | the lane on the dump of `test-long-descriptions` exits 1 with a FAIL line naming `test.long.over@1` and `201`, and no FAIL line naming `test.long.fits@1` |
| `ac4-dump-counts.test.mjs` | AC4 | `test-bare`: every registry of `deep-show kinds --dump` carries integers `described` and `total`, `total` its entry count and `described` the count of its entries carrying a `description`, and `knob` carries none; the dump planted `counts_generated_sentence` fails that check, naming `test.bare@1` and `knob`; the lane with `test.bare@1` recorded one above its real count exits 1 with a FAIL line naming `test.bare@1` and saying `stale` |
| `ac5-kind-line.test.mjs` | AC5 | `test-bare`: `deep_kinds list` (registry `kind@1`) and the dump give `test.bare.tile@1` no description and `text@1` the description `shaped text in a box`; the dump's `kind@1` counts `described` over its entries, `test.bare.tile@1` not among them; the listing and dump planted `keeps_generated_kind_line` fail that check, naming `test.bare.tile@1` |

In every lane run the counts file records, for each registry of the dump, the number of its entries carrying no
`description`, except where a test says otherwise. The test reads that count from the dump's entries, not from its
`described`.

## Names this suite chooses

### Test features of `deep-show`

Each a feature of `crates/deep-show/Cargo.toml` that pushes its module from `crates/deep-canvas-test-modules`, as
the `test-*` features of #200 and #412 do; no shipped build holds one. Each built with the `core` build set.

- `test-bare`: module `test.bare` (1.0.0, no dependencies). It declares the registry `test.bare@1`, filled by canvas
  modules, with whatever kit rule, planted wrong entry and `since` the seal asks for, and fills its one entry `knob`.
  It registers the kind `test.bare.tile@1` (family `test`, name `bare.tile`) with two number params, `width` then
  `height`, and no description.
- `test-rounded-restated`: module `test.rounded`. It registers the kind `test.rounded_rect@1` (one param of any kind),
  described `Rounded rect`.
- `test-rounded`: module `test.rounded`. It registers `test.rounded_rect@1` as above, described
  `A rectangle with rounded corners`.
- `test-rounded-copied`: module `test.rounded`. It registers `test.rounded_rect@1` as above, described
  `A rectangle with rounded corners`, and its sibling `test.rounded_square@1` (one param), described
  `A rectangle with rounded corners` too.
- `test-long-descriptions`: module `test.long`. It registers `test.long.over@1` and `test.long.fits@1` (one param
  each). `test.long.over@1` is described in these 201 characters:

  `A box the length check draws, with a line that runs one character past the last one the lane allows, so its count of characters sits just over the cap and the lane fails it, naming that length in full.`

  and `test.long.fits@1` in these 200:

  `A box the length check draws, with a line that runs to the very last character the lane allows and stops there, so its count of characters sits exactly on the cap and the lane passes it as it is, too.`

### Planted programs

- `deep-show run --planted counts_generated_sentence` and `deep-show kinds --dump <dir> --planted
  counts_generated_sentence` (a name `Planted::named` in `crates/deep-show/src/kinds.rs` takes): the listing that
  gives an entry with no description the sentence `an entry of <registry>, from <module>` and counts it as described.
- `--planted keeps_generated_kind_line`, taken the same way: the listing that keeps the per-kind generated line,
  `a kind (<module>): <param names>`, for a kind with no description.
- The lane's `--planted raises_recorded_count`: the lane that, finding a registry with more entries without a
  description than its recorded count, writes the real count into the counts file itself and passes.

### The lane

The description lane doesn't exist on the base. This suite runs it as a command of the listing lanes' script:

```sh
node scripts/canvas-closures.mjs descriptions --listing <dump> --counts <file> [--planted raises_recorded_count]
```

- `--listing` names a `deep-show kinds --dump` file, as `fields --listing` does; `--counts` names the counts file in
  place of the checked-in one: a JSON object of registry name to the number of its entries with no description.
- Its output is the script's: one `FAIL descriptions: <what>` line a finding and `PASS descriptions: ...` when there
  is none; exit 1 on a finding, 0 without.
- A finding about an entry's description names the entry; a description longer than 200 characters names its length
  in characters; one equal to another's in the same registry names both entries; an entry without one past the
  recorded count names the entry; a recorded count above the real one names the registry and says `stale`.

### The dump and the listing

- Each registry of `deep-show kinds --dump` carries `described` and `total`, and each of its entries carries
  `description`, a string, when it has one and leaves it out when it has none, so the counts can be taken over the
  dump's own entries.
- In `deep_kinds list` an entry with no description has no `description` (left out or null). Its sheet line is the
  base's line without the `: <description>` part: `- <name> (<registry>)`, then ` [<12 hex>]` when it has an example.

## On the merge base

`BASE-FAILURE.txt` is the run at `6f374693a`. As committed, every test fails at its first `cargo build`: the base
has none of the five test features, so no assertion runs there. The base's lane script answers `descriptions` with
`BLOCKED` and exit 3. A run with the three fixture modules the tests build first laid into the base as scratch edits,
to reach each assertion on the base's listing, got no build grant within the hour and is `INCONCLUSIVE`; the record
says what the base's source gives each criterion instead, read and not run:

- AC1 would fail at its first assertion: `one_shape` lists `knob` with `an entry of test.bare@1, from test.bare`.
- AC5 would fail at its first check: `kind_description` lists `test.bare.tile@1` with
  `a kind (test.bare): width, height`.
- AC4 would fail on every registry: the base's dump carries no `described`, `total` or entry `description`.
- AC2 and AC3 would fail at the lane's exit 3.

Once the build exists, `TWINS-RUN.txt` should record this suite's run on it: each test passing, with its plants
(`raises_recorded_count`, `counts_generated_sentence`, `keeps_generated_kind_line`) run inside the tests themselves and
failing them as their criteria say.

## Not tested here

- The lane's run on main's full listing with the checked-in counts file, and the per-registry counts it prints (the
  issue's Proof line): no criterion names its output, so the lane runs here only on the core build with a test
  module, against counts the test writes.
- "A drawn kind with no registry entry is counted in the kind registry like any other": AC4's check counts every
  entry the dump's `kind@1` holds, drawn kinds among them, but no test names one.
- The lane's empty-description rule and the words `a`, `an`, `the`, `of`, `entry`, `kind` of the restating rule: no
  criterion has a fixture for them.
