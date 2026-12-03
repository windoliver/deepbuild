# ArchiveScrubAndRotation

A TLA+ model of the archive copying a live transcript in passes (`packages/archive/src/copy-file.ts`) and scrubbing each part before it is stored (`scrubPrefix` in `packages/evidence/src/scrub.ts`), for #4470. In each behavior the session writes one transcript, line by line, and may end. Meanwhile the archive starts passes, notes whether the bytes are unchanged since its last pass (`stable`) and whether the session had ended at the start of the pass, and flushes parts.

- `pem`: an RSA key's `BEGIN` line, four base64 lines and its `END` line. A base64 line is redacted only when a part's scrub sees both its `BEGIN` and its `END`. `ZeroCrossPassMultilineLeak`: no stored part holds a base64 line of a key that is closed in the transcript.
- `held`: a held value 4 units long, over the 2-unit part `Target` (the 25 KB value across `PART`). A part's scrub masks the value only when it sees all of it, and a cut never goes through a mask. `ZeroLargeSecretBoundaryLeak`: once the value is written whole, no stored part holds a piece of it raw.
- `EndedSessionCopiedWhole`: a pass that starts once the session has ended stores the whole transcript.

The last flush of a pass stores a tail that may still open a key or a held value only once the session has ended. The other flushes read the value's length past the cut (`scrubReach`).

`ArchiveScrubAndRotation.cfg` is the fixed archive. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `stable-final-key` | a pass over unchanged bytes stores its open key whole (the base's `flush(stable ? true : 'growing')`) | `ZeroCrossPassMultilineLeak` |
| `stable-final` | the same, with a held value cut off at the end of the transcript | `ZeroLargeSecretBoundaryLeak` |
| `no-held-tail` | a tail holding the start of a single-line held value is stored before the rest arrives | `ZeroLargeSecretBoundaryLeak` |
| `fixed-margin` | a part's scrub sees one unit past the cut whatever the value's length (the base read loop's `65_536`; the base's `scrubPrefix` still held its cut back by the value's length, so the code did not leak this way) | `ZeroLargeSecretBoundaryLeak` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config ArchiveScrubAndRotation.cfg ArchiveScrubAndRotation.tla
```

`TLC-RUN.txt` holds one run of each config. #4422 runs `formal/` in the release preflight.
