# 0028: ⌘K's lookup, and a replica's copy of it

Status: accepted (#2024). The design says what ⌘K and `deep open` take and find under Keymap, placement, window (Actions); the decisions below are the ones written nowhere else.

## What a reference names

- **A session is one hit, by its hooks' row.** `packages/reading/src/lookup.ts`, `sessionsWhere`. The archive files a transcript under the session's letters and digits (`transcript.archived` names `session:<letters>`), which the record keeps as a row of its own beside the one the session's hooks made under its ID. The two read as one session: the hooks' row, which holds its agent, repo and list row, with the later `last_seen` of the two.
- **A session ID or a branch is read only from text written in their characters.** `ID_OR_BRANCH`. A word in any other script is a word, never a prefix of every session's ID.
- **An ID's prefix counts from 8 letters and digits.** `SHORTEST_ID_PREFIX`. A SHA's prefix of 7 is hex as an ID is, so a shorter ID prefix would name sessions a SHA was pasted for.
- **A pull request is tied by the core's reading and by its landing.** `references`. `Opened pull request <url>` (`session.reading`, #83), read as `StopJudging.prOf` reads it, and `landing.made`'s `pr`, `issue` and `repo`, through the session that made the commit it landed, else its claim's: a landing judges as a session of its own, which has no page to open.

## What words find

- **A tool's result is not searched.** `words`. A message whose `tool` is set is a result. Your prompts, the agents' messages and a call's command have none.
- **Only a word of three characters or more narrows by the archive's index.** `SHORTEST_INDEXED_WORD`. The index holds trigrams (#1515), so a query with no such word reads no transcript.
- **Sessions are read newest first, 200 at a time, until 50 messages are found.** `SESSIONS_PER_ARCHIVE_READ`, `MOST_HITS`. A common word reads no more transcripts than its first hits need.
- **SQL narrows by ASCII words alone.** `asciiWordsIn`. `LIKE` folds case for a to z only, so `holdsWords` settles each row by #884's rule.
- **One hit per handle.** `firstByHandle`. A reference's hit stands before a word's hit of the same session, and a session whose calls touched several matching paths is listed once.

## `deep open`

- **A reference is resolved from the hub's root, read only, with or without a hub.** `referenceAddress`. `deep find` reads the root the same way. Its line for a reference nothing names lists the kinds alone, since `deep open` takes no words.

## The app

- **The lookup is asked on a thread of its own, and its answer is looked for every 4 ms.** `crates/deep-app/src/commands.rs`, `Palette::find`, `LOOKUP_POLL`. A replica runs GPUI on one thread, so a read its hub holds would hold every frame. Only the answer to the query asked last is kept (`Palette::asked`).
- **A hit is never a recent name.** `Palette::choose`. Its name is a line of context, which ranks nothing.
- **The line ⌘K found is kept by its message's handle.** `crates/deep-app/src/open.rs`, `Selection::found_lines`, `page_of`. The session's page shows it at that message, back and forward too. A message opened any other way reads `open.message`.

## The replica

- **⌘K's lookups are answered from a copy taken at launch.** `crates/deep-replica/src/drive/hubcopy.rs`, `HubCopy::copy_record_for_lookups`; `packages/reading/src/lookups.ts`. `node lookups.js <hub root> <folder>` copies the ledger through SQLite's backup, prints `{"ready":true}`, then answers each `{"query"}` line with one lookup line, in turn. Evidence is kept by its hash and never changes, so the copy reads the hub's store as it is. The launch never waits for the copy: the first lookup does.
- **A slow hub holds ⌘K's reads and answers them newest first.** `HubCopy::hold_while_slow`, `HeldReads`. The earlier query's answer then arrives last on every run, which is the case #2024's first criterion guards against.
- **The two planted programs.** `commandk-references-only`: `hits_of` in `commands.rs` keeps the reference hits alone. `commandk-reads-agent-files`: `copy_record_for_lookups` hands it to the lookup beside it only when the app's `plain::planted` says so, which no build without `env-plants` does, and `fromAgentsOwnFiles` in `lookups.ts` then reads each session's transcript from the agent's own file under your home, as the file is.
