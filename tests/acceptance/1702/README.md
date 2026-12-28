# #1702 acceptance tests, criterion 6: the preflight's fixture scan finds no ledger file, manual text or manual link in the public repo

Blind acceptance tests for windoliver/deepbuild#1702 ("Coverage ledgers: every page of each outside tool's manual has a
row, with evidence for done, an issue for missing and a reason for out of scope"), criterion 6 only. Written at base
`ae97037c24` from the issue, the design sections it links and the base commit alone; no implementation of #1702 was
seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Criteria 1 to 5 hold in the private oracle repo (`tools/check.py`, the snapshot script, the report) and aren't here.

## What was read

- The issue's body, and the design sections it links: How we know version 0 works (the parity suite: "Outside
  renderers can serve as optional local oracles from your own installs, through private runners kept outside the public
  repo") and What's decided ("Outside renderers as local test oracles": "no code or content of the tool enters the
  repo").
- `AGENTS.md`. At the base, for surfaces only: `scripts/fixture-scan.mjs` (#458), `scripts/studied-names.mjs` (a list
  kept as salted hashes), `scripts/lanes.mjs` (the `parity suite quick` lane runs `node scripts/fixture-scan.mjs` with
  no paths), `scripts/proof-runs.mjs` (twins), and the suites `tests/acceptance/458/suite/` and `5588/`.

## Criterion to tests

The ID is `#1702.` plus the first 8 hex of SHA-256 of the criterion's text, trimmed, whitespace collapsed.

| ID | Test (`public-repo.test.ts`, title start) | Planted twin |
|---|---|---|
| `#1702.d9f86bdc` | `a folder given to the scan holding a ledger at its private path, a line of a manual's text and a link into that manual fails, …` | `scan-knows-no-ledger` |
| `#1702.d9f86bdc` | `the scan as the preflight runs it, with no paths, names no ledger file, manual text or manual link in this checkout, …` | `scan-knows-no-ledger` |

`twins.json` maps the ID to its twin. `twins/scan-knows-no-ledger/scripts/fixture-scan.mjs` is the scan as it stood at
the base, its comments taken out: it reads secrets, local paths and names, and no ledger, manual text or manual link.
Both tests fail on it at their assertions, as they do on the base.

## The surface, and this job's choices

The issue names "the preflight's fixture scan" and no command, file or field for this criterion. The surface is the
base's: `node scripts/fixture-scan.mjs [<path> …]`, one line per finding,
`FAIL fixture scan: <file>:<line>: <what>`, exit 0 only with none. **Every name below that the issue or the base
doesn't give is this job's choice.**

1. **What a finding says.** `<what>` holds `ledger file` for a ledger, `manual text` for a manual's text and
   `manual link` for a link into a manual, in any case. A ledger's line number is the implementer's; the text's and the
   link's are the lines they're on.
2. **A ledger file** is planted at the issue's own private path, `doneright/oracles/ledgers/quillmere.json`, holding a
   tool, a release and three rows with the issue's fields: `path`, `section`, `status` (`done`, `missing`,
   `out_of_scope`), `what`, `evidence` and `issues`. These tests don't decide whether the scan knows a ledger by its path
   or by its rows; either finds this one.
3. **Manual text and manual links.** A scan can't know a manual without a list, and the public repo can't name a
   studied tool, so the scan keeps its manuals as the base keeps its names: a list of salted hashes under `scripts/`
   that names nothing, built from the private repo. **The implementer adds one made-up manual to it for these tests**,
   as #458's suite had a made-up name added:
   - its link: https, the host made of the made-up word `quillmere` and the reserved suffix `.example`, and the path
     prefix `/manual/`. Any link under it is a manual link; the test's link is to the page
     `/manual/4.2/modeling/lattice.html` there. The clean twin's link is to the same path on the host made of
     `brindlecove` and `.example`, which isn't on the list.
   - its text: one sentence of ten words and a full stop. Read in reverse, its words are `drift` `seams` `quillmere`
     `the` `before` `twice` `lattice` `vorrid` `each` `Tamble`. The test writes it whole as one line; how the scan
     matches text (the whole sentence, or runs of its words) is the implementer's. The clean twin's line is ten other
     words.
   The test puts the link and the sentence together at run time, and nothing committed holds either whole, so the
   checkout itself stays clean.
4. **"In the public repo".** The preflight runs the scan with no paths, so the second test runs it that way: once over
   this checkout, which must name no ledger file, manual text or manual link, and once in a scratch git repo holding
   the checkout's `scripts/` (tracked and untracked, not ignored) and the plants, at `doneright/oracles/ledgers/` and
   `docs/coverage/`, outside every folder the base's fixture list names. So the scan's lists live under `scripts/`, and
   its no-path run covers every file of the repo for these three. A scratch repo of the whole checkout took over three
   minutes to copy under load, so only `scripts/` is copied.
5. **What these tests don't read.** Without a built `deep-show` the no-path run reads BLOCKED on the kit's manifest
   (#458). That line, and every other line that isn't about a ledger file, manual text or a manual link, is outside
   this criterion: the second test reads only those, and needs no cargo build.

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1702 --testTimeout=600000
```

Node built-ins, git and vitest only: no cargo build, no GPU, no network. Each test writes into its own temporary
folders and deletes them. `BASE-FAILURE.txt` is the run at the base.
