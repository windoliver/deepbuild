import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type Op =
  | { kind: 'write'; ino: string; at: number; bytes: Buffer; path: string }
  | { kind: 'refused'; bytes: Buffer; path: string }
  | { kind: 'resize'; ino: string; size: number; path: string }
  | { kind: 'create' | 'folder' | 'remove'; ino: string; path: string }
  | { kind: 'rename' | 'link'; from: string; to: string }
  | { kind: 'sync'; id: string; op: string; ino: string; path: string }
  | { kind: 'synced'; id: string }
  | { kind: 'answer'; pid: number }
  | { kind: 'mark'; name: string };

export function readOps(log: string, data: string): Op[] {
  const held = existsSync(data) ? readFileSync(data) : Buffer.alloc(0);
  const slice = (at: string, length: string): Buffer => held.subarray(Number(at), Number(at) + Number(length));
  return readFileSync(log, 'utf8').split('\n').filter((line) => line !== '').map((line): Op => {
    const [kind, a = '', b = '', c = '', d = '', e = ''] = line.split('\t');
    switch (kind) {
      case 'W': return { kind: 'write', ino: a, at: Number(b), bytes: slice(d, c), path: e };
      case 'F': return { kind: 'refused', bytes: slice(a, b), path: c };
      case 'T': return { kind: 'resize', ino: a, size: Number(b), path: c };
      case 'C': return { kind: 'create', ino: a, path: b };
      case 'M': return { kind: 'folder', ino: a, path: b };
      case 'U': return { kind: 'remove', ino: a, path: b };
      case 'R': return { kind: 'rename', from: a, to: b };
      case 'L': return { kind: 'link', from: a, to: b };
      case 'B': return { kind: 'sync', id: a, op: b, ino: c, path: d };
      case 'S': return { kind: 'synced', id: a };
      case 'A': return { kind: 'answer', pid: Number(a) };
      case 'N': return { kind: 'mark', name: a };
      default: throw Error(`BLOCKED: the shim's log holds a line this suite can't read: ${line.slice(0, 200)}`);
    }
  });
}

class FileState {
  version = 0;
  keptVersion = 0;
  constructor(public live: Buffer, public kept: Buffer) {}
}
type Named = FileState | 'folder';
type Names = Map<string, Named>;
type Kept = { file: FileState; bytes: Buffer; version: number } | { folder: string; children: Names };

export interface Disk { cut: string; folders: string[]; files: Map<string, Buffer>; digest: string }

const isInside = (path: string, folder: string): boolean => folder === '' || path.startsWith(`${folder}/`);
const parentOf = (path: string): string => { const up = dirname(path); return up === '.' ? '' : up; };
const withoutTree = (names: Names, path: string): void => { for (const held of [...names.keys()]) if (held === path || isInside(held, path)) names.delete(held); };

const isLeftOut = (path: string): boolean => path.endsWith('-shm') || lstatSync(path).isSocket();

function namesUnder(root: string): Names {
  const names: Names = new Map();
  const walk = (folder: string): void => {
    for (const name of readdirSync(join(root, folder))) {
      const path = folder === '' ? name : `${folder}/${name}`;
      const full = join(root, path);
      if (isLeftOut(full)) continue;
      if (lstatSync(full).isDirectory()) { names.set(path, 'folder'); walk(path); continue; }
      const bytes = readFileSync(full);
      names.set(path, new FileState(bytes, bytes));
    }
  };
  walk('');
  return names;
}

function laidOver(held: Buffer, at: number, bytes: Buffer): Buffer {
  const out = Buffer.alloc(Math.max(held.length, at + bytes.length));
  held.copy(out);
  bytes.copy(out, at);
  return out;
}
function resizedTo(held: Buffer, size: number): Buffer {
  const out = Buffer.alloc(size);
  held.copy(out, 0, 0, Math.min(size, held.length));
  return out;
}

