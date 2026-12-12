# deep-text-lines

## What it is for

The text module's proof binary, `deep-text <subcommand>`: JSON lines in, one JSON line out per input line, in order, exit 0, as the #390, #381, #856, #1430 and #1215 acceptance READMEs define them. A line that can't be read, or holds a number that isn't finite, a size that isn't above zero, a weight outside 1..=1000 or a negative box side, answers `{"ok":false,"code":"bad_input"}`. Its subcommands: `fit`, the fit check of one Text item against its widest string, a grapheme its role's face lacks set in the shipped looks' fallback faces in their order (`deep_text::fonts::SHIPPED_FALLBACK`, #1496), as a text in the clean look is; `shape` (#856, #1430), the item shaped through the shape and run caches, with what it shaped, the caches after the line and the shaper's wall time `ms`, which the bench's text-reflow reads; `fonts`, the bundled faces by role and (#417) every face with its license; `breaks`, `graphemes` and `bidi` (#381), the shaper's UAX #14, #29 and #9 readings as code point offsets. The suites' wrong programs are reachable only here: `breaks` takes `planted: "space_breaker"` and `bidi` `planted: "logical_arabic"`; `--planted no_cache | reshaping_fit | evicts_oldest` after the subcommand runs #856's, `keyed_on_width | key_without_font | whole_text` #1430's, and `cuts_wrapped_label` #4082's.

## Where new code goes

- A subcommand's line handling goes in `src/main.rs`. Anything a check reads, shaping, the fit check, the caches and the Unicode readings, goes in `deep-text`.

## What it may import

`deep-text` through its public entry, `deep-fonts` for the bundled font reader and `serde_json`. It reads the clock only for `shape`'s `ms`, which is why the binary is not in `deep-text`: the canvas lint reads that crate and keeps clocks out of checked code (#2382).

## Deviations

None.
