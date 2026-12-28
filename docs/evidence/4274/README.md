# #4274: logic.provenance in deep_run

The real `deep-show run` (`target/debug/deep-show` at this branch), one claim with one `{check: {kind: "logic.provenance"}}` requirement on #932's fixture crate, presented and then judged with a `verdict` call. The runner job `scripts/rebuild.mjs` rebuilt the crate on this Mac (macOS arm64) and in the pinned linux/amd64 container. Both built the same module.

`rows.json` holds each case's whole row; `rows-1.png` and `rows-2.png` show each row's result and the check's report.

| Case | What the claim gives | Row |
| --- | --- | --- |
| pass | #932's fixture, its source declared, rebuilt on both hosts | PASS |
| hash_mismatch | the planted `rules.rs` module named as the program | FAIL, `hash_mismatch` naming both hashes |
| no_source | the program with no source | BLOCKED with #932's ask |
| no_claim_commit | a claim with no repo or commit | BLOCKED: give the claim its repo and commit |
| carried_receipt | a receipt in the requirement | INVALID, `carried_receipt` |
| old_key | the store also holds a receipt under another build key | INVALID, `old_key` |
| differs | the two hosts' receipts name different modules | INCONCLUSIVE, first differing section `code` |
| forged_rebuilds | the agent's own `rebuilds` readings name the planted module as rebuilt | FAIL: the hub reads the store itself |

For `old_key` and `differs`, the runner's store was copied and edited: one receipt copied under a made-up key, and the Linux receipt's module set to the planted module.

`failing-first.txt` is the failing run of `an_invalid_logic_provenance_row_carries_the_checks_report` (`crates/deep-show/tests/logic_canvas.rs`) before INVALID rows kept the check's report.
