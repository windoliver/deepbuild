# 0032: A restore keeps the record it replaces

Status: accepted (#3459). The decisions below were held in comments that main's comment ratchet counted past their files' ceilings; they are written nowhere else.

## What is kept, and where

- **The record a restore replaces is kept.** `packages/hub/src/backup.ts`, `restoreCommand`. Its ledger, evidence and wiki move by rename into one folder in a backup's layout, so `deep restore` of that folder puts it back. Nothing of the replaced record is copied or deleted.
- **One kept folder.** `packages/hub/src/paths.ts`, `kept`; `backup.ts`, `keptSaid`. The folder an earlier restore kept goes when a later one keeps its own, as the sentence you confirmed said, by the day it was made. Where that folder is the one being restored, it is put back in its place instead.
- **The folder being filled has its own name.** `packages/hub/src/paths.ts`, `keeping`. It is the kept folder while a restore moves the replaced record into it: made before the marker, and renamed to `kept` once whole. With the marker, its being there means the move aside hasn't finished; without the marker, nothing was moved into it.
- **A filling folder with files and no marker was filled by hand, and stays as it is.** `backup.ts`, `restoreCommand`. After a restore it is empty; should it not be, it stays, and the next restore names it.
- **Where there is no record there is nothing to keep.** `backup.ts`, `keeps`. The folder an earlier restore kept then stays as it is.
- **What the wiki last wrote goes with its folder.** `backup.ts`, `written`. It is kept beside the wiki folder (#356), so no restored page reads as your edit. A marker written before restores kept anything (#572) staged no wiki file; that restore finishes with the backup's, as it would have then.
- **The move aside is one of the hub's numbered durable write points.** `packages/hub/src/vfs.ts`, `restore_aside`: the replaced record moved aside whole into the kept folder, before the backup's is put in.
- **The doctor names the kept record, with its size and the day it was kept.** `packages/hub/src/doctor.ts`, `doctorItems`; `disk.ts`, `sizeOf`, the bytes a folder's files hold. Removing it is yours.

## The sentence you confirm

- **It says what the restore takes away.** `backup.ts`, `lossSaid` and `utc`; `packages/record/src/index.ts`, `restoreLoss` and `RestoreLoss`. The loss is read before the OS asks you, and both files are only read. A time is named to the minute in UTC. It also names the folder the replaced record is kept in (`keptSaid`).
- **`none`:** no record is there, or the one there holds no events table.
- **`later`:** the record holds the backup's last event at its log position, so the backup is an earlier copy of it. It carries how many events the record holds past that one, and the newest one's time. The newest is the one appended last, by its log position, whatever time its writer gave it.
- **`earlier`:** the backup holds the record's last event at its position, so the restore takes no event away.
- **`other`:** neither holds the other's last event, so the backup wasn't taken from this record. It carries how many events the record holds.
- **Reading the backup leaves its folder as it was.** `restoreLoss`. A read-only connection to a file in WAL mode makes its `-wal` and `-shm`; the ones it made in the backup's folder are removed again.

## A restore cut off midway

- **Everything is readied beside its place, on disk, first.** `backup.ts`, `restoreCommand`. A failure up to there leaves the record as it was.
- **From the marker on, the record and its folders change one by one.** `backup.ts`, `restoreCommand`; `paths.ts`, `restoring`. The marker stops a hub starting on a mix of the two. It names the restored folder, then `kept` where the restore keeps the record it replaces; a marker without that line keeps nothing.
- **A cut restore finishes from what it readied, whatever its folder holds now.** `backup.ts`, `restoreCommand`; `packages/record/src/index.ts`, `resumeRestore` and `readied`. The readied backup is still beside the record, or, where it was already put in place, the record is as it is with nothing left to put. Neither file is changed until `put`. On a rerun, a folder with nothing staged was already put in place.
- **The replaced record's WAL and shared-memory files are removed at the swap.** `readied`. They would otherwise be read as the restored record's.
