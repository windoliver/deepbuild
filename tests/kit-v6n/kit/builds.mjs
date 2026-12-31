import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const STORE = { bytes: 2 * 2 ** 30, one: 100 * 2 ** 20, hours: 24, every: 10 };
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hoursSince = (time) => (Date.now() - time) / 3_600_000;

/** What the build of the packages does not read. Everything else of the tree is in the key, so a new input counts by itself. All crates are: the build compiles one of them, and cargo reads the manifests of all. */
const UNREAD = /^(tests|docs|benchmarks|evidence|\.github|\.claude)\/|^packages\/[^/]+\/test\//;
const DIST = /^packages\/[^/]+\/dist\//;

export const PACKAGES_BUILDS = ['npm run build --workspaces --if-present', 'node scripts/build-packages.mjs'];
export const buildsPackages = ({ kind, run, bare }) => kind === 'build' && bare === undefined && PACKAGES_BUILDS.includes(run.join(' '));

/** Every file in the packages' dist folders, with its hash and mode; an error when something there is no plain file. */
export function outputsOf(tree) {
  const files = [];
  const walk = (folder) => {
    for (const name of readdirSync(join(tree, folder)).sort()) {
      const path = `${folder}/${name}`, stat = lstatSync(join(tree, path));
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) files.push({ path, mode: stat.mode & 0o777, bytes: stat.size, sha256: sha256(readFileSync(join(tree, path))) });
      else throw Error(`${path} is neither a file nor a folder`);
    }
  };
  for (const name of readdirSync(join(tree, 'packages')).sort()) {
    const folder = `packages/${name}/dist`, stat = lstatSync(join(tree, folder), { throwIfNoEntry: false });
    if (stat?.isDirectory()) walk(folder);
    else if (stat) throw Error(`${folder} is no folder`);
  }
  return files;
}
/** The paths at which two lists of files differ. */
export function differing(ours, theirs) {
  const line = ({ path, mode, sha256: hash }) => `${path}\0${mode}\0${hash}`;
  const [one, other] = [ours, theirs].map((files) => new Set(files.map(line)));
  return [...new Set([...ours.filter((file) => !other.has(line(file))), ...theirs.filter((file) => !one.has(line(file)))].map(({ path }) => path))].sort();
}

const sizeOf = (folder) => {
  const sizes = (path) => readdirSync(path, { withFileTypes: true }).map((item) => (item.isDirectory() ? sizes(join(path, item.name)) : statSync(join(path, item.name)).size)).reduce((sum, size) => sum + size, 0);
  try {
    return sizes(folder);
  } catch {
    return 0;
  }
};

/** The kept builds of the packages, one folder a key, outside every run's folder. Whatever goes wrong here, the packages are built as if it were not there. */
export class Builds {
  constructor(root) {
    this.root = root;
    this.stop = join(root, 'STOPPED');
    this.dropped = 0;
    mkdirSync(root, { recursive: true });
  }

  /** Why no run may take a kept build any more, or nothing. */
  stopped() {
    try {
      return readFileSync(this.stop, 'utf8').trim() || 'its stop file gives no reason';
    } catch (error) {
      return error.code === 'ENOENT' ? null : `its stop file cannot be read (${error.code})`;
    }
  }

  /** An error when packages/ holds a file git ignores that is neither built nor installed: the build may read it or have written it, and no key or kept list would show it. */
  refuseStrays({ tree, git }) {
    const { ok, text } = git(['ls-files', '-o', '-i', '--exclude-standard', '--directory', '--', 'packages'], tree);
    if (!ok) throw Error('git ls-files failed');
    const stray = text.split('\n').filter(Boolean).find((path) => !/^packages\/[^/]+\/(dist|node_modules)(\/|$)/.test(path));
    if (stray) throw Error(`git ignores ${stray}, which no key holds`);
  }

  /** The key of a build: every file of the tree it can read, what the dist folders hold before it, the tools and the machine's settings. */
  keyOf({ tree, git, env, more }) {
    this.refuseStrays({ tree, git });
    const { ok, text } = git(['ls-tree', '-r', 'HEAD'], tree);
    if (!ok) throw Error('git ls-tree failed');
    const sources = text.split('\n').filter((line) => line && !UNREAD.test(line.slice(line.indexOf('\t') + 1)));
    const tools = [['npm', '--version'], ['rustc', '-vV'], ['cargo', '-V'], ['cc', '--version']].map(([program, flag]) => {
      const { status, stdout } = spawnSync(program, [flag], { cwd: tree, env, encoding: 'utf8', timeout: 60_000 });
      if (status !== 0) throw Error(`${program} ${flag} failed`);
      return stdout;
    });
    const settings = ['.cargo/config', '.cargo/config.toml', '.npmrc'].map((path) => join(env.HOME, path)).map((path) => (existsSync(path) ? sha256(readFileSync(path)) : null));
    return sha256(JSON.stringify([more, process.version, process.arch, tools, settings, outputsOf(tree), sources]));
  }

