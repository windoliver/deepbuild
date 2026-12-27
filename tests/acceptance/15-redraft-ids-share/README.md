# #15 blind acceptance redraft: sharing criteria with IDs in the titles

Written from issue #15's body, `AGENTS.md`, `docs/technical-design.md` (Evidence, Privacy) and base commit
`cc45e8cc9a`, without reading any implementation of the evidence store or the first draft's test files. It
tests the surface `tests/acceptance/15/README.md` defines ("The surface under test"), imported from
`packages/evidence/src/index.ts`, and imports `tests/acceptance/15/helpers.ts` read-only.

## What was read

The issue body; `tests/acceptance/15/README.md`, `helpers.ts` and its fixture list; `scripts/proof-change.mjs`
(`TAG`, `criterionId`) and `scripts/proof-runs.mjs` (caught-error assertions); this folder's form from
`tests/acceptance/5416-redraft-ids/`. Each ID was recomputed from the issue's criterion line (SHA-256 of the
trimmed text with white space collapsed, first eight hex).

## Criteria to tests

| Criterion (short) | ID | Tests in `sharing.test.ts` |
|---|---|---|
| Incomplete or unknown redaction, or a license that doesn't allow the share, never leaves in an export, a report or a post without your yes | `#15.478ac9f7` | nine cases (three reasons × export, report, post): one ask naming hash and destination, withheld and not delivered on no, delivered byte for byte on yes; plus a complete, freely licensed file going with no ask |
| An agent-stored file asks once per hash and host; a journey screenshot goes; a path is refused unread | `#15.65238b5b` | one ask naming hash and host with nothing delivered while it is open; the same pair asks nothing after yes; another host asks again; a journey screenshot goes with no ask; a request naming a stored file's path, a hash and a path, or a path that doesn't exist is refused with code `refused`, asking and delivering nothing |

## How to run

From the checkout root: `npx vitest run tests/acceptance/15-redraft-ids-share/`. Not run by this job; only
type-checked.

## Planted wrong programs each test must fail on

`#15.478ac9f7`:
- A store that checks only redaction, never the license: the license case delivers on no; the message names the hash, "license that does not allow the way it is shared" and the share.
- A store that holds back only exports: the report and post cases deliver on no, naming the hash and the share.
- A store that treats `unknown` as cleared: the unknown cases deliver on no, naming the hash.
- A store that refuses such files even after your yes: "did not go out after your yes", naming the hash.

`#15.65238b5b`:
- A store that asks twice for the approved pair (no memory of the yes): "the store asked twice for <hash> to <host>".
- A store that sends the agent's file before the answer (delivers, then asks, or asks without awaiting): "agent file <hash> went out before your answer".
- A store that remembers a yes by hash alone: "<hash> to <other host> must ask again, once".
- A store that takes origin from the call (`origin: 'deepbuild'` in the request) and never asks: "the send of agent file <hash> returned without asking".
- A store that asks for every file: "journey screenshot <hash> raised an ask".
- A store that reads a path before refusing it: the missing path rejects with a read error, not `refused`, naming the path; one that serves a path delivers the file, naming the path.
