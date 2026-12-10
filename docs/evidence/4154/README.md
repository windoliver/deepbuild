# #4154 on the reference Windows machine, 2026-12-02 and 03

Windows 11 ARM64 (10.0.28000), Node 24.22.3 and Python 3.13.1 with pytest 8.3.5 (a full install, no venv) first on `PATH`, Microsoft Defender's real-time protection on. Home paths are written `~`.

## The `passes-on-retry` plays

Each play copies this repo's `node_modules`, 18,792 files, into its checkout, and the gate's 8 s budget covers the snapshot, the checkout and that copy. The gate's own copy, `robocopy /E /SL /SJ /MT:16`, timed from a script, exit 1 (copied) every time:

| Where | One copy | Two at once |
|---|---|---|
| `C:` (NTFS) | 6.6 s | 11.9 s, 11.9 s |
| `D:` (a trusted Dev Drive, ReFS, Defender in performance mode) | 2.7 s | 3.4 s, 3.5 s |

`node packages/conformance/dist/bin.js gate run --case passes-on-retry`:

- `TEMP` on `C:`: claim and twin both INCONCLUSIVE, `snapshot over budget: 0 untracked files`.
- `TEMP` on `D:\tmp` as the Dev Drive made it: both INVALID, `has no run on the merge base`. The run's stderr: `opening D:\tmp\gk-…\checkouts\c-… for a run at low integrity failed with Windows error 5`. A new Dev Drive's root grants Authenticated Users Modify, not the full control setting a folder's integrity label needs.
- `TEMP` on `D:\tmp` with your account given full control of it (`icacls D:\tmp /grant <you>:(OI)(CI)F`, as `%LOCALAPPDATA%\Temp` grants): twin `PASS`, claim `INCONCLUSIVE — … failed and passed on its attempts`, as the fixture fixes.

The Dev Drive is `C:\DevDrive\deepbuild.vhdx` (60 GB, expandable), formatted with `format D: /DevDrv`. A startup task, `DeepBuild Dev Drive attach`, attaches it at boot.

## The corpus (tree `83d277c96d803c26380184e8097614e9715bdfc6` at both commits)

### At this branch's head `ce11d6d38` (main `1f1b4dc53`)

`tests/acceptance/1355/gate.test.ts`, unchanged, `TEMP` and `TMP` on `D:\tmp`, 2026-12-04 02:41–02:49 UTC, load 1% before and 2% after, 478 s ([gate-test-head.txt](gate-test-head.txt)): its first test passes, every one of the 94 plays whose verdict the fixture fixes getting that verdict, and its wrong-program test passes. Its second test is BLOCKED on the Mac's record, #4361's.

### At main `fba7ba946`

`tests/acceptance/1355/gate.test.ts`, unchanged, `TEMP` and `TMP` on `D:\tmp`:

- 07:41 UTC: its first test differed on `reporting-root-conftest twin` (INVALID). The `python3` first on `PATH` was a venv's, which the command check refuses: `uncounted: venv python3: name the venv's program by its path`. Not a reading of the gate.
- 07:52–08:01 UTC, load 2% before and 1% after, 515 s ([gate-test-run.txt](gate-test-run.txt)): its wrong-program test passes. Its first test differs on 1 of 94 plays: `spec-red-on-base claim: Windows INVALID, the Mac BLOCKED`; the reason isn't kept, and #4620 follows it. Its second test is BLOCKED on the Mac's record, #4361's.

`node packages/conformance/dist/bin.js gate run` over the whole corpus right after, the kit judging every play's verdict and the reasons it names: 107 of 107 lines PASS twice, 08:01–08:08 ([kit-corpus-0801.txt](kit-corpus-0801.txt)) and 08:09–08:15 ([kit-corpus-0809.txt](kit-corpus-0809.txt)). `spec-red-on-base` alone, twice, and three at a time, nine times: its claim BLOCKED, `inherited`, every time.
