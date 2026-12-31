# 0181: A revision's closure listing and the document.closure check

Status: accepted (#1790, its first part: acceptance criteria 1 and 2). The issue's Scope gives the listing's fields, the roles, where the listing is read and how the check is asked. The design states the listing under Revision; the check kind, its `listing` input and its code are in the issue alone. The decisions below are the ones written nowhere else.

## What is listed

- **Every asset record of the envelope is an entry,** used by an item or not, since the document carries it. `crates/deep-show/src/verdict/closure.rs`, `closure_needs`. A record with `made_by` has the role `job_output`, any other `asset`, and its `name` is the record's ID.
- **A hash an item's params name with no record is an asset,** which is how a material's `maps` are reached. Its `name` is the path that names it. The hashes are those `document.validate`'s asset check reads (`crate::extended::hashes`), so a logic item's `carry_in.accepts` are not assets here either.
- **A pack version is listed by the digest of its manifest** with its recipe files read in place of their names, the digest the pack store already keeps, without its `d1:` mark. Its `bytes` are the length of that manifest's JSON text. Each row of the manifest's `assets` is an asset named `<owner>/<name>@<version>:<path>`, and each of `requires.packs` is followed to its end.
- **One content under one role is one entry.** `crates/deep-canvas/src/closure.rs`, `distinct`. A job's output that an item also names by hash stays one `job_output` entry.
- **The listing is JSON text** of `{doc, rev, entries, count, bytes}`, entries in the order of role, hash, name, kept in the evidence store by its hash. The show reply's `closure` is that hash.

## What the check reads

- **The check works out what the revision needs and compares it with a listing.** `document_closure_row`. The listing is the one its input's `listing` names, or the revision's own. Each needed entry the listing lacks, by role and hash, is one `document.closure_unlisted` issue holding `role`, `name` and `sha256`, and the row reads FAIL.
- **A listing that can't be read is BLOCKED `asset_missing`,** never PASS.
- **The code is not in the core's catalog list,** as `document.changes`'s is not (ADR 0050).

## Not decided here

- The scope line "evaluation, checks and exports read a blob only through the revision's listing" is open: this check compares the listing with what the revision needs, and no read is routed through the listing yet.
- A pack version this build lacks is not listed. `pack_missing` reports it as before; how a missing entry is listed and blocks is acceptance criterion 8.
- The roles `library`, `program`, `table` and `document` and `made_from` are later parts of #1790.
- A patch that changes only values must name the same listing as the revision before it (criterion 4). The listing holds its `rev`, as the issue gives its fields, so two revisions never share a hash as it stands: that part has to settle whether a kept listing keeps the `rev` that first wrote it.
- On a document several writers share, the listing's `rev` is the newest revision's, which can be later than the one a show at an earlier time presents.
