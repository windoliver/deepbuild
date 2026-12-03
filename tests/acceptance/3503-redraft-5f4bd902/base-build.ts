import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';

export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};

const said = (error: unknown) => String((error as Error)?.message ?? error).slice(0, 800);

function git(repo: string, args: string[]): Buffer {
  return execFileSync('git', ['-C', repo, ...args], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function mergeBase(repo: string): string {
  try {
    return git(repo, ['merge-base', 'HEAD', 'origin/main']).toString('utf8').trim();
  } catch (error) {
    return blocked(`the merge base can't be computed with git merge-base HEAD origin/main: ${said(error)}`);
  }
}

function show(repo: string, rev: string, path: string): string | null {
  try {
    return git(repo, ['show', `${rev}:${path}`]).toString('utf8');
  } catch {
    return null;
  }
}

function treeOf(repo: string, rev: string): string[] {
  try {
    return git(repo, ['ls-tree', '-r', '-z', '--name-only', rev]).toString('utf8').split('\0').filter(Boolean);
  } catch (error) {
    return blocked(`the tree of ${rev} can't be listed: ${said(error)}`);
  }
}

function bare(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#') return line.slice(0, i);
  }
  return line;
}

interface Table { header: string | null; body: string[] }

function tables(text: string): Table[] {
  const out: Table[] = [{ header: null, body: [] }];
  for (const raw of text.split('\n')) {
    const line = bare(raw).trim();
    const head = /^\[\[?\s*([^\]]+?)\s*\]\]?$/.exec(line);
    if (head) out.push({ header: head[1]!.replace(/\s*\.\s*/g, '.'), body: [] });
    else if (line) out.at(-1)!.body.push(line);
  }
  return out;
}

function arrayOf(table: Table | undefined, key: string): string[] | null {
  if (!table) return null;
  const joined = table.body.join(' ');
  const match = new RegExp(`(?:^|\\s)${key}\\s*=\\s*\\[([^\\]]*)\\]`).exec(joined);
  if (!match) return null;
  return [...match[1]!.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]!);
}

const DEPENDENCY_TABLE = /^(?:target\.(?:'[^']*'|"[^"]*"|[^.]+)\.)?(?:dependencies|dev-dependencies|build-dependencies|dev_dependencies|build_dependencies)(?:\.([\w-]+))?$/;

interface Dependency { name: string; path?: string; workspace: boolean }

function dependencies(text: string): Dependency[] {
  const out: Dependency[] = [];
  for (const table of tables(text)) {
    const match = table.header ? DEPENDENCY_TABLE.exec(table.header) : null;
    if (!match) continue;
    if (match[1]) {
      const joined = table.body.join('\n');
      const path = /^path\s*=\s*"([^"]*)"/m.exec(joined)?.[1];
      out.push({ name: match[1], ...(path !== undefined ? { path } : {}), workspace: /^workspace\s*=\s*true/m.test(joined) });
      continue;
    }
    for (const line of table.body) {
      const entry = /^([\w-]+|"[^"]+")((?:\.[\w-]+)*)\s*=\s*(.*)$/.exec(line);
      if (!entry) continue;
      const name = entry[1]!.replace(/"/g, '');
      const value = `${entry[2] ? `${entry[2].slice(1)} = ` : ''}${entry[3]}`;
      const path = /(?:^|[{,\s])path\s*=\s*"([^"]*)"/.exec(value)?.[1];
      out.push({ name, ...(path !== undefined ? { path } : {}), workspace: /(?:^|[{,\s])workspace\s*=\s*true/.test(value) });
    }
  }
  return out;
}

function workspacePaths(root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const table of tables(root)) {
    if (table.header === 'workspace.dependencies') {
      for (const line of table.body) {
        const entry = /^([\w-]+)\s*=\s*(.*)$/.exec(line);
        const path = entry ? /(?:^|[{,\s])path\s*=\s*"([^"]*)"/.exec(entry[2]!)?.[1] : undefined;
        if (entry && path !== undefined) out.set(entry[1]!, path);
      }
    }
    const one = table.header ? /^workspace\.dependencies\.([\w-]+)$/.exec(table.header) : null;
    const path = one ? /^path\s*=\s*"([^"]*)"/m.exec(table.body.join('\n'))?.[1] : undefined;
    if (one && path !== undefined) out.set(one[1]!, path);
  }
  return out;
}

function inside(path: string, why: string): string {
  const normal = posix.normalize(path).replace(/\/$/, '');
  if (normal === '..' || normal.startsWith('../') || posix.isAbsolute(normal)) blocked(`${why} names ${path}, outside the repo`);
  return normal;
}

function packageName(manifest: string): string | undefined {
  const table = tables(manifest).find((t) => t.header === 'package');
  return table ? /^name\s*=\s*"([^"]*)"/m.exec(table.body.join('\n'))?.[1] : undefined;
}

