# AC2 `#2958.db948145` on a planted wrong program (run fin6m)

AC2 ("with no config, `deep-app --hub-check` reaches the installed hub as before") passes at the merge base by its own wording. This reading shows its test fails on a wrong program.

- **Run:** one build grant, -j 1 on CPUs 0-3, in the detached tree `/var/tmp/prq/i2958/tree`:
  - head `483aa64ab41721011f33319fbf7f33d56f37337b`
  - origin/main `32fabf01290e7c20c5bfa3d8930de900a296ea3b`, at grant
  - merge-base `7f6646cc9a085d6908b490b9646038e393bdc13b`
  - step log: `status.txt`
- **The wrong program** (`mutant.diff`), `default-socket-elsewhere`, the same edit the first draft's twin named:
  - `address()` in `crates/deep-app/src/hub.rs` falls back to `~/.deepbuild/app/hub.sock` in place of `~/.deepbuild/hub.sock` when no `hub.address` is configured.
  - It was applied in the scratch tree only, never committed, and reverted after the run ("MUTANT reverted, crates clean").
- **The test:** `tests/acceptance/2958-redraft/hub-check.test.ts` › `#2958.db948145`, run alone with `-t db948145`.

| Program | Result | File |
| --- | --- | --- |
| head 483aa64ab | PASS | `m-head-ac2.txt` |
| head + `default-socket-elsewhere` | FAIL, see below | `m-mutant-ac2.txt` |

On the wrong program, `deep-app --hub-check` exits 1 with nothing on stdout. Its stderr reads "the hub at …/.deepbuild/app/hub.sock didn't answer: Io(… NotFound …)". The assertion that fails is "expected '' to match /^hub ok/m". So the test fails because the installed hub isn't reached, which is AC2's rule.
