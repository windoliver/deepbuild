# 0173: A work run waits for whoever holds an issue

Decisions in `packages/hub/src/issue-holders.ts`, `siblings.ts`, `work.ts` and `core.ts` (issue #6359).

Before it starts an attempt, a work run reads who already works the issue: a live session on the session map, or a live attempt of another work run. The issue then waits, and its row names them.

## Who is on an issue

- **A session is on the issue its branch names, and on the issue whose link opened a task it still has open.** The link counts when the prompt opened a task and the link's repo is the session's own, read from its `origin`. A number in a prompt's words, a question about an issue and another repo's link put a session on nothing.
- **An open task belongs to its thread.** A session that goes on from another one through a clear or a compaction stays on the issue. The links are read back from the prompts in the record, so a restart keeps them.
- **The run and the "keep which?" ask read one list.** The map holds each session's issues once, and both rules take them from there.
- **The same repo means the same git folder for sessions, as the map has it, and the same forge repo for work runs.** A session in a second clone is on another map today, for its notices as for this rule.
- **A child session counts as its lead.** What an attempt's agent starts never holds the issue against the attempt's own run or race.

## What the run does

- **The check comes after the rule for an open pull request.** A change that is already open is judged and landed as before, whoever still sits in its session.
- **It comes before the ask about replaced attempts.** An issue someone works raises no question about the attempts that failed on it earlier.
- **It is read again just before each start, unless the last reading is under half a second old.** One pass can wait minutes on a landing, and someone may have taken the issue since. A pass that tries many starts in a row reads once.
- **An issue is let go only once the forge has been read after its holder left.** The session may have opened its pull request in its last minute, and the forge is read every 30 seconds. Until that read the row keeps naming the holder.
- **"Keep both" frees the issue only when a person gave it.** The ask's default is also Keep both, but a default is nobody's word that a run may work beside them. The answer is found by the ask's key, so it holds after a restart and for the issue, not for one pair of sessions.

## At a restart

- **The session map is read back before the work runs open.** A run opened first saw an empty map, and started beside every session that had been there.
- **A session has ended when the newest thing the record holds of it, among its hooks and its ends, is an end.** That is the live map's rule, read back. The map used to go by the session's stored status, which never says ended and is empty until a first prompt: ended sessions came back as live, and one that had only started was left out.
