# Dispute: the first draft's AC3 plant draws with no fallback under deep_shell

The first draft is the third test in `tests/acceptance/1592/replica.test.ts`, judged by `fallbackFailures` in
`tests/acceptance/1592/helpers.ts`. AC3 (#1592.edcecbf6): "A status mark draws with no font fallback. A planted glyph
fails".

Issue #4382 replaces the GPUI shell with `deep_shell`, whose chrome text is set in the bundled Inter face, not the macOS
system font. The first draft's plant, `mark-as-font-glyph`, draws each status mark as the look's text glyph (✓ ✗ ⊘ ■ ? ↻
! ◇ ○) in the chrome's face. The system font lacked `⊘`, so the run fell back and its `face` read empty, which the judge
caught. Inter has every one of those glyphs, so the planted run reports the face it asked for and the judge sees nothing:

```
the planted marks drawn as the look's glyphs in the chrome's face weren't caught: []
```

The clean half (no fallback on the shipped pages) passes. The plant is still the wrong program the issue names, "a
Unicode glyph ... with metrics from font fallback", where the Scope asks for "one drawn glyph per state in a 16 slot".
The first draft's judge only caught it while the font happened to lack a glyph. This redraft judges what the issue asks
for: a status mark is drawn, never set as text, and any text inside a mark holder still comes from the face it asked for.
