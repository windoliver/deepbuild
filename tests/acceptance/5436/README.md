# Acceptance tests for #5436: one attachment snapshot for brief identity and research

Written blind from issue #5436 as of 2026-12-11 (Scope, the three criteria, Proof), the design section it links
(Work runs, landing in turn, one input and the project page: "One input"), `AGENTS.md`, and the code at base
`b1666359ca` read for conventions only: `packages/hub/src/intake.ts`, `words-command.ts`, `evidence-access.ts`
(`evidence.stored`), `packages/briefs` (`cardOf`), and the worlds in `tests/acceptance/1342/helpers.ts`,
`tests/acceptance/1527/helpers.ts` and `tests/acceptance/29/h-d.ts`. No branch, PR or session note of the
implementation was read. The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#5436.526c7312` | an attachment replaced after submission: research uses the submitted bytes or reports the change before drafting, also after a hub restart | `snapshot.test.ts` |
| AC2 | `#5436.07204710` | the same input twice is one brief; attachments differing beyond 256 KiB get distinct identities or disclose the excerpt | `identity.test.ts` |
| AC3 | `#5436.056103d1` | large files and streamed responses: bounded memory, the 256 KiB excerpt holds, truncation shown to the person | `bounded.test.ts`, `memory.test.ts` (timed) |

Every test drives the public intake, `deep "<words>" --file <path> --json`, against a real hub under a temp HOME
(#1342's world, imported by path), with #1342's played `claude` answering the research job. Readings come from the
record (`brief.made`, `brief.drafted`, `evidence.stored`, `ask.created`), `deep status --json` and the CLI's reply.

- AC1: the played research job waits on a gate file, so the test replaces the attachment once `brief.made` (asked)
  is on the record and before research answers. The restart test stops the hub, replaces the file and starts the hub
  again, whose first pass resumes the brief's research. Each passes when the kept evidence holds the submitted bytes,
  never the replacement's, and the card's brief quotes the submitted file only; or when a refusal or ask naming the
  file's change comes before any card. Control: a file replaced before submission is read as its replacement.
- AC2: identical resubmission gives one `brief.made` key and one card, and the second reply names the first card.
  Two files sharing their first 256 KiB pass with two brief keys, or with what the person sees (reply, asks, list)
  naming the excerpt or truncation. Control: files differing at byte 1000 get two briefs.
- AC3: an 8 MiB attachment and a 16 MiB response streamed in 64 KiB chunks from 127.0.0.1 each reach a card with no
  kept evidence over 256 KiB, and what the person sees names the truncation. Control: a small file and a small
  response are kept whole and nothing names a truncation.
- AC3, timed (`memory.test.ts`): one hub reads a 64 KiB file and response, then a 200 MiB file and a 200 MiB
  streamed response. It prints each input's wall time and the hub's peak RSS (`VmHWM`) with the load, and expects
  the peak to grow by less than 64 MiB from the small inputs to each large one: a bound far below one copy of the
  input, which is what bounded working memory rules out. Load is best effort; a reading under load is recorded with it.

The base's failures are in `BASE-FAILURE.txt`. Tests that pass on the merge base (the controls, identical
resubmission, and the no-restart AC1 test, whose base re-read can win the race) fail instead on a planted wrong
program in `twins.json`, each a one-line edit of `packages/hub/src/intake.ts` as the change holds it:

| Twin | Criterion | Wrong program | Fails |
| --- | --- | --- | --- |
| `drafts-from-the-path-again` | AC1 | reads each attachment's path again once the research answers, before drafting | both AC1 replacement tests, deterministically: the gate holds the answer until after the replacement |
| `attachment-read-as-empty` | AC1 | keeps an empty excerpt of every attachment | the AC1 control: its evidence and brief lack the file as submitted |
| `every-submission-a-new-brief` | AC2 | adds the time to the brief's identity | identical resubmission: two briefs |
| `identity-on-words-only` | AC2 | drops the files from the brief's identity | the AC2 control: one brief for two different files |
| `every-source-said-cut` | AC3 | marks every attachment as cut to an excerpt | the AC3 control: the person is told a small file was cut |
