# 0097: The fetch lock takes the engine by its release

Status: proposed with #5519's PR, for the owner's merge. It changes what a check passes, so the merge is the approval.

## The decision

`scripts/fetch-lock.mjs` takes a file of one Godot release by its exact stable version, `https://github.com/godotengine/godot/releases/download/<x.y[.z]>-stable/<file>`, as it takes Node's and Git for Windows' (0044). The row is pinned by its sha256 and its size, as every row is, and the fetcher passes no bytes that differ.

Two rows use it: the 4.5-stable editor for macOS (universal) and for Linux x86_64. #5519's oracle runs the one for its host headless, with a `Camera3D` in a `SubViewport` of the stated size, and reads where it puts a point.

## Why

- **The oracle is the engine running.** #5519 holds our conversion of `Camera3D` to the engine's own framing in a running viewport, with the engine revision recorded. The extension API listing pinned in #2890 names the words but sets no numbers.
- **The engine is published only as a release's files.** Its builds are addressed by the release's tag, not a commit. The tag `4.5-stable` is commit `876b290332ec6f2e6d173d08162a02aa7e6ca46d`, and the engine reports that hash when it runs.
- **The pin holds what the commit would.** A replaced file hashes differently, and the fetcher reads the row BLOCKED.

## Beside it

- **Every other address still needs a commit.** The exception is one repository, a stable release and its own download path.
- **Nothing ships it.** The engine is read by one acceptance oracle on a developer's machine, never by the canvas or the app, and its cache sits outside the checkout.