const digests = new WeakMap<Buffer, string>();
function digestOf(bytes: Buffer): string {
  const known = digests.get(bytes) ?? createHash('sha256').update(bytes).digest('hex');
  digests.set(bytes, known);
  return known;
}

function diskOf(names: Names, bytesOf: (file: FileState) => Buffer, cut: string): Disk {
  const reached = (path: string): boolean => { for (let up = parentOf(path); up !== ''; up = parentOf(up)) if (names.get(up) !== 'folder') return false; return true; };
  const kept = [...names].filter(([path]) => reached(path)).sort(([a], [b]) => (a < b ? -1 : 1));
  const files = new Map(kept.flatMap(([path, held]) => (held === 'folder' ? [] : [[path, bytesOf(held)] as const])));
  const folders = kept.flatMap(([path, held]) => (held === 'folder' ? [path] : []));
  const digest = createHash('sha256').update(JSON.stringify([folders, [...files].map(([path, bytes]) => [path, digestOf(bytes)])])).digest('hex');
  return { cut, folders, files, digest };
}

export class Replay {
  private readonly live: Names;
  private readonly kept: Names;
  private readonly byIno = new Map<string, FileState>();
  private readonly running = new Map<string, Kept[]>();
  private last: { file: FileState; at: number; bytes: Buffer } | undefined;

  constructor(before: string, private readonly root: string) {
    this.live = namesUnder(before);
    this.kept = new Map(this.live);
  }

  private within(path: string): string | undefined {
    if (path === this.root) return '';
    return path.startsWith(`${this.root}/`) ? path.slice(this.root.length + 1) : undefined;
  }

  private fileOf(ino: string, path: string): FileState {
    const at = this.within(path);
    const named = at === undefined ? undefined : this.live.get(at);
    const file = this.byIno.get(ino) ?? (named instanceof FileState ? named : new FileState(Buffer.alloc(0), Buffer.alloc(0)));
    this.byIno.set(ino, file);
    return file;
  }

  private childrenOf(folder: string): Names {
    return new Map([...this.live].filter(([path]) => parentOf(path) === folder));
  }

  private syncedBy(op: { op: string; ino: string; path: string }): Kept[] {
    const files = [...new Set([...this.live.values()].filter((held) => held instanceof FileState))];
    const asKept = (file: FileState): Kept => ({ file, bytes: file.live, version: file.version });
    if (op.op === 'syncfs') return [...files.map(asKept), ...['', ...[...this.live].filter(([, held]) => held === 'folder').map(([path]) => path)].map((folder) => ({ folder, children: this.childrenOf(folder) }))];
    const at = this.within(op.path);
    if (at === undefined) return [];
    if (at === '' || this.live.get(at) === 'folder') return [{ folder: at, children: this.childrenOf(at) }];
    return [asKept(this.fileOf(op.ino, op.path))];
  }

  private keep(synced: Kept): void {
    if ('file' in synced) {
      if (synced.version >= synced.file.keptVersion) { synced.file.kept = synced.bytes; synced.file.keptVersion = synced.version; }
      return;
    }
    for (const path of [...this.kept.keys()]) if (parentOf(path) === synced.folder && !synced.children.has(path)) withoutTree(this.kept, path);
    for (const [path, held] of synced.children) this.kept.set(path, held);
  }