  /** The kept build of a key, if it is whole enough to try and not over a day old. */
  entry(key) {
    try {
      const entry = JSON.parse(readFileSync(join(this.root, key, 'entry.json'), 'utf8')), age = hoursSince(entry.made);
      const whole = entry.files.length && entry.files.every(({ path }) => DIST.test(path) && !path.split('/').includes('..')) && Number.isSafeInteger(entry.bytes);
      return whole && entry.key === key && age >= 0 && age < STORE.hours ? entry : null;
    } catch {
      return null;
    }
  }

  /** Counts a hit, and says whether it is to be built all the same and compared: the tenth since the last comparison. */
  isDue(by) {
    const file = join(this.root, 'hits.log');
    appendFileSync(file, `${new Date().toISOString()} ${by}\n`);
    return readFileSync(file, 'utf8').split('\n').length > STORE.every;
  }
  compared() {
    writeFileSync(join(this.root, 'hits.log'), '');
  }

  /** How to copy a kept build into a tree, and how to put back what stood there. What stands there after the copying is read back and must be the kept list, nothing else. */
  laying(entry, tree) {
    const before = entry.files.map(({ path }) => join(tree, path)).map((to) => ({ to, held: existsSync(to) && { bytes: readFileSync(to), mode: statSync(to).mode & 0o777 } }));
    const put = (to, { bytes, mode }) => {
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, bytes);
      chmodSync(to, mode);
    };
    return {
      lay: () => {
        for (const { path, mode } of entry.files) put(join(tree, path), { bytes: readFileSync(join(this.root, entry.key, 'files', path)), mode });
        const [off] = differing(outputsOf(tree), entry.files);
        if (off) throw Error(`${off} is not as it was built`);
      },
      undo: () => {
        for (const { to, held } of before) held ? put(to, held) : rmSync(to, { force: true });
      },
    };
  }

  /** Keeps what a build wrote, whole or not at all. */
  keep({ key, tree, git, by }) {
    this.refuseStrays({ tree, git });
    const files = outputsOf(tree), bytes = files.reduce((sum, file) => sum + file.bytes, 0);
    if (!files.length) throw Error('it wrote nothing');
    if (bytes > STORE.one) throw Error(`it wrote ${Math.round(bytes / 2 ** 20)} MiB`);
    this.trim(bytes);
    const part = join(this.root, `part-${process.pid}-${Date.now()}`);
    try {
      for (const { path, sha256: hash } of files) {
        const read = readFileSync(join(tree, path)), to = join(part, 'files', path);
        if (sha256(read) !== hash) throw Error(`${path} changed while it was kept`);
        mkdirSync(dirname(to), { recursive: true });
        writeFileSync(to, read);
      }
      writeFileSync(join(part, 'entry.json'), JSON.stringify({ key, ...by, made: Date.now(), bytes, files }));
      renameSync(part, join(this.root, key));
    } finally {
      rmSync(part, { recursive: true, force: true });
    }
    this.trim(0);
  }

  /** Ends all reuse with a reason, and puts the kept build aside for whoever looks into it. Says whether the end was written. */
  refuse(key, reason) {
    for (const write of [() => appendFileSync(this.stop, `${reason}\n`), () => renameSync(join(this.root, key), join(this.root, `refused-${key}-${Date.now()}`))]) {
      try {
        write();
      } catch {}
    }
    return this.stopped() !== null;
  }

  drop(name) {
    rmSync(join(this.root, name), { recursive: true, force: true });
    this.dropped++;
  }

  /** Holds the store under its size with what is coming, the oldest build out first. What is half written or put aside counts too, and goes after a day. It touches only folders with names it gives itself. */
  trim(coming) {
    const names = readdirSync(this.root), folder = (name) => join(this.root, name);
    const aside = names.filter((name) => /^(part-\d+|refused-[0-9a-f]{64})-\d+$/.test(name)), kept = names.filter((name) => /^[0-9a-f]{64}$/.test(name)).map((name) => ({ name, entry: this.entry(name) }));
    const old = aside.filter((name) => hoursSince(Number(name.split('-').at(-1))) > STORE.hours);
    for (const name of [...old, ...kept.filter(({ entry }) => !entry).map(({ name }) => name)]) this.drop(name);
    const live = kept.filter(({ entry }) => entry).sort((a, b) => a.entry.made - b.entry.made);
    let total = coming + live.reduce((sum, { entry }) => sum + entry.bytes, 0) + aside.filter((name) => !old.includes(name)).reduce((sum, name) => sum + sizeOf(folder(name)), 0);
    while (total > STORE.bytes && live.length) {
      const { name, entry } = live.shift();
      total -= entry.bytes;
      this.drop(name);
    }
  }
}
