# Acceptance tests for #1072, its web criterion: the input examples in the web player

Written blind from issue #1072, the issues it builds on (#945's web criterion, #541, #172) and the base commit
`6ce58701fd`. The surfaces are #945's suite helpers (`deep-show run`, its `deep_kinds gallery` listing, the `logic`
and `export` calls) and #172's headless Chrome, `Server` and `Tab`. An input example is a ladder example named
`input_NN_<idea>`; one whose document has a control of `kind: device` is left out, since the web player has no capture.

| Criterion | Test |
|---|---|
| `#1072.85bb15f7` | `web.test.ts`: each input example without a device control, opened from a web player link in headless Chrome, has the app's step hashes at steps 300 and 600 |
| `#1072.85bb15f7` | `web.test.ts`: each input example's row lists web as PASS, FAIL or BLOCKED with one ask naming #172 |
