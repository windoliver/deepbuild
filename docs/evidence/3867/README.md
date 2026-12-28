# #3867 hand run

`e2e-hand-run.png` is a real gnome-terminal window on the Spark's desktop (Linux aarch64, Node 24.22.0), captured at
2026-11-30T12:26Z. It shows the change at head `af4c63896` (merge base `9cfbd1cd7`), run inside one `throttle.mjs test`
grant. The hub's `dist` was built at that head by the run before it, `RESULT i3867-e2e` at 12:07Z (hub build exit 0, demo
exit 0, `admit.test.ts` 11/11).

What it runs:

- A short script that imports `admitOn` and `CLASS_MB` from the built `packages/hub/dist/admission.js`. It calls
  `admitOn` on the issue's own inputs (0.4 MB, `Infinity`) and on the cases near them, and prints what each call admits
  or why it was refused.
- `tests/acceptance/3867/admit.test.ts`.

What it shows:

- A declaration under half a megabyte is admitted on 1 MB.
- `Infinity`, `NaN` and `-Infinity` are refused, each by an error that names the value.
- Whole numbers, no declaration (the class's constant) and three clean peaks (the runs' 95th percentile) are admitted as
  before.
- The acceptance file passes 11 of 11.
- Every step exits 0, and no error is printed.
