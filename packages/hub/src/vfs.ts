// The hub's durable writes, numbered. On a real disk a durable write point is just a write; under the design's
// test VFS (DEEP_HUB_TEST_VFS) each point is appended to a points file as it is made, the process can be cut
// right after any one of them as by kill -9, every sync can be held, and every write can be refused, as on a
// full disk. The ledger then lives in memory, and only what a FULL commit made durable reaches ledger.db, so a
// cut loses exactly what a power cut would: every NORMAL commit after the last FULL one.
import { closeSync, constants, existsSync, fsyncSync, openSync, renameSync, rmSync, statSync, writeFileSync, writeSync, type Dirent } from 'node:fs';
import { copyFile, mkdir, open, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import Database, { type Statement } from 'better-sqlite3';
import type { Backend } from '@deepbuild/record';
import type { VfsSettings } from './wire.js';

type PointKind = 'commit' | 'log_pos_block' | 'spool_read' | 'spool_removal' | 'evidence_rename' | 'rules_rewrite' | 'journal_rewrite' | 'terminals_rewrite'
  // An agent sync's (#148): its crash journal durable, a target renamed into place, that target's folder flushed, the sync recorded complete.
  | 'sync_intent' | 'sync_replace' | 'sync_flush' | 'sync_complete'
  // A restore's (#3459): the replaced record moved aside whole into the kept folder, before the backup's is put in.
  | 'restore_aside';

export interface Durable {
  /** Marks a durable write point just made. */
  point(kind: PointKind, detail?: { mode?: 'full' | 'normal'; ids?: string[]; path?: string }): void;
  /** One sync's worth of waiting, as a WAL checkpoint costs. */
  sync(): void;
  /** True when a write can be made durable in `dir` now. */
  probe(dir: string): boolean;
  /** The record's storage, or undefined for its own file storage. */
  backend(): Backend | undefined;
}

/** A real disk: points are plain writes, and the probe writes and syncs a small file. */
export const disk: Durable = {
  point() {},
  sync() {},
  probe(dir) {
    const file = join(dir, '.write-probe');
    try {
      const fd = openSync(file, 'w', 0o600);
      try {
        writeSync(fd, 'probe');
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      rmSync(file, { force: true });
      return true;
    } catch {
      return false;
    }
  },
  backend: () => undefined,
};

type Db = Database.Database;
const FLUSH_NEEDS_WRITE = process.platform === 'win32';

/** Replaces a state file atomically; callers that need durability use writeSynced. */
export function writeAtomic(path: string, bytes: Uint8Array): void {
  writeFileSync(`${path}.tmp`, bytes, { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

/** Writes `bytes` to `path` whole and synced: a temp file, fsync, then a rename. */
export function writeSynced(path: string, bytes: Uint8Array): void {
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, 'w', 0o600);
  try {
    writeSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
  // The rename lasts only once its folder is synced too.
  syncPath(dirname(path));
}

/**
 * Keeps the bytes of a state file that can't be read aside, synced, under its name and the time `now`, before anything
 * writes over it (#996): a cut before the rewrite finds the damaged file again, never an empty one. The new path.
 */
export function keepAside(path: string, bytes: Uint8Array, now: number): string {
  const aside = `${path}.${new Date(now).toISOString().replace(/:/g, '-')}`;
  writeSynced(aside, bytes);
  return aside;
}

/** Syncs the file or folder at `path`: its bytes, or for a folder the names in it. */
export function syncPath(path: string): void {
  if (FLUSH_NEEDS_WRITE && statSync(path).isDirectory()) return;
  const fd = openSync(path, FLUSH_NEEDS_WRITE ? 'r+' : 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Syncs the file or folder at `path` without holding up the thread. */
export async function synced(path: string): Promise<void> {
  if (FLUSH_NEEDS_WRITE && statSync(path).isDirectory()) return;
  const handle = await open(path, FLUSH_NEEDS_WRITE ? 'r+' : 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

const gone = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/**
 * Copies the folder `from` to `to`, which mustn't exist, each file and folder synced (#572). It copies plain files
 * and folders only, so no link is followed; skips a file still being written (the evidence store's `.tmp-` files, the
 * wiki's `.tmp` ones); and skips what retention removes mid-walk, as it would be gone a moment later anyway.
 */
export async function copySynced(from: string, to: string): Promise<void> {
  let entries: Dirent[];
  try {
    entries = await readdir(from, { withFileTypes: true });
  } catch (error) {
    if (gone(error)) return;
    throw error;
  }
  await mkdir(to, { mode: 0o700 });
  for (const entry of entries) {
    if (entry.name.startsWith('.tmp-') || entry.name.endsWith('.tmp')) continue;
    const [src, dst] = [join(from, entry.name), join(to, entry.name)];
    if (entry.isDirectory()) await copySynced(src, dst);
    if (!entry.isFile()) continue;
    try {
      await copyFile(src, dst, constants.COPYFILE_EXCL);
    } catch (error) {
      if (gone(error)) continue;
      throw error;
    }
    await synced(dst);
  }
  await synced(to);
}

export function testVfs(settings: VfsSettings): Durable {
  let n = 0;
  const kinds = new Map<string, number>();
  const held = new Int32Array(new SharedArrayBuffer(4));
  // Held open: a file open can cost milliseconds on a watched disk, and every commit is a point.
  const points = settings.points ? openSync(settings.points, 'a') : undefined;
  const refusing = () => settings.refuse !== undefined && existsSync(settings.refuse);
  const vfs: Durable = {
    point(kind, detail = {}) {
      n++;
      if (points !== undefined) writeSync(points, `${JSON.stringify({ n, kind, ...detail })}\n`);
      // Right after point n the process ends as by kill -9: nothing after it, and nothing unsynced, survives.
      const nth = (kinds.get(kind) ?? 0) + 1;
      kinds.set(kind, nth);
      if (settings.cutAfter === n || (settings.cutAt?.kind === kind && settings.cutAt.nth === nth)) {
        process.kill(process.pid, 'SIGKILL');
        // The signal lands a moment later: this thread makes no further write meanwhile.
        Atomics.wait(held, 0, 0);
      }
    },
    sync() {
      if (settings.syncDelayMs) Atomics.wait(held, 0, 0, settings.syncDelayMs);
    },
    probe: () => !refusing(),
    backend() {
      let file: string | undefined;
      // Each database's statements, prepared once: every commit runs the same three.
      const statements = new WeakMap<Db, Map<string, Statement>>();
      const prepared = (db: Db, sql: string): Statement => {
        let byText = statements.get(db);
        if (!byText) statements.set(db, (byText = new Map()));
        let s = byText.get(sql);
        if (!s) byText.set(sql, (s = db.prepare(sql).pluck()));
        return s;
      };
      const scalar = (db: Db, sql: string): unknown => {
        try {
          return prepared(db, sql).get();
        } catch {
          return undefined;
        }
      };
      return {
        name: 'test-vfs',
        open(path) {
          file = path;
          // What a FULL commit last wrote is what the disk holds.
          let image: Buffer | undefined;
          if (existsSync(path) && statSync(path).size > 0) {
            const saved = new Database(path, { readonly: true });
            try { image = saved.serialize(); } finally { saved.close(); }
            // serialize includes the WAL's committed pages. An in-memory image has no WAL file to open;
            // SQLite's format bytes name rollback journaling for that image, not for the file on disk.
            image[18] = image[19] = 1;
          }
          const db = image ? new Database(image) : new Database(':memory:');
          db.pragma('synchronous = NORMAL');
          return db;
        },
        commit(db, mode, work) {
          const before = Number(scalar(db, 'SELECT coalesce(max(log_pos), 0) FROM events') ?? 0);
          const block = scalar(db, "SELECT value FROM meta WHERE key = 'log_block_end'");
          db.transaction(() => {
            work();
            // A refused write fails at the commit, after the body ran, as a disk's does.
            if (refusing()) throw Error('SQLITE_IOERR: the test VFS refuses writes');
          })();
          const ids = prepared(db, 'SELECT id FROM events WHERE log_pos > ? ORDER BY log_pos').all(before) as string[];
          if (mode === 'full') {
            vfs.sync();
            // The image reaches ledger.db at once only when a cut is set up, the one way this process ends
            // without its close; otherwise the close writes it, so a sync costs its delay, not the ledger's size.
            if (settings.cutAfter !== undefined || settings.cutAt !== undefined) writeSynced(file!, db.serialize());
          }
          vfs.point(!ids.length && scalar(db, "SELECT value FROM meta WHERE key = 'log_block_end'") !== block ? 'log_pos_block' : 'commit', { mode, ids });
        },
        close(db) {
          // A clean close is a sync: the record commits FULL before it closes, so this writes nothing new.
          if (file && db.open) writeSynced(file, db.serialize());
          db.close();
        },
      };
    },
  };
  return vfs;
}
