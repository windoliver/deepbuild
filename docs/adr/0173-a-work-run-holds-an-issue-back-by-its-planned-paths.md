# 0173: a work run holds an issue back by its planned paths

Decisions in `work.ts`, `issue-body.ts` and `planned-paths.ts` of `packages/hub/src`, and in `packages/leases/src/index.ts`, from #6356.

- **An issue holds its paths while its row reads working.** That is a live attempt, a race's passing change on its way to landing, or your own pull request from before the run until something holds it. An issue that needs you holds nothing, so the wait never outlasts a question.
- **Only what hasn't started waits.** A race whose first attempt is live starts its next one whatever another issue's session changed since. Two live issues therefore never wait for each other.
- **The wait is read before the free slots are counted.** A row then names the other issue and the path even while every slot is taken, and doesn't flip to "a free slot" and back.
- **A line is read whole or not at all.** Its entries are split at commas, each bare or in backticks, and one ending in `/` means everything under that folder, as the lines written by hand use it. An entry with braces or loose words leaves the whole line unread, and the row says so, since half a line would look like a full answer.
- **Overlap stays the lease table's one function, and now compares the literal ends of two globs first.** Two globs whose characters differ before the first star, or after the last one, share no path. 490,000 pairs, the most a pass over 500 issues of 10 globs beside 10 live attempts compares, took about 250 ms of processor time and now take about 30.
