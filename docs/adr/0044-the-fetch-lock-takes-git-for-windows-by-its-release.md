# 0044: The fetch lock takes Git for Windows by its release

Status: proposed with PR 3836, for the owner's merge. It changes what a check passes, so the merge is the approval.

## The decision

`scripts/fetch-lock.mjs` refuses a row whose URL names no commit, with one exception until now: a file in Node's own release folder for an exact version. It now also takes a file of one Git for Windows release, `https://github.com/git-for-windows/git/releases/download/v<x.y.z>.windows.<n>/<file>`. The row is pinned by its sha256 and its size, as every row is, and the fetcher passes no bytes that differ.

Two rows use it: MinGit 2.56.1 for ARM64 and for x64, from the release of 2026-11-10. `scripts/app-runtime.mjs` unpacks the one for its host as `git\` in the Windows runtime folder, unchanged, with its own `LICENSE.txt` and the notices of what it bundles.

## Why

- **A clean Windows account has no git.** #1355's first criterion is a first run on an account with no agent, no Node, no git and no developer tools. Without a git of its own the runtime stops at setup's first use of it: `git init failed, so workspaces can't keep their history`.
- **The Mac's way isn't open on Windows.** The Mac's runtime builds git from its source at a commit, which the lock takes as it stands. A Windows build of git needs the Git for Windows SDK, and its makers publish their builds only as a release's files, addressed by the release's tag.
- **The pin holds what the commit would.** A commit in a URL says the bytes can't change. A release's file can be replaced by its makers, and then its hash differs and the fetcher reads the row BLOCKED, never passing the new bytes. That is the reason the Node exception already stands on.

## Beside it

- **Every other address still needs a commit.** The exception is one host, one repository and a release's own download path.
- **The runtime's git goes first on the PATH.** `scripts/npm-launcher.mjs` puts the runtime's `git\cmd` there on Windows when the folder holds one, so the hub, the MCP server and the logon task run that git. The npm package holds none and runs the machine's.
- **A release under seven days old is not pinned.** 2.56.1.windows.2 came out on 2026-11-30 and was left.
