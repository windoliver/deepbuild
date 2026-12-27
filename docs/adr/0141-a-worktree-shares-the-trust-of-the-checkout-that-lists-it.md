# 0141: A worktree shares the trust of the checkout that lists it

Status: accepted (follow-up to the agentic audit of 2026-12-22, [report](../../reports/uiux-agentic-audit-2026-12-22.md)).

Decisions in `packages/hub/src/project-trust.ts`, and `packages/hub/src/stop-judging.ts`, `projectTrusted` and `runApproved`.

Trust was read by a folder's own path. A session in a git worktree of a repo you trust counted as untrusted, since nobody had been asked about that folder: the checks its spec names never ran, and in a repo whose spec names checks nothing it claimed could pass. The other half was open. In a project you hadn't trusted, a session's drafted check that the spec lists under `outside` still ran outside the sandbox, with its build and the app it needs.

- **A worktree is trusted when its main checkout is, and lists it.** The checkout's own git folder holds an entry for each of its worktrees, and the entry names the worktree's path. The hub follows the folder's `.git` file to that entry and believes it only if the entry names this folder back. A yes given to the worktree's own path still counts too.
- **What a folder says about itself proves nothing.** Any folder can hold a `.git` file that points at a repo you trust. A copy of a worktree, a folder that names the repo's git folder, and a listed path that has become a link to somewhere else all stay untrusted.
- **It goes one way.** Trust given to one worktree reaches neither its checkout nor the other worktrees.
- **No kind of worktree is left out.** Those `deep start` and `deep work` make, and the folders a landing is judged in, are listed by the checkout as any other. What leaves the sandbox for a landing still needs a trusted head too ([0136](0136-a-landing-uses-the-trust-of-the-repo-it-lands-in.md)).
- **What leaves the sandbox needs a trusted project, for a session's own claim as for a landing.** A check under `outside`, the `outside` build and the app of the spec's `environment:` block don't start in a project you haven't trusted. The claim is BLOCKED and says which folder you haven't trusted. A drafted check that stays in the sandbox runs as before.
- **The hint names something you can do.** It said "Trust the project in Needs you", where no such question is ever raised. It now says to open the project once in Claude Code or Codex and say you trust it.

## Known limits

- Trust is in a project, not in who wrote what is in a folder. A worktree made on somebody else's commit is as trusted as the checkout with that commit checked out, for a session's own claim. A landing asks whose the commits are as well.
- `deep_env` with `up` starts the app of the spec's `environment:` block without asking about trust, as before.
- Whoever can write in your repo's git folder can list any folder. Whoever can do that can already run commands there.
- Git lists a copied worktree in place of the original only after somebody runs `git worktree repair` in the copy.
- A subfolder of a worktree, a submodule, a worktree of a bare repo and a worktree moved by hand don't share the trust. Neither does a worktree on a remote host, which is still read by its own path.
- A no you gave to one worktree's own folder isn't read, as a no given to any folder wasn't before: only a yes counts.