function globbed(pattern: string, dirs: string[]): string[] {
  if (!/[*?[]/.test(pattern)) return [inside(pattern, 'the workspace members')];
  const regex = new RegExp(`^${pattern.split('/').map((part) => part.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')).join('/')}$`);
  return dirs.filter((dir) => regex.test(dir));
}

function lockGraph(lock: string, from: string): Set<string> {
  const packages = new Map<string, { version: string; deps: string[] }[]>();
  for (const block of lock.split(/^\[\[package\]\]\s*$/m).slice(1)) {
    const name = /^name\s*=\s*"([^"]*)"/m.exec(block)?.[1];
    const version = /^version\s*=\s*"([^"]*)"/m.exec(block)?.[1] ?? '';
    const list = /^dependencies\s*=\s*\[([^\]]*)\]/m.exec(block)?.[1] ?? '';
    if (!name) continue;
    const deps = [...list.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
    packages.set(name, [...(packages.get(name) ?? []), { version, deps }]);
  }
  if (!packages.has(from)) blocked(`Cargo.lock at the merge base lists no package ${from}`);
  const seen = new Set<string>();
  const queue = packages.get(from)!.map((p) => ({ name: from, version: p.version }));
  while (queue.length) {
    const { name, version } = queue.pop()!;
    const key = `${name} ${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const pkg of packages.get(name) ?? []) {
      if (pkg.version !== version) continue;
      for (const dep of pkg.deps) {
        const [depName, depVersion] = dep.split(' ');
        for (const candidate of packages.get(depName!) ?? []) if (!depVersion || candidate.version === depVersion) queue.push({ name: depName!, version: candidate.version });
      }
    }
  }
  return new Set([...seen].map((key) => key.split(' ')[0]!));
}

function prunePatches(text: string, graph: Set<string>, base: string, what: string): { text: string; paths: string[] } {
  const paths: string[] = [];
  let patching = false;
  const kept = text.split('\n').filter((raw) => {
    const line = bare(raw).trim();
    const head = /^\[\[?\s*([^\]]+?)\s*\]\]?$/.exec(line);
    if (head) {
      patching = /^patch(?:\.|$)/.test(head[1]!.replace(/\s+/g, ''));
      return true;
    }
    if (!patching || !line) return true;
    const entry = /^([\w-]+|"[^"]+")\s*=\s*\{(.*)\}$/.exec(line);
    if (!entry) return blocked(`${what} has a [patch] line this suite can't read: ${line}`);
    if (!graph.has(entry[1]!.replace(/"/g, ''))) return false;
    const path = /(?:^|[,\s])path\s*=\s*"([^"]*)"/.exec(entry[2]!)?.[1];
    if (path !== undefined) paths.push(inside(posix.join(base, path), what));
    return true;
  });
  return { text: kept.join('\n'), paths };
}

function rewriteMembers(root: string, members: string[]): string {
  const list = `members = [${members.map((m) => JSON.stringify(m)).join(', ')}]`;
  let text = root;
  let replaced = false;
  for (const key of ['default-members', 'members']) {
    const at = new RegExp(`^\\s*${key}\\s*=\\s*\\[`, 'm').exec(text);
    if (!at) continue;
    let end = at.index + at[0].length;
    let quote: string | null = null;
    for (; end < text.length; end++) {
      const c = text[end]!;
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ']') break;
    }
    const lead = text.slice(at.index, at.index + at[0].length).match(/^\s*/)![0];
    text = `${text.slice(0, at.index)}${key === 'members' ? `${lead}${list}` : ''}${text.slice(end + 1)}`;
    if (key === 'members') replaced = true;
  }
  if (!replaced) blocked('the merge base\'s Cargo.toml has no [workspace] members array');
  return text;
}

function rustFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && e.name.endsWith('.rs')).map((e) => join(e.parentPath, e.name));
}

