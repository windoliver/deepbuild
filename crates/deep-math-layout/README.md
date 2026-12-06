# deep-math-layout

## What it is for

TeX math layout over a font's OpenType MATH table (#4378): a formula's parts in LaTeX in, placed glyphs and rules out, each carrying the part it belongs to, so parting a formula moves none of its glyphs. It parses the LaTeX math the typeset job takes (macros, fractions, roots, scripts and limits, large operators, matrices and aligned environments, accents, extensible delimiters, spacing) and sets it by TeX's rules as Typst 0.15.1 implements them, reading the font and its CFF outlines through read-fonts. `\value{name}` sets a value the caller gives, so a live formula is typeset again each frame. deep-typeset writes its SVG; deep-canvas-vector draws a live formula from it.

## Where new code goes

- `src/parse.rs`: the tokenizer, macros and the parser into nodes.
- `src/symbols.rs`: command tables (symbols, operators, accents, spaces, styles, delimiter sizes).
- `src/class.rs`: math classes and the math alphabets.
- `src/font.rs`: the MATH, cmap and GSUB reads and glyph outlines.
- `src/layout.rs`: the layout rules, ported from Typst 0.15.1 with its license notice.
- `src/lib.rs`: the one call, `typeset`, and part ids.

## What it may import

read-fonts and unicode-math-class; nothing of DeepBuild's, since the typeset job's WebAssembly and the canvas both build it. It is in the canvas lint's scope through deep-canvas-vector: no hash-ordered collections and no platform float math.

## Deviations

`src/layout.rs` keeps the Apache-2.0 notice of the Typst code it ports.
