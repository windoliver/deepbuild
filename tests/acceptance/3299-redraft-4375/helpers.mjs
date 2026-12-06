import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { APP_FILE, BUILD_SCRIPT, PANELS, ROOT, build, keeping, panelFolders, scriptRan, touch, unfresh, warm } from '../3299/helpers.mjs';

export { APP_FILE, BUILD_SCRIPT, ROOT, keeping };

const DEEPBUILD_MODULE = { name: '@deepbuild/panel.js', text: '// Written by DeepBuild each time it loads this panel (#1425): @deepbuild/panel, the one module a panel imports.\nexport {};\n' };

const cargoEnv = () => ({ ...process.env, PATH: [join(homedir(), '.cargo/bin'), process.env.PATH ?? '/usr/bin:/bin'].join(delimiter), CARGO_TERM_COLOR: 'never' });
const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');

const blocked = (why) => { throw new Error(`BLOCKED: ${why}`); };

function filesUnder(folder) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else out.push(path);
    }
  };
  if (existsSync(folder)) walk(folder);
  return out;
}

function snapshot(folder) {
  return new Map(filesUnder(folder).map((path) => [path, readFileSync(path)]));
}

function putBack(folder, before) {
  for (const path of filesUnder(folder)) if (!before.has(path)) rmSync(path, { force: true });
  for (const [path, bytes] of before) {
    if (!existsSync(path) || !readFileSync(path).equals(bytes)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
    }
  }
  const prune = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = join(dir, entry.name);
      prune(path);
      if (!readdirSync(path).length && ![...before.keys()].some((kept) => kept.startsWith(`${path}/`))) rmSync(path, { recursive: true, force: true });
    }
  };
  prune(folder);
}

export function buildPanelCheck() {
  const made = spawnSync('cargo', ['build', '--locked', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'panel-check'], { cwd: ROOT, env: cargoEnv(), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (made.status !== 0) blocked(`cargo build --locked -p deep-app --bin deep-app --features panel-check fails:\n${(made.stderr ?? made.error?.message ?? '').slice(-3000)}`);
  return join(targetDir(), 'debug', 'deep-app');
}

function loadInPlace(app, folder) {
  const out = join(mkdtempSync(join(tmpdir(), 'da3299r-')), 'check.json');
  const ran = spawnSync(app, ['panel-check', '--panel', join(ROOT, folder), '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', '40,40,800,600', '--updates', '1', '--out', out], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
  rmSync(dirname(out), { recursive: true, force: true });
  if (ran.status !== 0 && ran.status !== 1) blocked(`deep-app panel-check with no --host didn't load ${folder} (exit ${ran.status ?? ran.signal}): ${(ran.stderr ?? '').trim().slice(-600)}`);
}

export function filesALoadWrites() {
  const app = buildPanelCheck();
  const written = new Map();
  for (const folder of panelFolders()) {
    const full = join(ROOT, folder);
    const before = snapshot(full);
    try {
      loadInPlace(app, folder);
      for (const path of filesUnder(full)) {
        const bytes = readFileSync(path);
        if (!before.has(path) || !before.get(path).equals(bytes)) written.set(relative(ROOT, path), bytes);
      }
    } finally {
      putBack(full, before);
    }
  }
  for (const folder of panelFolders()) {
    const path = `${folder}/${DEEPBUILD_MODULE.name}`;
    if (!written.has(path)) written.set(path, Buffer.from(DEEPBUILD_MODULE.text));
  }
  return written;
}

export const shownNames = (written) => [...new Set([...written.keys()].map((path) => path.split('/').slice(4).join('/')))].sort().join(', ');

function writeAll(written) {
  for (const [path, bytes] of written) {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), bytes);
  }
}

function deleteAll(written) {
  for (const path of written.keys()) rmSync(join(ROOT, path), { force: true });
  for (const folder of panelFolders()) rmSync(join(ROOT, folder, '@deepbuild'), { recursive: true, force: true });
}

function keptPaths(written) {
  return [...new Set([...written.keys(), ...panelFolders().map((folder) => `${folder}/@deepbuild`), APP_FILE])];
}

export function firstCriterion() {
  const written = filesALoadWrites();
  const named = shownNames(written);
  return keeping(keptPaths(written), () => {
    deleteAll(written);
    warm();
    touch(APP_FILE);
    const without = build();
    const failures = { writing: [], digest: [], deleting: [] };
    if (!without.digest) failures.digest.push(`deep-show's build script hands the binary no DEEP_SOURCE_DIGEST (${without.output})`);
    writeAll(written);
    const withWritten = build();
    failures.writing.push(...unfresh(`writing ${named} into the folders of ${PANELS}`, without, withWritten));
    touch(APP_FILE);
    const withFiles = build();
    if (!scriptRan(withWritten, withFiles)) failures.digest.push(`after a touch of ${APP_FILE}, deep-show's build script did not run again, so no digest was read with the panel files there`);
    else if (withFiles.digest !== without.digest) failures.digest.push(`the source digest differs with ${named} there: ${withFiles.digest} with them, ${without.digest} without`);
    deleteAll(written);
    const deleted = build();
    failures.deleting.push(...unfresh(`deleting ${named} from the folders of ${PANELS}`, withFiles, deleted));
    return { failures, named };
  });
}
