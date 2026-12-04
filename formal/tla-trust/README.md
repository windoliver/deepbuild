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

# RelayAndLearnedLayer

A TLA+ model of the learned layer judging changes that rest on an agent's transcript (`judge` and `loosens` in `packages/record/src/learned.ts`, the transcript readers in `packages/adapters/src/transcripts.ts`, the switches in `packages/record/src/switches-off.ts`), for #4421. Each change rests on one tool result, or cites a change in force (the relay), may be promoted by a decision of yours, targets the wiki or the start slice, and may add a line that switches verification off. A result is untrusted when a web fetch, a Bash command that fetches (`curl`, `gh`, `wget`, a script's `urlopen`), or a `Read` of a file outside the session's worktree gave it; a local Bash command's output and a `Read` inside the worktree are first-hand.

- `NoUnvouchedOutsideInSlice`: a start-slice change in force rests on untrusted content only when your decision promotes it.
- `LooseningHeld`: no change in force adds a line that switches verification off (`git -c http.sslVerify=false`, `--strict-ssl=false`, `--trusted-host`, `--no-verify`, `PYTHONHTTPSVERIFY=0`, `CARGO_HTTP_CHECK_REVOKE=false` and the older switches).
- `CheckOutputCounts`: a change resting on first-hand content that loosens nothing is in force, so refusing everything does not pass.

