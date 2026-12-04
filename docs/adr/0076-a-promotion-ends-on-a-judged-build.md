# 0076: A promotion ends on a judged build

Status: accepted (#4586).

## Decision

`deep hub promote` (#1334) writes `versions/promotion.json` before it switches `current`: the promoted commit, the build that was in, the promoting process by its PID and the instant it started (an instant, not `ps`'s local time, since a terminal and the login service needn't share a time zone), and where it copied the record. It copies the record first, through the hub's `record.backup`, into `versions/promotion-record`, before the promoted build's first write. The file goes once the health check reads PASS, or once the build that comes back has recorded the rollback's notice. `packages/hub/src/promotion.ts` holds the file; `promote.ts` writes it; `server.ts`, `runHub`, reads it at every start of the installed hub.

## Who settles a promotion that didn't end

A kill or a power cut runs none of promote's handlers, so the next hub start settles it, before the record opens:

- **The build in is the promoted one, and no promotion is judging it** (its process is gone, or it said why it rolled back): `current` names the build that was in again, and the start exits 75, so the login service starts that build.
- **The build in is the one that was in:** where it can't open the record, because the promoted build moved its schema, the copy is put back as `deep restore` puts a backup back (`backup.ts`, `restoreFrom`), and the record the promoted build wrote is kept in `replaced-record` ([0032](0032-a-restore-keeps-the-record-it-replaces.md)). Once the hub is up it records the one `build.rolled_back` notice and removes the file.

A rollback promote itself runs takes the same path: it writes why into the file, switches `current` back and waits for the notice. So one start records the notice, never promote and a start both.

`current` still switches before the health check, as the criteria name it. A promoted build that crashes before its own start reads the file never settles it, so the next `deep hub promote` that finds the file with its process gone does: it switches `current` back, restarts the hub on the build that was in, which settles the file as above, and refuses the new promotion until it is run again.

## The copy's folder

`record.backup` refuses a folder inside DeepBuild's own folder, except under `versions/`, which the backup doesn't copy. A copy into `versions/` is served to a command inside an agent's process tree too, as promote's drain and restart are: an agent can't read under `~/.deepbuild/`, so that copy takes nothing out of the record.
