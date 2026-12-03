# Twins for the 4373 tests

`#4373.59e918c8` (AC1) and `#4373.bfbde832` (AC4) fail on the merge base at their assertions, so they need none.
`#4373.1fe1dc3f` (AC3) compares against the merge base's runner itself. `#4373.b1ca8919` (AC2) passes on the merge
base, whose Playwright driver already refuses ambiguous locators and marks a secret in a plain field, so it names
the two wrong programs the criterion itself names.

| Criterion | Twin | The planted fault | Tests it fails |
|---|---|---|---|
| `#4373.b1ca8919` (AC2) | `first-match` | a role locator resolves to its first match (`.first()`), so `click: { role: button }` on `/errors`, which has three buttons, clicks "One" and the step passes | `locators.test.ts`'s ambiguity test, at its assertion (`press` passed and `after` ran) |
| `#4373.b1ca8919` (AC2) | `secret-field-ignored` | a secret filled into a field whose `type` isn't `password` no longer marks the run's redaction `incomplete` | `locators.test.ts`'s secret test, at its assertion (the `user` and `sign-in` screenshots read `complete`) |

Each twin is its wrong lines in `lines.json`, laid over a file of the change. They were first written against the
merge base's `packages/checks-journey/runtime/driver.mjs`. The change replaces that file with the Rust CDP runner
(`crates/deep-journey-cdp/`), so those `find` lines matched nowhere and the before lane reported both twins stale.
The implementing agent doesn't edit these files.

On December 2, 2026, this job's redraft wrote the same two faults again, blind, against the change at commit
`fca1a04f0`:

- `first-match` edits `crates/deep-journey-cdp/src/page.js`, line 156, the role branch of the resolver `own`. It
  keeps only the first element (`.slice(0, 1)`), so the probe counts one match and the click goes through, where
  `refusal` would name `3 elements`.
- `secret-field-ignored` edits `crates/deep-journey-cdp/src/act.rs`, line 325, the condition in `act_inner` that marks
  the run's redaction `incomplete` when a secret goes into a field whose `type` isn't `password`. It never holds
  (`if false && …`).

Checked by hand at `fca1a04f0` (each laid, the engine built with `cargo build --offline -p deep-journey-cdp`,
`locators.test.ts` run with `--reporter=verbose`, the file restored):

```
first-match:
 × locators.test.ts > #4373.b1ca8919 a click whose locator matches three buttons fails its step naming the three and runs nothing after it, while the same journey naming its button passes 2342ms
 ✓ locators.test.ts > #4373.b1ca8919 a secret typed into the plain Username field marks the screenshots from that step on and the video incomplete 628ms
AssertionError: each step's outcome: expected [ [ 'open', 'passed' ], …(2) ] to deeply equal [ [ 'open', 'passed' ], …(2) ]

secret-field-ignored:
 ✓ locators.test.ts > #4373.b1ca8919 a click whose locator matches three buttons fails its step naming the three and runs nothing after it, while the same journey naming its button passes 5498ms
 × locators.test.ts > #4373.b1ca8919 a secret typed into the plain Username field marks the screenshots from that step on and the video incomplete 590ms
AssertionError: each step's screenshot: expected [ [ 'open', 'complete' ], …(2) ] to deeply equal [ [ 'open', 'complete' ], …(2) ]

the change, unplanted:
 ✓ locators.test.ts > #4373.b1ca8919 a click whose locator matches three buttons fails its step naming the three and runs nothing after it, while the same journey naming its button passes 2785ms
 ✓ locators.test.ts > #4373.b1ca8919 a secret typed into the plain Username field marks the screenshots from that step on and the video incomplete 699ms
      Tests  2 passed (2)
```

In `first-match`'s run the received outcomes were `press` passed and `after` passed. In `secret-field-ignored`'s run
the `user` and `sign-in` screenshots read `complete`.
