# #511 evidence: a presenter held to the words it says

Recorded on Nov 30, 2026 on a Mac17,10 (shared with other sessions; 1-minute load 39.5), on the build at `d366564b2`,
this branch's head after main was merged (`deep-show` sha256 `d580c220…`). No test reads a file in this folder.

## The clip

`presenter.mp4` (25.3 s at 30 fps, with sound) and `sheet.png`, its frame 307. One drawn presenter reads four lines of
ten words. Three films of it, each exported whole by the canvas (`deep-show run`, `export`, open captions), play side
by side. The labels and the strip under each panel sit outside the panels.

- **Left, in sync.** The mouth opens on each word's onset frame, or one frame either side.
- **Middle, the sound 3 frames late.** The same clip; its four lines start 3 frames later.
- **Right, the face away.** The presenter turns away over frames 300 to 359, 2 s.

In each strip a bar is one frame's mouth opening, read from the `face.track` record. A tick is a word's onset, read
from the words bake: green when it was judged and passed, red when it reads late, grey when it wasn't judged. The
shaded span found no face. The line in the middle is the frame on screen. The sound is the left film's.

## What ran

Each film was presented in a real canvas core, and `lipsync.video` ran through the real extension host with
`deepbuild/lipsync` and `deepbuild/face-track` installed as release packages (`readings.json`).

| Film | `lipsync.video` | Judged | Found |
|---|---|---|---|
| The clip with no track yet | BLOCKED (`missing`) | 0 | `lipsync.unrun`: run `face.track` with `mouth-pixels@1.0.0` on the clip |
| In sync | PASS (`passed`) | 46: 40 words, 6 silences | nothing |
| The sound 3 frames late | FAIL (`failed`) | 46 | `lipsync.late` on all 40 words, the first, `l1.word:good#1`, by 3 frames (14 by 3, 13 by 4, 13 by 2, as each opening sits on its onset or one frame either side); `lipsync.open_in_silence` on the 6 silences |
| The face away | INCONCLUSIVE (`uncounted`) | 42 | one `lipsync.no_face`, frames 300 to 359, with the four words it hides |

**The track came from a tool that joined the kind.** No model ships with `face.track`, so the script starts one: a
local process that decodes the clip and counts the dark rows of the mouth in each frame. A test package registers it
through `deep.registerJobTool` as `mouth-pixels@1.0.0`. It passed the kind's qualification at install, ran through
the extension host's job runner, and `face.track_record` held its output. Its table is the picture's: against the
openings the clip was drawn with, 0 of 760 frames differ in `found`, the largest difference in `open` is 0.069, and
the 40 openings fall on the same frames.

**The reads.** On this build `deep_query` answers `items/presenter/plays`, `strips/presenter_sound/plays`,
`script/lines/l1/words` and `records/<sha256>`. At the suite's base each comes back `ref_unresolved`, and no package
holds the check kind (`tests/acceptance/511/BASE-FAILURE.txt`).

## The owner's review, delegated

On Nov 30, 2026 the owner asked this session to show the clip and to validate it. Judged on `presenter.mp4` and
`sheet.png`: **it looks right.**

- Left: every green tick stands on the first bar of its word, and the label reads PASS.
- Middle: every red tick stands two to four bars after its word's first bar, and the label reads FAIL.
- Right: the head turns at frame 300 and back at 360; the strip is shaded over exactly those frames, the four ticks
  inside it are grey, and the label reads INCONCLUSIVE, not PASS.
- The captions change with the lines, and the labels cover no part of a panel.

The owner overrules this by reopening #511.

## What it doesn't show

- **No face model.** The tracker here is a row count that works only on this drawn face. It shows that a tool can
  join `face.track` and that the check judges what it records, not how the check reads a real face.
- **Words that run together.** Here the mouth closes between words. Where it doesn't, a word has no opening of its
  own and reads `lipsync.late`. The thresholds want calibrating on a real model's tables.
- A 3-frame lag is hard to hear. The strip shows it, the sound doesn't.

## Making it again

From the checkout's root, on a Mac with the Samantha voice and an ffmpeg that has libx264, with `deep-show` built and
the workspaces built:

```sh
node docs/evidence/511/video.mjs <the folder that holds deep-show> docs/evidence/511
```

The spoken words and the encoder aren't byte for byte the same on every machine, so a new run names new hashes.
