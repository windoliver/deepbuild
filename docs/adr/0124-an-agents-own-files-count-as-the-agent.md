# 0124: What an agent ships or already loads is not news to it

Status: accepted (agentic audit of 2026-12-22, [report](../../reports/uiux-agentic-audit-2026-12-22.md)).

Every start and every stop costs the session tokens and can cost a person a question, so the hub leaves out what the agent already has.

- **Claude Code's built-in plugins count as Claude Code.** `packages/hub/src/mods.ts`, `shipsInside`. A plugin whose ID ends in `@builtin` and that names no folder is part of the program: there is no file to read, and its version is the agent's. A plugin that does name a folder is read as any other mod is.
- **A rule file that another one imports is not sent beside it.** `packages/hub/src/rule-load.ts`, `importedIn`. A line that is only `@<path>` in a file Claude Code loads brings that file in, so its rules have reached the session. The line is read by this repo's own form alone, a whole line, and never inside a sentence. Codex reads no such line, so Codex is still sent the file.
- **After a hub restart a session's told rules are read from the record.** `packages/hub/src/session-memory.ts`, `promptRules`. Its newest `session.rules_delivered` that isn't a notice names what the session was given; [0118](0118-a-rule-counts-as-told-once-its-hook-took-the-reply.md) says when that event is written.
- **Setup for Codex is asked for only where Codex is used.** `packages/hub/src/doctor.ts`, `unwatchedCodex`. The question is raised once a Codex session has run since that Codex was installed. A Codex that was only installed, or its folder alone, raises none.
