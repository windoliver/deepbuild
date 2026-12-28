// The files a job reads, watched through the OS (#2648): a job whose answer comes from them works again when one of
// them changes, not on every beat.
import { lstatSync, statSync, watch, type BigIntStats, type FSWatcher } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const FOLDER_POLL_MS = 1000;
const stamp = (s: BigIntStats): string => `${s.ino}:${s.mtimeNs}:${s.ctimeNs}:${s.size}`;
const entryStamp = (path: string): string | null => {
  try {
    return stamp(lstatSync(path, { bigint: true }));
  } catch {
    return null;
  }
};
const statStamp = (path: string): string | null => {
  try {
    return stamp(statSync(path, { bigint: true }));
  } catch {
    return null;
  }
};
interface Folder { stamp: string; names: Map<string, string | null> }
const afterLoopHoldsNewWatches = (then: () => void): void => { setImmediate(() => setImmediate(then)); };
const polled = new Set<() => void>();
let pollTimer: NodeJS.Timeout | undefined;
const nearest = (path: string): string => (dirname(path) !== path && entryStamp(dirname(path)) === null ? nearest(dirname(path)) : path);

/**
 * Calls `changed` when a file it watches changes. A file whose content is read and that exists is watched itself
 * (kqueue on macOS, inotify on Linux), which reports a write, a replacement or a removal at once whatever else the
 * machine is doing. A program is watched only through its folder, for being installed, replaced or removed: on macOS
 * running a program fires its own file's watch, and agents run theirs all day. So is a file that doesn't exist, for
 * being made, through the nearest folder that exists. A folder's stat is read every second, its named entries once it
 * changed: its FSEvents watch on macOS can stay silent, a close waits on a busy fseventsd. A job sees a file at once.
 */
export class FileWatch {
  private readonly files = new Map<string, FSWatcher>();
  private readonly folders = new Map<string, Folder>();
  private readonly poll = (): void => this.readFolders();
  constructor(private readonly changed: () => void) {}

  /**
   * Watches exactly these: `read`, files whose content is read, and `run`, programs whose presence is. False when one
   * couldn't be watched, by itself or by a folder that exists.
   */
  set(read: Iterable<string>, run: Iterable<string> = []): boolean {
    const wanted = new Set(read);
    const byFolder = new Map<string, Set<string>>();
    const inFolder = (file: string) => byFolder.set(dirname(file), (byFolder.get(dirname(file)) ?? new Set()).add(basename(file)));
    let all = true;
    for (const [file, watcher] of this.files) {
      if (wanted.has(file)) continue;
      watcher.close();
      this.files.delete(file);
    }
    for (const file of wanted) {
      if (this.files.has(file)) continue;
      const code = this.watchFile(file);
      if (code === 'ENOENT') inFolder(nearest(file));
      else if (code) all = false;
    }
    for (const program of run) inFolder(nearest(program));
    for (const folder of this.folders.keys()) if (!byFolder.has(folder)) this.folders.delete(folder);
    for (const [folder, names] of byFolder) if (!this.watchFolder(folder, names)) all = false;
    this.pollWhileWatching();
    return all;
  }

  close(): void {
    for (const watcher of this.files.values()) watcher.close();
    this.files.clear();
    this.folders.clear();
    this.pollWhileWatching();
  }

  /** Watches a file itself; the error's code when it can't, ENOENT when it doesn't exist. */
  private watchFile(file: string): string | undefined {
    try {
      const was = statStamp(file);
      let heard = false;
      const watcher = watch(file, { persistent: false }, (event) => {
        heard = true;
        // Renamed, replaced or removed, the file the watch holds is no longer the one at its path: watch it again.
        if (event === 'rename') this.drop(file, watcher);
        this.changed();
      });
      afterLoopHoldsNewWatches(() => {
        if (heard || this.files.get(file) !== watcher || statStamp(file) === was) return;
        this.drop(file, watcher);
        this.changed();
      });
      watcher.on('error', () => {
        this.drop(file, watcher);
        this.changed();
      });
      this.files.set(file, watcher);
      return undefined;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code === 'ENOTDIR' ? 'ENOENT' : code ?? 'unknown';
    }
  }
  private drop(file: string, watcher: FSWatcher): void {
    watcher.close();
    if (this.files.get(file) === watcher) this.files.delete(file);
  }

  /** Watches a folder for entries of these names; true when it is watched, or doesn't exist either. */
  private watchFolder(folder: string, names: Set<string>): boolean {
    const held = this.folders.get(folder);
    const stamped = (name: string): [string, string | null] => [name, held?.names.has(name) ? held.names.get(name)! : entryStamp(join(folder, name))];
    if (held) {
      held.names = new Map([...names].map(stamped));
      return true;
    }
    try {
      this.folders.set(folder, { stamp: stamp(statSync(folder, { bigint: true })), names: new Map([...names].map(stamped)) });
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code === 'ENOENT' || code === 'ENOTDIR';
    }
  }
  private pollWhileWatching(): void {
    if (this.folders.size) polled.add(this.poll);
    else polled.delete(this.poll);
    if (polled.size && !pollTimer) (pollTimer = setInterval(() => { for (const poll of [...polled]) poll(); }, FOLDER_POLL_MS)).unref();
    else if (!polled.size && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }
  private readFolders(): void {
    let changed = false;
    for (const [folder, held] of this.folders) {
      const now = statStamp(folder);
      if (now === held.stamp) continue;
      if (now === null) {
        this.folders.delete(folder);
        changed = true;
        continue;
      }
      held.stamp = now;
      for (const [name, was] of held.names) {
        const entry = entryStamp(join(folder, name));
        if (entry === was) continue;
        held.names.set(name, entry);
        changed = true;
      }
    }
    this.pollWhileWatching();
    if (changed) this.changed();
  }
}
