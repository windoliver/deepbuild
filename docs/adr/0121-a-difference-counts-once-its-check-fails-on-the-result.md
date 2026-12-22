# 0121: a difference counts once its check fails on the result

Decisions in `packages/hub/src/differences.ts`, `difference-checks.ts`, `reference.ts` and `goal.ts`.

An approval can name a reference that the result of a work run must match (#5165): a program, a recording of requests with their answers, or another implementation. Once every issue of the run has landed, the hub compares the two and proposes each difference as a check.

- **The hub does this, not an extension.** An extension can't raise an ask that carries authority, record a version of a goal or write the definition a task is judged by. The work here ends in all three.
- **The reference stays as it was when you approved.** A program or a recording is kept as bytes in the evidence store, and an implementation as a commit. A change to your file afterwards changes nothing, and nothing writes to the file.
- **Request in, answer out.** Both sides read one request on stdin and print one answer on stdout. That covers a program, a recording and another implementation with one check, and it needs no adapter for each kind.
- **Both sides run on Node.** The gate counts a run only where it sees into every program the run starts, and from a `node:test` file it sees into Node programs alone. An approval that names a program such as `python3` is refused with that reason. A reference on another runtime can be a recording of its requests and answers.
- **The model names requests and never an answer.** The job reads the result and the reference and replies with requests. The hub runs the reference to learn its answer. A recording already holds its requests, so it has no job and no model call.
- **One file is the check on both sides.** It runs the result's command. On the reference's side the hub sets `DEEP_REFERENCE`, and the same bytes run that program instead. So a check that passes on the reference and fails on the result differs in nothing but the program.
- **A difference is named by its command, its request and the reference's answer.** A difference you keep is a decision under that name for the repo, so a later run finds it. If the reference answers something else one day, that is a new difference.
- **One run at a time asks about a program.** Many runs can name one command, as when a system is replaced piece by piece. A run compares only once no other run on the repo has rows waiting for you or tasks still open for that command. Until then its page names the run or the tasks it waits for. So you are not asked twice about one difference.
- **The bytes outlive a long run.** The approval cites the reference's bytes and each goal version cites its checks' bytes, so the 30-day pruning of evidence keeps them.
- **An ask's rows never change.** When a row joins or goes, the hub closes the ask and raises the next one, with a day of its own to answer. So a row's number never moves under an answer you are typing, and an answer covers exactly the rows its ask listed.
- **A comparison is on the record before its ask.** A stop between the two loses nothing, because the hub raises the ask from the record when it starts again.
- **A task that is already done starts no attempt.** One fix often settles several rows. Before an attempt starts, the task's check runs on the default branch, and one that passes there closes the task and says so.
- **The approval is version 1 of the goal.** Each yes adds one version, which lists every check so far with its task. The approval event itself never changes.
- **The approved check is the task's whole definition.** The hub writes it from the goal, before any definition that a session hands in for that issue. The gate runs the approved bytes, so a change without the file is judged like any other, and a change with other bytes under that name is INVALID.
- **A secret stays out of a check.** A check, its row and its task all show the request and the answer. A difference in which the scrubber finds a secret is dropped with that reason.
- **An issue found on the forge is taken over only if your login filed it and its body names the check.** The hub looks for one when a stop came between filing and recording. Without the login, anyone could file one in advance.
- **One pass is bounded.** It tries at most 100 requests and leaves at most 20 rows for you. The run's page counts the rest, and they come once you have answered.
- **Left to #1288.** An approved check runs before an attempt on its task starts and when its change lands. Running every check of a goal after each landing, and holding the run open until all of them pass, belongs to the goal definition.
