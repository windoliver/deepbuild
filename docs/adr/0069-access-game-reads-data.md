# 0069: The access.game check kind

Status: accepted (#933). The issue's Scope gives the check's input and its six codes. The suite's README, `tests/acceptance/933/README.md`, gives the surface and the planted checks. The decisions below are the ones written nowhere else.

## Who decides

- **The replica reports, the plug-in judges.** `crates/deep-replica/src/drive/access.rs`, `report`, answers a play's `access` with what the piece's document and its evaluated data hold. `packages/checks/playtest/access.ts`, `runAccess`, compares those against the thresholds and writes every failure. A threshold therefore changes in one place, and the replica never says pass or fail.
- **Controls, settings and the look are judged on the first run; captions and motion on every run.** The first are the same in every run, so judging them again would only repeat messages. A message that comes up twice is kept once.
- **A probe play with no bot and a span of 0 steps comes first.** It reads the controls, so each run then asks for the controls' `bindings` and `toggle` arrays as its values. The host's pass needs a play that read values.

## Color

- **The look is the piece's own, resolved as the canvas resolves it.** `look_of`. The document's own look asset is resolved through `resolve_in` with `WhereStatusShows`. A look without status roles, which `resolve` refuses, keeps its light roles from `light_roles` and its `data_distance` from its definition, over the shipped clean look. A document with no look asset reads the clean look.
- **Sides use the look's `data_distance`; classes use 0.15.** In each of the four views (as seen, deuteranopia, protanopia, tritanopia), a pair closer than its threshold fails `access.color` and names the view.
- **A danger class with shape `none` must differ from every other class in OKLab L by at least 0.12.** A class with a declared shape cue is exempt.
- **Size and tiers fail `access.color` too.** The issue gives them no code of their own. An item's height is read from its params: a rect's box, a text's box, or the largest `size` component for any other kind. That height is projected at the document's camera, in perspective by its distance from the eye, to 1080 px of height. The minimum is 12 px. Each tier must rise over the one before it in OKLab chroma or in lightness.

## Text, captions and motion

- **HUD text is measured at each text size the shell's settings offer.** The text's `size` is scaled to that size. It must lay out with the canvas's own text fit in its box's width and, with its lines, within its box's height.
- **A caption counts from the meaningful occurrence's step.** The caption is the one its spawn shows in the evaluated caption rows. It must show for at least the caption profile's minimum.
- **Reduced motion is a settings entry on the run's own track.** The World is played again with `settings.reduced_motion = 1`. Flashes are counted by the flicker check's rule (`film_audit::flashes`, `Count::Pairs`) on 32×18 luminance grids built from evaluated rects and flip maps, never from pixels.
- **A shake is found by comparing poses.** A reduced document, holding the camera and its shots with `move: "hold"`, is compiled with and without its `shake`. The two shown poses are compared under reduced motion. A gap over 1e-6 fails `access.motion`, naming the shot and the step.

## Pictures

- **Frames are evidence, never a verdict.** With `frames`, run 0 draws the HUD at each text size, a caption plate and the side tiles with the canvas's raster, on a flat camera. Each is kept by its hash. Items that belong to a collection are left out, so a class's tiles don't cover the HUD.
