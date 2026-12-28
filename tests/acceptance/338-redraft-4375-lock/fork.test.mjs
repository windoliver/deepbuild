import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const UPSTREAM_AT_A_COMMIT = 'git+https://github.com/longbridge/gpui-kit?rev=';
const PINNED = `${UPSTREAM_AT_A_COMMIT}e97fe438129c5e4ccab504f2e6fafd9a4e396bba#e97fe438129c5e4ccab504f2e6fafd9a4e396bba`;

function parseLockPackages(lock) {
  return lock.split(/^\[\[package\]\]$/m).slice(1).map((block) => ({
    name: block.match(/^name = "([^"]+)"$/m)?.[1],
    source: block.match(/^source = "([^"]+)"$/m)?.[1] ?? null,
    dependencies: [...(block.match(/^dependencies = \[([^\]]*)\]/m)?.[1] ?? '').matchAll(/"([^" ]+)[^"]*"/g)].map((match) => match[1]),
  }));
}

function lockProblems(lock) {
  const problems = [];
  const packages = parseLockPackages(lock);
  const kits = packages.filter((pkg) => pkg.name === 'gpui-kit');
  if (kits.length !== 1) problems.push(`Cargo.lock holds ${kits.length} gpui-kit packages, not exactly one`);
  for (const kit of kits) if (!(kit.source ?? '').startsWith(UPSTREAM_AT_A_COMMIT)) problems.push(`Cargo.lock's gpui-kit comes from ${JSON.stringify(kit.source ?? 'this workspace')}, not ${UPSTREAM_AT_A_COMMIT}: a fork`);
  if (packages.some((pkg) => pkg.name === 'gpui-shell')) problems.push('Cargo.lock still holds gpui-shell');
  for (const pkg of packages) if (pkg.name !== 'gpui-kit' && pkg.dependencies.includes('gpui-component')) problems.push(`Cargo.lock's ${pkg.name} depends on gpui-component, which only gpui-kit may list`);
  return problems;
}

function manifestProblems(manifests) {
  const problems = [];
  for (const [path, text] of Object.entries(manifests)) {
    if (/^\[patch\b/m.test(text)) problems.push(`${path} has a [patch] table: a fork`);
    for (const match of text.matchAll(/^(gpui(?:-kit|-shell|-component)?)\s*=\s*\{([^}]*)\}/gm)) if (/\bpath\s*=/.test(match[2])) problems.push(`${path}: ${match[1]} comes from a path, not upstream: a fork`);
  }
  return problems;
}

function forkProblems({ lock, manifests }) {
  return [...lockProblems(lock), ...manifestProblems(manifests)];
}