function reads(src: string, crate: string, file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const fileDir = posix.dirname(file.slice(src.length + 1));
  const out: string[] = [];
  for (const m of text.matchAll(/include(?:_str|_bytes)?!\s*\(\s*"([^"]+)"\s*\)/g)) out.push(posix.join(fileDir, m[1]!));
  for (const m of text.matchAll(/#\[path\s*=\s*"([^"]+)"\]/g)) out.push(posix.join(fileDir, m[1]!));
  for (const m of text.matchAll(/env!\(\s*"CARGO_MANIFEST_DIR"\s*\)\s*,\s*"([^"]+)"/g)) out.push(posix.join(crate, m[1]!.replace(/^\/+/, '')));
  if (/(?:^|\/)build\.rs$/.test(file)) for (const m of text.matchAll(/"(\.\.\/[^"]*)"/g)) out.push(posix.join(crate, m[1]!));
  return out.map((p) => inside(p, file.slice(src.length + 1)));
}

function extract(repo: string, rev: string, paths: string[], src: string): void {
  if (!paths.length) return;
  let tar: Buffer;
  try {
    tar = git(repo, ['archive', '--format=tar', rev, ...paths]);
  } catch (error) {
    return blocked(`git archive of ${paths.join(', ')} at ${rev} failed: ${said(error)}`);
  }
  execFileSync('tar', ['-x', '-C', src], { input: tar, maxBuffer: 1 << 28 });
}

export function layOut(repo: string, rev: string, src: string, binaryCrate = 'deep-hook'): string[] {
  const tree = treeOf(repo, rev);
  const files = new Set(tree);
  const dirs = new Set<string>();
  for (const path of tree) for (let d = posix.dirname(path); d !== '.'; d = posix.dirname(d)) dirs.add(d);
  const rootText = show(repo, rev, 'Cargo.toml') ?? blocked(`${rev} has no Cargo.toml`);
  const lock = show(repo, rev, 'Cargo.lock') ?? blocked(`${rev} has no Cargo.lock`);
  const workspace = tables(rootText).find((t) => t.header === 'workspace');
  const patterns = arrayOf(workspace, 'members') ?? blocked(`${rev}'s Cargo.toml lists no workspace members`);
  const members = patterns.flatMap((p) => globbed(p, [...dirs])).filter((dir) => files.has(`${dir}/Cargo.toml`));
  const start = members.find((dir) => packageName(show(repo, rev, `${dir}/Cargo.toml`) ?? '') === binaryCrate) ?? blocked(`no workspace member of ${rev} is the package ${binaryCrate}`);
  const shared = workspacePaths(rootText);
  const crates: string[] = [];
  const queue = [start];
  while (queue.length) {
    const dir = queue.shift()!;
    if (crates.includes(dir)) continue;
    const manifest = show(repo, rev, `${dir}/Cargo.toml`) ?? blocked(`${rev} has no ${dir}/Cargo.toml, which a path dependency names`);
    crates.push(dir);
    for (const dep of dependencies(manifest)) {
      if (dep.path !== undefined) queue.push(inside(posix.join(dir, dep.path), `${dir}/Cargo.toml`));
      else if (dep.workspace && shared.has(dep.name)) queue.push(inside(shared.get(dep.name)!, 'Cargo.toml [workspace.dependencies]'));
    }
  }
  const graph = lockGraph(lock, binaryCrate);
  const root = prunePatches(rewriteMembers(rootText, crates), graph, '.', `${rev}'s Cargo.toml`);
  const configName = ['.cargo/config.toml', '.cargo/config'].find((p) => files.has(p));
  const config = configName ? prunePatches(show(repo, rev, configName)!, graph, '.', `${rev}'s ${configName}`) : null;
  const toolchain = ['rust-toolchain.toml', 'rust-toolchain'].filter((p) => files.has(p));
  const wanted = [...crates, ...root.paths, ...(config?.paths ?? []), ...toolchain];
  mkdirSync(src, { recursive: true });
  extract(repo, rev, [...wanted, 'Cargo.lock'], src);
  writeFileSync(join(src, 'Cargo.toml'), root.text);
  if (config && configName) {
    mkdirSync(join(src, '.cargo'), { recursive: true });
    writeFileSync(join(src, configName), config.text);
  }
  const taken = new Set(wanted);
  const covered = (path: string) => [...taken].some((t) => path === t || path.startsWith(`${t}/`));
  const scanned = new Set<string>();
  for (;;) {
    const more = new Set<string>();
    for (const crate of crates) {
      for (const file of rustFiles(join(src, crate))) {
        if (scanned.has(file)) continue;
        scanned.add(file);
        for (const path of reads(src, crate, file)) if (!covered(path) && (files.has(path) || dirs.has(path))) more.add(path);
      }
    }
    if (!more.size) break;
    extract(repo, rev, [...more], src);
    for (const path of more) taken.add(path);
  }
  return [...taken].sort();
}

export function buildDebug(src: string, target: string, timeoutMs: number): Promise<string> {
  const binary = join(target, 'debug', 'deep-hook');
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ['CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR', 'CARGO_BUILD_TARGET']) delete env[key];
  const args = ['-n', '10', 'cargo', 'build', '--offline', '-p', 'deep-hook', '--manifest-path', join(src, 'Cargo.toml'), '--target-dir', target];
  return new Promise((resolve, reject) => {
    const child = spawn('nice', args, { cwd: src, env, stdio: ['ignore', 'ignore', 'pipe'], detached: true });
    let err = '';
    child.stderr!.setEncoding('utf8').on('data', (chunk: string) => { err = (err + chunk).slice(-4000); });
    const timer = setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }, timeoutMs); // deadline: a build that never ends is stopped by its own process group's PID and reads BLOCKED with what cargo printed
    child.on('error', (error) => { clearTimeout(timer); reject(Error(`BLOCKED: cargo could not start for the merge base's deep-hook: ${said(error)}`)); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0 && existsSync(binary)) resolve(binary);
      else reject(Error(`BLOCKED: the merge base's deep-hook did not build (cargo ${args.slice(3).join(' ')} ended ${signal ?? code}): ${err.slice(-2000)}`));
    });
  });
}