  play(op: Op): void {
    switch (op.kind) {
      case 'write': {
        const file = this.fileOf(op.ino, op.path);
        file.live = laidOver(file.live, op.at, op.bytes);
        file.version++;
        this.last = { file, at: op.at, bytes: op.bytes };
        return;
      }
      case 'resize': {
        const file = this.fileOf(op.ino, op.path);
        if (file.live.length === op.size) return;
        file.live = resizedTo(file.live, op.size);
        file.version++;
        return;
      }
      case 'create': {
        const file = new FileState(Buffer.alloc(0), Buffer.alloc(0));
        this.byIno.set(op.ino, file);
        this.live.set(this.within(op.path)!, file);
        return;
      }
      case 'folder': this.live.set(this.within(op.path)!, 'folder'); return;
      case 'remove': withoutTree(this.live, this.within(op.path)!); return;
      case 'rename': case 'link': {
        const [from, to] = [this.within(op.from), this.within(op.to)];
        const moved = from === undefined ? [] : [...this.live].filter(([path]) => path === from || isInside(path, from));
        if (op.kind === 'rename' && from !== undefined) withoutTree(this.live, from);
        if (to !== undefined) { withoutTree(this.live, to); for (const [path, held] of moved) this.live.set(`${to}${path.slice(from!.length)}`, held); }
        return;
      }
      case 'sync': this.running.set(op.id, this.syncedBy(op)); return;
      case 'synced': for (const synced of this.running.get(op.id) ?? []) this.keep(synced); this.running.delete(op.id); return;
      default:
    }
  }

  powerCut(cut: string): Disk {
    return diskOf(this.kept, (file) => file.kept, cut);
  }

  tornLastWrite(cut: string): Disk | undefined {
    const last = this.last;
    const half = last?.bytes.subarray(0, last.bytes.length >> 1);
    if (!last || !half?.length || last.file.version === last.file.keptVersion) return undefined;
    const landed = [...this.live].filter(([, held]) => held === last.file).map(([path]) => path);
    if (!landed.length) return undefined;
    const names = new Map(this.kept);
    for (const path of landed) {
      for (let up = parentOf(path); up !== ''; up = parentOf(up)) names.set(up, 'folder');
      names.set(path, last.file);
    }
    const torn = laidOver(last.file.kept, last.at, half);
    return diskOf(names, (file) => (file === last.file ? torn : file.kept), cut);
  }

  unseenIn(real: string, judged: (path: string) => boolean): string[] {
    const there = namesUnder(real);
    const paths = [...new Set([...there.keys(), ...this.live.keys()])].filter(judged);
    return paths.filter((path) => {
      const [is, was] = [there.get(path), this.live.get(path)];
      return is instanceof FileState && was instanceof FileState ? !is.live.equals(was.live) : is !== was;
    });
  }
}

const CHANGES_THE_DISK: ReadonlySet<string> = new Set(['write', 'resize', 'create', 'folder', 'remove', 'rename', 'link']);

export function disksAfterEachCut(replay: Replay, ops: readonly Op[], from: number): Disk[] {
  const disks = new Map<string, Disk>();
  const add = (disk: Disk | undefined): void => { if (disk && !disks.has(disk.digest)) disks.set(disk.digest, disk); };
  const isFollowedInItsFile = (k: number): boolean => { const [op, next] = [ops[k]!, ops[k + 1]]; return op.kind === 'write' && next?.kind === 'write' && next.ino === op.ino; };
  const saidOf = (op: Op): string => `${op.kind}${'path' in op ? ` of ${op.path}` : 'to' in op ? ` onto ${op.to}` : ''}`;
  ops.forEach((op, k) => {
    replay.play(op);
    if (k < from) return;
    if (k === from || op.kind === 'synced') add(replay.powerCut(`a power cut after step ${k}, ${saidOf(op)}`));
    if (CHANGES_THE_DISK.has(op.kind) && !isFollowedInItsFile(k)) add(replay.tornLastWrite(`a power cut after step ${k}, ${saidOf(op)}, with the last unsynced write torn`));
  });
  return [...disks.values()];
}

export function layDisk(disk: Disk, root: string, modesOf: string): void {
  const modeOf = (path: string, otherwise: number): number => { const like = join(modesOf, path); return existsSync(like) ? statSync(like).mode & 0o777 : otherwise; };
  mkdirSync(root, { recursive: true, mode: modeOf('', 0o700) });
  for (const path of disk.folders) mkdirSync(join(root, path), { mode: modeOf(path, 0o700) });
  for (const [path, bytes] of disk.files) writeFileSync(join(root, path), bytes, { mode: modeOf(path, 0o600) });
}
