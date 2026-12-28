# Acceptance tests for #5893: popup's kit holds law 5 at seed 138, and the ledger records it

Issue #5893: the canvas kit at seed 138 fails popup's `patch_fuzz` on law 5 (the incremental check of a patched revision differs from a full check), while the committed `crates/deep-show/kit-ledger.json` still records popup PASS at digest `31225e1e…`.

Written blind on December 17, 2026, at the base `2845276cd0`, by a job that saw only the issue and the base tree. The issue links no design section. Per AGENTS.md the implementer doesn't edit these files; a dispute goes to a blind redraft.

## What was read

- The issue (23 lines): its account, the Reproduce block and two criteria.
- At the base: `scripts/canvas-kit.mjs` (the kit call it makes and where it writes the ledger), `scripts/lease`, `scripts/throttle.mjs`'s no-grant lines, `crates/deep-show/src/kit/mod.rs` (`KitCall::parse`: `seed` defaults to 138, `patch_seed`, `ledger`; the reply's `modules[].parts[]`; a ledger is written only by a run with no `parts` and no `twins`, and holds only the modules run), `crates/deep-show/src/kit/fuzz.rs` (`patch_fuzz`'s `stats`: `accepted`, `laws["5"] = {checked, failed}`, `digest` over the drawn patches), `crates/deep-show/src/kit/ledger.rs`, and the committed ledger's `popup` row.

## Files

| File | What it runs |
|---|---|
| `popup-kit.test.mjs` | builds `deep-show` once through `scripts/lease cargo build --locked --bin deep-show`, copies the binary out of the target folder, then one `deep-show run` with three `kit` calls on popup |

No `lane.json`: the suite writes nothing in the checkout and its build waits for the build grant like any other.

## Criteria and tests

| ID | Criterion | Test |
|---|---|---|
| `#5893.2d1acba5` | The kit's popup module passes `patch_fuzz` at seed 138, and the replay above holds law 5. | *popup passes patch_fuzz in the kit at seed 138, and the replays of patch seeds 6757756991705043 and 2222552297067757 hold law 5* |
| `#5893.66a85955` | `crates/deep-show/kit-ledger.json` records popup's verdict from that run. | *the committed kit ledger's popup record is the one popup's whole kit run at seed 138 writes* |

## Expected values, from the issue

- Kit seed 138; the replayed patch seed `6757756991705043`, whose drawn patches hash to `a7a5abae586228e32a4403976c32e45d6a1b364bd44a6740a8cb8eba7b57e351` and are accepted; the second failing patch seed `2222552297067757`.
- Law 5 after the fix: `failed` 0. For each replay `{checked: 1, failed: 0}` (the issue reads `checked 1, failed 1` now).

## Readings where the issue leaves a choice

1. **"Passes `patch_fuzz` at seed 138".** The kit call `{"call": "kit", "modules": ["popup"], "seed": 138, "ledger": <copy>}`, every part on the default backends, as `scripts/canvas-kit.mjs` runs it but for popup alone. Its `patch_fuzz` part reads `PASS`, ran every sequence it declared, checked law 5 at least once and failed it never. Other parts' verdicts are criterion 2's business.
2. **"The replay above holds law 5".** `{"call": "kit", "modules": ["popup"], "parts": ["patch_fuzz"], "patch_seed": 6757756991705043}`: its stats `digest` is the issue's patch digest (the same patch is drawn, so the fix is not a different draw), one patch is accepted, and law 5 reads `checked 1, failed 0`. The issue's second seed, `2222552297067757`, is replayed the same way in the same test and must read `checked 1, failed 0`.
3. **"Records popup's verdict from that run".** `scripts/canvas-kit.mjs` writes every module into the tracked ledger, so the suite runs the kit on popup alone with `ledger` set to a file in a temporary folder. The committed ledger's `popup` record must equal the written one field for field: version, digest, verdict and every part's verdict. A popup-only run writes the same popup row a whole-kit run does (each module's parts run alone).

## Run

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/5893/popup-kit.test.mjs
```

Node 24, cargo with the workspace's dependencies fetched. `CARGO_TARGET_DIR` is honored. The build waits at most `DEEP_LEASE_WAIT` minutes (5 unless set) for its grant; with none it throws `INCONCLUSIVE: …`. The temporary folder is removed after the run.
