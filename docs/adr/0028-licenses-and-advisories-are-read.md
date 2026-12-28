# 0028: How the locks' licenses and advisories are read

Status: accepted. These are the decisions #2298's two readings rest on that the issue and the design leave open; the code holds no comment, as [0001](0001-code-carries-no-comments.md) asks.

## The license reading (#2298)

- **A third-party crate is a package of `Cargo.lock` with a source; a third-party npm package is an entry of `package-lock.json` under `node_modules/` that is no link.** `scripts/licenses.mjs`, `lockedCrates` and `lockedNpm`. So the reading counts what the issue counted. A crate copied under `vendor/` is a path crate with no source, and the reading doesn't cover it.
- **Every workspace member is a root, so a crate is reached only by development when no chain of normal or build dependencies, on any target, leads to it from any member.** `scripts/licenses.mjs`, `lockedCrates`. `cargo metadata` resolves every target at once. A member that only tests still counts as shipping what it depends on, which can only make the reading stricter.
- **An optional npm package another platform installs is read from the lock's own `license` field.** `scripts/licenses.mjs`, `installedPackages`. No machine installs every platform's build, and npm wrote that field from the package's manifest when it locked it. The reading says how many it read so. A package that is neither installed nor optional is BLOCKED, naming it.
- **An exception row covers a package at its version and under the license its manifest writes.** `scripts/licenses.mjs`, `licenseFindings`. A row that names another license is stale, like a row for a version the locks no longer hold. For a package that names a license file, the row's license is the owner's reading of that file. No row covers a package with neither an expression nor a file.
- **An expression is read as it is written:** upper-case `AND`, `OR` and `WITH`, `AND` before `OR`, a license with its exception as one name, and every name matched whole. `scripts/licenses.mjs`, `satisfies`. Anything else satisfies nothing, so it fails, naming the expression.

## The advisories step (#2298)

- **Every package of `Cargo.lock` is matched, ours and the copies under `vendor/` included,** since a vendored crate carries its upstream's faults under its upstream's name. `scripts/advisories.mjs`, `main`.
- **Versions compare by semver precedence, each numbered part as a number, and a prerelease below its release.** `scripts/advisories.mjs`, `compare`. So a prerelease of a fixed version is still at fault. No rule keeps a prerelease out of a range that holds it.
- **A range is read as Cargo reads it: `>=`, `>`, `<=`, `<`, `=`, a caret or a bare version, whole or partial, joined by commas.** `scripts/advisories.mjs`, `within`. The database writes no other form today. One the reader can't read is INVALID, naming the advisory, never a pass.
- **An advisory for a crate stands unless a patched or an unaffected range holds the locked version or it is withdrawn.** `scripts/advisories.mjs`, `crateFault`. The first fixed version is the lowest patched bound above the lock. An informational advisory fails only when it is `unsound`; the others are printed by kind.
- **An advisory for an npm package is read from `advisories/github-reviewed/` alone, by its events in order, its listed versions and, where it has no fix, its last known affected range.** `scripts/advisories.mjs`, `packageFault`. A withdrawn one is skipped.
- **A snapshot's commit date is its entries' modification time,** which `git archive` sets to the commit's. `scripts/advisories.mjs`, `readSnapshot`. The archive is read once as a stream, hashed as it is read, and judged only if the hash is the row's.
- **With a snapshot missing, off its pin or over 14 days old, nothing is matched and only the BLOCKED lines print,** so the lane reads BLOCKED. `scripts/advisories.mjs`, `main`.
- **An ignore row names an open issue when its number is among the run's open issues.** `scripts/open-issues.mjs`. They are read only when a row is used, and the step is BLOCKED when they can't be.
- **A snapshot row's path names its source, not its commit,** so moving the pin edits one row's URL, hash and size, and the fetcher replaces the cached file. `scripts/fetch-lock.json`.
