// `deep install <folder>` (#351) shows the package's source and permissions first, then installs it through the hub
// once the OS confirms you: a cancelled prompt installs nothing, and the installer's refusal comes back named.
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { canonicalize, d1Digest } from '@deepbuild/contracts';
import { packageDigest } from '@deepbuild/extension-host';
import { withHub } from './hub.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));

/** A package that registers nothing, its manifest asking for the record and declaring a conflict. */
function pkg(home: string, id: string, extra: Record<string, unknown> = {}): string {
  const from = join(home, id.replace('/', '-'));
  mkdirSync(from, { recursive: true });
  writeFileSync(join(from, 'index.ts'), 'export default function (_deep: unknown): void {}\n');
  const manifest = { id, version: '1.2.0', access: { words: ['record'] }, conflicts: ['acme/rival'], ...extra };
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify(manifest));
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...manifest, digest: packageDigest(from) }));
  return from;
}
/** The package signed by a new Ed25519 key, which its envelope names: the key, as `ed25519:<hex>`. */
function signed(from: string): string {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const key = `ed25519:${publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex')}`;
  const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
  m.publisher_key = key;
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify(m));
  m.digest = packageDigest(from);
  m.signature = sign(null, canonicalize({ id: m.id, version: m.version, digest: m.digest, publisher_key: key } as never), privateKey).toString('hex');
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify(m));
  return key;
}
const install = (home: string, from: string, ...flags: string[]) => spawnSync(process.execPath, [CLI, 'install', ...flags, from], { env: { ...process.env, HOME: home }, encoding: 'utf8', timeout: 60_000 });
const installed = (root: string): string[] => {
  const file = join(root, 'extensions', 'installed.json');
  return existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object) : [];
};

/** The holders of the leases on record, in order: each load of the leasing package below adds one. */
function leaseHolders(root: string): string[] {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try {
    return (db.prepare("SELECT json_extract(data, '$.holder') AS h FROM events WHERE kind = 'lease.acquired' ORDER BY log_pos").all() as { h: string }[]).map((r) => r.h);
  } finally {
    db.close();
  }
}