function readRepoLockAndManifests(repo) {
  const paths = ['Cargo.toml', ...readdirSync(join(repo, 'crates'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `crates/${entry.name}/Cargo.toml`)];
  const manifests = Object.fromEntries(paths.filter((path) => existsSync(join(repo, path))).map((path) => [path, readFileSync(join(repo, path), 'utf8')]));
  return { lock: readFileSync(join(repo, 'Cargo.lock'), 'utf8'), manifests };
}

function lockPackage(name, source, dependencies = []) {
  return `[[package]]\nname = "${name}"\nversion = "0.11.0"\n${source ? `source = "${source}"\n` : ''}${dependencies.length ? `dependencies = [\n${dependencies.map((dep) => ` "${dep}",`).join('\n')}\n]\n` : ''}`;
}

function plantLock(...packages) {
  return `version = 4\n\n${packages.join('\n')}`;
}

const cleanLock = () => plantLock(
  lockPackage('deep-app', null, ['gpui-kit']),
  lockPackage('gpui-component', PINNED, ['anyhow', 'gpui-component-macros']),
  lockPackage('gpui-kit', PINNED, ['gpui-base', 'gpui-component', 'gpui-kit-assets']),
);
const cleanManifests = () => ({
  'Cargo.toml': '[workspace]\nmembers = ["crates/deep-app"]\n',
  'crates/deep-app/Cargo.toml': `[package]\nname = "deep-app"\n\n[dependencies]\ngpui-kit = { git = "https://github.com/longbridge/gpui-kit", rev = "e97fe438129c5e4ccab504f2e6fafd9a4e396bba", default-features = false }\n`,
});

const refuses = (problems, pattern) => assert.ok(problems.some((problem) => pattern.test(problem)), `expected a problem matching ${pattern}, got:\n${problems.join('\n') || '(none)'}`);

test('#338 scope after #4375: Cargo.lock pins one gpui-kit from upstream at a commit, holds no gpui-shell, lists gpui-component under gpui-kit alone, and no crate manifest patches gpui-kit or takes a gpui crate from a path', () => {
  const problems = forkProblems(readRepoLockAndManifests(root));
  assert.deepEqual(problems, [], `\n${problems.join('\n')}`);
});

test('#338 scope after #4375: planted locks and manifests with a forked gpui-kit, a path gpui-kit, a [patch] table, a left-over gpui-shell or a gpui-component another package depends on are each refused by name, and a clean plant passes', async (t) => {
  await t.test('a clean plant with gpui-kit from upstream and gpui-component under gpui-kit alone passes', () => {
    assert.deepEqual(forkProblems({ lock: cleanLock(), manifests: cleanManifests() }), []);
  });
  await t.test('a forked gpui-kit URL is refused', () => {
    const lock = cleanLock().replace(`name = "gpui-kit"\nversion = "0.11.0"\nsource = "${PINNED}"`, 'name = "gpui-kit"\nversion = "0.11.0"\nsource = "git+https://github.com/windoliver/gpui-kit?branch=canvas#abc"');
    refuses(forkProblems({ lock, manifests: cleanManifests() }), /gpui-kit comes from .*windoliver.*a fork/);
  });
  await t.test('a path gpui-kit is refused', () => {
    const manifests = { ...cleanManifests(), 'crates/deep-app/Cargo.toml': '[package]\nname = "deep-app"\n\n[dependencies]\ngpui-kit = { path = "../../vendor/gpui-kit" }\n' };
    const lock = plantLock(lockPackage('deep-app', null, ['gpui-kit']), lockPackage('gpui-kit', null, ['gpui-component']), lockPackage('gpui-component', PINNED));
    const problems = forkProblems({ lock, manifests });
    refuses(problems, /crates\/deep-app\/Cargo\.toml: gpui-kit comes from a path/);
    refuses(problems, /gpui-kit comes from "this workspace"/);
  });
  await t.test('a [patch] table is refused', () => {
    const manifests = { ...cleanManifests(), 'Cargo.toml': '[workspace]\nmembers = ["crates/deep-app"]\n\n[patch."https://github.com/longbridge/gpui-kit"]\ngpui-kit = { git = "https://github.com/windoliver/gpui-kit" }\n' };
    refuses(forkProblems({ lock: cleanLock(), manifests }), /^Cargo\.toml has a \[patch\] table/);
  });
  await t.test('a left-over gpui-shell is refused', () => {
    const lock = plantLock(lockPackage('gpui-component', PINNED), lockPackage('gpui-kit', PINNED, ['gpui-component']), lockPackage('gpui-shell', PINNED, ['gpui-kit']));
    refuses(forkProblems({ lock, manifests: cleanManifests() }), /still holds gpui-shell/);
  });
  await t.test('a gpui-component that a package other than gpui-kit depends on is refused', () => {
    const lock = plantLock(lockPackage('deep-app', null, ['gpui-component 0.11.0 (git+https://github.com/longbridge/gpui-kit?rev=e97fe43)', 'gpui-kit']), lockPackage('gpui-component', PINNED), lockPackage('gpui-kit', PINNED, ['gpui-component']));
    refuses(forkProblems({ lock, manifests: cleanManifests() }), /deep-app depends on gpui-component/);
  });
});
