# Twins for the 4373 tests

`#4373.59e918c8` (AC1) and `#4373.bfbde832` (AC4) fail on the merge base at their assertions, so they need none.
`#4373.1fe1dc3f` (AC3) compares against the merge base's runner itself. `#4373.b1ca8919` (AC2) passes on the merge
base, whose Playwright driver already refuses ambiguous locators and marks a secret in a plain field, so it names
the two wrong programs the criterion itself names.

| Criterion | Twin | The planted fault | Tests it fails |
|---|---|---|---|
| `#4373.b1ca8919` (AC2) | `first-match` | a role locator resolves to its first match (`.first()`), so `click: { role: button }` on `/errors`, which has three buttons, clicks "One" and the step passes | `locators.test.ts`'s ambiguity test, at its assertion (`press` passed and `after` ran) |
| `#4373.b1ca8919` (AC2) | `secret-field-ignored` | a secret filled into a field whose `type` isn't `password` no longer marks the run's redaction `incomplete` | `locators.test.ts`'s secret test, at its assertion (the `user` and `sign-in` screenshots read `complete`) |

Each twin is its wrong lines in `lines.json`, laid over the merge base's
`packages/checks-journey/runtime/driver.mjs`. The Rust CDP runner the issue asks for replaces that file
(`crates/deep-journey-cdp/`), so on the change the `find` lines no longer match and the before lane reports the twin
stale. The implementing agent doesn't edit these files; a stale twin goes to this job's redraft, which writes the
same two faults against the change's own lines (the line in the new resolver that refuses a second match, and the
line that marks a non-password secret field). The faults stay as described above.

Checked by hand at the base (each laid, `locators.test.ts` run, the driver restored):

```
first-match:          × ... fails its step naming the three ... — AssertionError: each step's outcome
secret-field-ignored: × ... marks the screenshots from that step on and the video incomplete — AssertionError: each step's screenshot
```