describe('deep install', () => {
  it('a package it installs passes conformance and loads at once, and loads again at the next start, without a step of yours between', async () => {
    const confirm = join('/tmp', `deep-install-load-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (root, home, hub) => {
        // Each time it loads, it leases a key of its own kind: the record shows every load.
        const from = pkg(home, 'acme/leaser', { conflicts: [], access: { words: [] }, leases: [{ name: 'acme.rig', match: 'exact', cap: 100, cooldown: 0, cost: 0 }], requires: { preview: ['deep.lease'] } });
        writeFileSync(join(from, 'index.ts'), "export default async function (deep: any): Promise<void> {\n  await deep.lease({ kind: 'acme.rig', key: `rig-${Date.now()}` }, 'exclusive').catch(() => undefined);\n}\n");
        const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
        writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...m, digest: packageDigest(from) }));
        const done = install(home, from);
        expect(done.stdout).toContain('Installed acme/leaser@1.2.0');
        expect(done.status, done.stderr).toBe(0);
        expect(leaseHolders(root), 'it loaded once installed').toEqual(['ext:acme/leaser']);
        await hub.restart();
        for (const until = Date.now() + 5000; Date.now() < until && leaseHolders(root).length < 2; await new Promise((r) => setTimeout(r, 50)));
        expect(leaseHolders(root), 'it loaded again at the start').toEqual(['ext:acme/leaser', 'ext:acme/leaser']);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('a package installed before its conformance was kept is checked at the next start, and loads', async () => {
    const confirm = join('/tmp', `deep-install-unchecked-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (root, home, hub) => {
        const from = pkg(home, 'acme/leaser', { conflicts: [], access: { words: [] }, leases: [{ name: 'acme.rig', match: 'exact', cap: 100, cooldown: 0, cost: 0 }], requires: { preview: ['deep.lease'] } });
        writeFileSync(join(from, 'index.ts'), "export default async function (deep: any): Promise<void> {\n  await deep.lease({ kind: 'acme.rig', key: `rig-${Date.now()}` }, 'exclusive').catch(() => undefined);\n}\n");
        const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
        writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...m, digest: packageDigest(from) }));
        const done = install(home, from);
        expect(done.status, done.stderr).toBe(0);
        expect(leaseHolders(root)).toEqual(['ext:acme/leaser']);
        // Installed by a hub that kept no conformance result: the next start has none for it.
        await hub.restart(undefined, () => rmSync(join(root, 'extensions', 'checked.json'), { force: true }));
        for (const until = Date.now() + 5000; Date.now() < until && leaseHolders(root).length < 2; await new Promise((r) => setTimeout(r, 50)));
        expect(leaseHolders(root), 'the start ran its conformance and loaded it').toEqual(['ext:acme/leaser', 'ext:acme/leaser']);
        const checked = join(root, 'extensions', 'checked.json');
        const kept = JSON.parse(readFileSync(checked, 'utf8')) as Record<string, { passed: boolean }>;
        expect(Object.entries(kept).map(([k, v]) => [k, v.passed]), 'the result is kept for the next start').toEqual([['acme/leaser@1.2.0', true]]);
        // Once: the next start loads from the kept result and runs no conformance, so the file isn't written again.
        const written = statSync(checked).mtimeMs;
        await hub.restart();
        for (const until = Date.now() + 5000; Date.now() < until && leaseHolders(root).length < 3; await new Promise((r) => setTimeout(r, 50)));
        expect([leaseHolders(root).length, statSync(checked).mtimeMs], 'loaded again from the result kept, not checked again').toEqual([3, written]);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('a --safe start runs no conformance for a package with no kept result, and loads nothing (#1879)', async () => {
    const confirm = join('/tmp', `deep-install-safe-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (root, home, hub) => {
        const from = pkg(home, 'acme/leaser', { conflicts: [], access: { words: [] }, leases: [{ name: 'acme.rig', match: 'exact', cap: 100, cooldown: 0, cost: 0 }], requires: { preview: ['deep.lease'] } });
        writeFileSync(join(from, 'index.ts'), "export default async function (deep: any): Promise<void> {\n  await deep.lease({ kind: 'acme.rig', key: `rig-${Date.now()}` }, 'exclusive').catch(() => undefined);\n}\n");
        const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
        writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...m, digest: packageDigest(from) }));
        const done = install(home, from);
        expect(done.status, done.stderr).toBe(0);
        expect(leaseHolders(root)).toEqual(['ext:acme/leaser']);
        // No kept result, then a --safe start on the same home, while withHub's own hub is stopped: its conformance
        // would run the package's code, so none runs. The ready line comes after the start's checks and loads.
        const checked = join(root, 'extensions', 'checked.json');
        let seen: [boolean, string[]] | undefined;
        await hub.restart(undefined, async () => {
          rmSync(checked, { force: true });
          const safe = spawn(process.execPath, [CLI, 'hub', 'run', '--safe'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
          // Each wait is bounded, so the finally always stops the hub this test started, by its handle.
          const within = (ms: number, why: string, wait: (done: () => void, fail: (e: Error) => void) => void) => {
            let timer: NodeJS.Timeout | undefined;
            return new Promise<void>((resolve, reject) => { timer = setTimeout(() => reject(Error(why)), ms); wait(resolve, reject); }).finally(() => clearTimeout(timer));
          };
          const gone = () => safe.exitCode !== null || safe.signalCode !== null;
          try {
            await within(30_000, "the --safe hub wasn't ready within 30 s", (done, fail) => { safe.stdout.once('data', done); safe.once('exit', () => fail(Error('the --safe hub exited before it was ready'))); });
            seen = [existsSync(checked), leaseHolders(root)];
          } finally {
            safe.kill('SIGTERM');
            if (!gone()) await within(60_000, "the --safe hub didn't stop within 60 s of SIGTERM", (done) => safe.once('exit', done)).catch((e: unknown) => { safe.kill('SIGKILL'); throw e; });
          }
        });
        expect(seen, 'the --safe start ran no conformance and loaded nothing').toEqual([false, ['ext:acme/leaser']]);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('a package that fails conformance is installed but not loaded, and the reason is shown', async () => {
    const confirm = join('/tmp', `deep-install-fails-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (_root, home) => {
        const from = pkg(home, 'acme/broken', { conflicts: [] });
        writeFileSync(join(from, 'index.ts'), "export default function (deep: any): void {\n  deep.registerCheck('ext.broken.undeclared', () => null);\n}\n");
        const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
        writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...m, digest: packageDigest(from) }));
        const done = install(home, from);
        expect(done.stdout).toContain('Installed acme/broken@1.2.0');
        expect(done.stderr).toMatch(/not loaded: .*ext\.broken\.undeclared/);
        expect(done.status).toBe(1);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('a host its source names is granted only once the OS confirms you for it, naming the host', async () => {
    const dir = join('/tmp', `deep-install-host-${process.pid}`);
    const confirm = join(dir, 'confirm');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'grant'), 'no');
    writeFileSync(confirm, `#!/bin/sh\nprintf '%s\\n' "$1" >> '${dir}/asked'\ncase "$1" in let\\ *) [ "$(cat '${dir}/grant')" = yes ];; *) exit 0;; esac\n`, { mode: 0o755 });
    try {
      await withHub(async (_root, home) => {
        const from = pkg(home, 'acme/feed', { conflicts: [], access: { words: ['hosts'] }, sources: [{ name: 'ext.feed.prices', variant: 'polled' }], requires: { preview: ['deep.registerSource'] } });
        writeFileSync(join(from, 'index.ts'), "export default async function (deep: any): Promise<void> {\n  await deep.registerSource('ext.feed.prices', { variant: 'polled', host: 'api.feed.example', path: '/q', quota: { per_minute: 6, per_day: 1000 }, timeout: 5000, freshFor: 60000, parse: () => ({ value: 1, unit: 'USD' }) });\n}\n");
        const m = JSON.parse(readFileSync(join(from, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
        writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...m, digest: packageDigest(from) }));
        const refused = install(home, from);
        expect(refused.stderr).toMatch(/not loaded: .*api\.feed\.example/);
        expect(refused.status).toBe(1);
        expect(readFileSync(join(dir, 'asked'), 'utf8')).toMatch(/^let acme\/feed@1\.2\.0 reach api\.feed\.example\b/m);
        writeFileSync(join(dir, 'grant'), 'yes');
        const granted = install(home, from);
        expect(granted.status, granted.stderr).toBe(0);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it('shows the source and permissions, and installs nothing until the OS confirms you; then it installs, and a refusal is named', async () => {
    const confirm = join('/tmp', `deep-install-confirm-${process.pid}`);
    writeFileSync(confirm, 'cancelled');
    try {
      await withHub(async (root, home) => {
        const from = pkg(home, 'acme/notes');
        const cancelled = install(home, from);
        expect(cancelled.stdout).toContain(`Source: ${from}`);
        expect(cancelled.stdout).toContain(`acme/notes@1.2.0, digest ${packageDigest(from)}, unsigned`);
        expect(cancelled.stdout).toContain('access: record');
        expect(cancelled.stdout).toContain('conflicts with: acme/rival');
        expect(cancelled.status, cancelled.stderr).toBe(3);
        expect(installed(root)).toEqual([]);

        writeFileSync(confirm, 'confirmed');
        const confirmed = install(home, from);
        expect(confirmed.stdout).toContain(`Source: ${from}`);
        expect(confirmed.stdout).toContain('Installed acme/notes@1.2.0');
        expect(confirmed.status, confirmed.stderr).toBe(0);
        expect(installed(root)).toEqual(['acme/notes']);

        const rival = install(home, pkg(home, 'acme/rival', { conflicts: [] }));
        expect(rival.status, rival.stderr).toBe(1);
        expect(rival.stderr).toMatch(/^REFUSED: acme\/rival conflicts with acme\/notes/);
        expect(installed(root)).toEqual(['acme/notes']);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('the prompt names the access words, what it replaces and the package digest it verified', async () => {
    const confirm = join('/tmp', `deep-install-words-${process.pid}`);
    writeFileSync(confirm, `#!/bin/sh\nprintf '%s' "$1" > "$0.said"\n`, { mode: 0o755 });
    try {
      await withHub(async (root, home) => {
        const from = pkg(home, 'acme/words', { access: { words: ['record', 'programs'] }, conflicts: [], replaces: ['acme/older'] });
        const done = install(home, from);
        const said = readFileSync(`${confirm}.said`, 'utf8');
        expect(said).toContain('record');
        expect(said).toContain('programs');
        expect(said).toContain('replacing acme/older');
        expect(said).toContain(packageDigest(from));
        expect(done.stdout).toContain('Installed acme/words@1.2.0');
        expect(installed(root)).toEqual(['acme/words']);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      for (const f of [confirm, `${confirm}.said`]) rmSync(f, { force: true });
    }
  }, 120_000);

  it('a package folder that changes between the prompt and the copy installs nothing', async () => {
    const confirm = join('/tmp', `deep-install-late-${process.pid}`);
    try {
      await withHub(async (root, home) => {
        const from = pkg(home, 'acme/late', { conflicts: [] });
        const other = pkg(join(home, 'other'), 'acme/late');
        writeFileSync(confirm, `#!/bin/sh\nrm -rf '${from}' && cp -R '${other}' '${from}'\n`, { mode: 0o755 });
        const changed = install(home, from);
        expect(changed.stderr).toMatch(/acme\/late changed since you confirmed it/);
        expect(changed.status).toBe(1);
        expect(installed(root)).toEqual([]);
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('an update that drops what another package uses says once which question it waits for, with the command that answers it', async () => {
    const confirm = join('/tmp', `deep-install-waits-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (root, home) => {
        const quote = { interface: 'ext.prices.quote@1', minor: 0 };
        const digest = d1Digest({ type: 'object' });
        install(home, pkg(home, 'acme/prices', { conflicts: [], provides: [{ ...quote, kind: 'reading', digests: { 0: digest } }] }));
        install(home, pkg(home, 'acme/stocks', { conflicts: [], uses: [{ ...quote, digest }] }));
        expect(installed(root)).toEqual(['acme/prices', 'acme/stocks']);
        const version = () => (JSON.parse(readFileSync(join(root, 'extensions', 'installed.json'), 'utf8')) as Record<string, { version: string }>)['acme/prices']!.version;
        const next = pkg(join(home, 'next'), 'acme/prices', { version: '2.0.0', conflicts: [] });
        const updating = spawn(process.execPath, [CLI, 'install', next], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
        const closed = new Promise((done) => updating.once('close', done));
        let said = '';
        for (const stream of [updating.stdout, updating.stderr]) stream.setEncoding('utf8').on('data', (d: string) => (said += d));
        try {
          const answer = await vi.waitFor(() => {
            const waits = /^Waiting for you: Install acme\/prices 2\.0\.0\? .*acme\/stocks.* Answer with `deep (inbox answer ask:\w+ approve)`\.$/m.exec(said);
            expect(waits, said).not.toBeNull();
            return waits![1]!;
          }, { timeout: 30_000, interval: 100 });
          expect(version(), 'nothing is installed before the answer').toBe('1.2.0');
          const answered = spawnSync(process.execPath, [CLI, ...answer.split(' ')], { env: { ...process.env, HOME: home }, encoding: 'utf8', timeout: 60_000 });
          expect(answered.status, answered.stderr).toBe(0);
          await closed;
          expect(said).toContain('Installed acme/prices@2.0.0');
          expect(version()).toBe('2.0.0');
          expect(said.match(/Waiting for you/g)).toHaveLength(1);
        } finally {
          updating.kill('SIGKILL');
        }
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);

  it('an update signed by another key is refused naming it; --trust-key trusts it once the OS confirms you, and it installs', async () => {
    const confirm = join('/tmp', `deep-install-key-${process.pid}`);
    writeFileSync(confirm, 'confirmed');
    try {
      await withHub(async (root, home) => {
        const first = pkg(home, 'acme/signed', { conflicts: [] });
        signed(first);
        expect(install(home, first).status, 'the first signed install trusts its key').toBe(0);
        const update = join(home, 'update');
        mkdirSync(update);
        writeFileSync(join(update, 'index.ts'), readFileSync(join(first, 'index.ts')));
        writeFileSync(join(update, 'deepbuild.json'), JSON.stringify({ id: 'acme/signed', version: '1.3.0', conflicts: [] }));
        const key = signed(update);
        const refused = install(home, update);
        expect(refused.status, refused.stderr).toBe(1);
        expect(refused.stderr).toContain(key);

        writeFileSync(confirm, 'cancelled');
        expect(install(home, update, '--trust-key').status, 'a cancelled prompt trusts nothing').toBe(3);
        writeFileSync(confirm, 'confirmed');
        expect(install(home, update).status, 'the key is still not trusted').toBe(1);
        const trusted = install(home, update, '--trust-key');
        expect(trusted.stdout).toContain(`signed by ${key}`);
        expect(trusted.status, trusted.stderr).toBe(0);
        expect(JSON.parse(readFileSync(join(root, 'extensions', 'installed.json'), 'utf8'))['acme/signed'].version).toBe('1.3.0');
      }, { DEEP_HUB_TEST_CONFIRM: confirm });
    } finally {
      rmSync(confirm, { force: true });
    }
  }, 120_000);
});
