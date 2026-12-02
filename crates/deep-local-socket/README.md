# deep-local-socket

## What it is for

The hub's local socket as each platform has it, and where the installed hub's files are (#1355). On macOS and Linux `Local` and `Listener` are the standard library's Unix socket types. On Windows they are a named pipe that stands for the socket's path, `deepbuild-` and the first 32 hex digits of the SHA-256 of that path in lower case, as the hub names it; a listener's pipe lets in only you, and a path takes one listener. deep-hook and the app reach the hub through it, and the app listens for `deep open` on it.

## Where new code goes

- What differs by platform about the socket or the installed root goes in `src/lib.rs`; the Windows pipe itself in `src/windows.rs`.
- Tests go in `tests/` (`tests/pipe.rs`, which runs on Windows only).
- What a caller does with a connection, its lines and its deadlines, stays in the caller.

## What it may import

Core layer. std, and on Windows `ring` for the path's digest. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

None.