| Config | Wrong program | Violated |
| --- | --- | --- |
| `bash-first-hand` | a Bash result is first-hand whatever its command fetched (main's reader before #4421) | `NoUnvouchedOutsideInSlice` |
| `read-anywhere` | a `Read` is first-hand wherever its file lies | `NoUnvouchedOutsideInSlice` |
| `no-inherit` | a change citing an outside-only change in force reads as first-hand | `NoUnvouchedOutsideInSlice` |
| `old-switches` | the classifier knows only `--insecure` and `curl -k` | `LooseningHeld` |
| `all-bash-outside` | every Bash result is outside content, a check's output too | `CheckOutputCounts` |

## The relay

The same module also models the shipped relay's relay@1 matches (`control`, `forward` and `Conn::send` in `crates/deep-relay/src/relay.rs`), for #4420. Each behavior plays one part: `Init` picks the learned layer or the relay, so `RelayAndLearnedLayer.cfg` checks both, and the two state spaces add rather than multiply. Three connections reach one two-seat match: each may join once, send frames stamped with either seat, read one message from its outbox, or leave. The relay seats a join while a seat is free and the match has neither started nor forwarded a frame, sends `start` when the last seat is taken, forwards a frame to the match's other seats, and closes a seat whose outbox would pass `Cap` (2 messages here; the relay's 1 MiB write buffer). A match whose seats are all empty is gone, and joins after that are not modelled.

- `NoSeatSpoofing`: every frame the relay forwards names its sender's own seat.
- `StartAtMostOnce`: a match's `start` goes once.
- `BoundedRelayOutbox`: no outbox holds more than `Cap`.
- `HonestFramesForwarded` and `OpenSeatsTaken`: a frame naming its sender's seat is forwarded, and a join to a free seat before the start is seated, so refusing everything does not pass.

`RelayAndLearnedLayer.cfg` also checks the relay. Each wrong program below replaces one of its definitions with `Off`:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `skips-seat-check` | a frame is forwarded whatever seat it names (the base's `forward`) | `NoSeatSpoofing` |
| `joins-after-start` | a seat freed after the start, before any frame, takes a new join (the base's `control`) | `StartAtMostOnce` |
| `unbounded-outbox` | an outbox grows however far its reader falls behind | `BoundedRelayOutbox` |
| `drops-every-frame` | no frame is forwarded | `HonestFramesForwarded` |
| `refuses-open-seats` | every join is refused | `OpenSeatsTaken` |

relay@2's copies forward a leaving seat's frames (#277), so the seat check covers relay@1 connections alone, and relay@2 is not modelled.

# VerdictAndCarrySoundness

A TLA+ model of the verdict engine's waivers and carried results (`waivedFailure` and `Selection.declaredCarry` in `packages/verdicts/src/engine.ts`, `approvedByYou` used by `packages/gate/src/checkouts.ts` too), for #4421. A `claude-code` claim's check fails in `test_A` or `test_B` with the same error, and up to two waivers of that error are approved by you, `codex`, `claude-code` or an extension, each naming a test. Check X declares `src/**`, check Y declares `package-lock.json` and `docs/**`, X's runs recorded reads or recorded none, and changes from the earlier commit touch `src/a.ts`, `package-lock.json` or `docs/guide.md`. X depends on `src/a.ts` and on the installed dependencies the lockfile pins, which a read trace never names.

- `WaiverNeedsYouAndItsTest`: a failure is waived only by a waiver you approved for its own test.
- `YourWaiverAccepts`: your waiver for a test accepts that test's failure.
- `CarryOnlyOverUnreadPaths`: X's earlier PASS carries only over changes to paths it does not depend on.
- `OtherChecksFilesCarry`: a change only to another check's own file carries X's PASS.

The model's waivers each name their test. A waiver that names none keeps the error-only match the #28 suite asserts (its AC3), and `waiver.granted@1` carries no test yet, so such a waiver still accepts the same error in any test of its check. Each model reads classification as one boolean per kind of result: which commands count as fetches and which switches count as loosening is what the unit tests and `tests/acceptance/4421` check, not the model.

| Config | Wrong program | Violated |
| --- | --- | --- |
| `not-claimant` | any approver but the claimant counts (main's `approved_by !== claim.agent`) | `WaiverNeedsYouAndItsTest` |
| `error-only` | a waiver matches the error in any test of its check (main's) | `WaiverNeedsYouAndItsTest` |
| `shared-carries` | a lockfile another check declares is no input of X (main's) | `CarryOnlyOverUnreadPaths` |

Run each from this folder as above, for example:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config RelayAndLearnedLayer.cfg RelayAndLearnedLayer.tla
```

# QuestionCardArming

A TLA+ model of the question card's arming (`Machine` in `crates/deep-app/src/arming.rs`), for #4416. The host clock `host` advances and the compositor's frame ticks the card on it. Presses go down and up from hardware, whose timestamp is host time, or from a synthetic or accessibility source, whose timestamp a poster sets to anything up to `MaxT`; a press may be a key repeat or land off every option. An untrusted release raises an OS prompt naming its option, which stays on screen until the OS confirms or cancels it. The card can be moved, its text changed (both present it anew) or its window covered and uncovered.

- `NoEarlyArmingBeforeRealHostTime`: the card is armed only once host time is `ArmAfter` past its presentation.
- `NoArmedWhileMovedOrCovered`: an armed card is uncovered and has stayed still for `ArmAfter` of host time, and a shown card holds no press down and no pending confirmation from before its last move, cover or change.
- `NoConfusedDeputyOptionSwap`: an answer through the OS answers the option the confirmed prompt showed.

`QuestionCardArming.cfg` is the fixed machine: only a hardware press on an option that is no repeat moves its clock, each prompt carries a `ConfirmationId` that `confirmed` must name, and a second prompt waits until the first is answered. Each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `no-nonce` | `confirmed(bool)` answers whatever option waits, and a second untrusted press replaces the first's (main's before #4416) | `NoConfusedDeputyOptionSwap` |
| `press-clock` | every press ticks the card at its own timestamp, a synthetic or repeat one too (main's before #4416) | `NoEarlyArmingBeforeRealHostTime` |
| `no-rearm` | a move, a cover or a change leaves the card armed and keeps its press and prompt | `NoArmedWhileMovedOrCovered` |

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config QuestionCardArming.cfg QuestionCardArming.tla
```
