import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, mode] = process.argv.slice(2);
const entry = (folder) => import(pathToFileURL(join(checkout, 'packages', folder, 'dist/index.js')).href);
const out = { platform: `${process.platform}-${process.arch}`, pid: process.pid, mode };
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1121f-')));
const opened = [];

try {
  const { openExtensionHost, openTrust, packageDigest } = await entry('extension-host');
  const { openRecord } = await entry('record');
  const { openAsks } = await entry('asks');
  const { openSupervisor } = await entry('supervisor');
  const pkg = (id, file, code, fields) => {
    const folder = realpathSync(mkdtempSync(join(dir, 'pkg-')));
    writeFileSync(join(folder, file), code, { mode: file === 'main' ? 0o755 : 0o644 });
    const manifest = { id, version: '1.0.0', digest: '', ...fields };
    writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
    manifest.digest = packageDigest(folder);
    writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
    return folder;
  };
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  opened.push(record);
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const real = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  opened.push(real);
  const reads = [];
  const start = (options) => {
    reads.push([...(options.grant?.read ?? [])]);
    return real.start(options);
  };
  const supervisor = new Proxy(real, { get: (to, key) => (key === 'start' ? start : typeof to[key] === 'function' ? to[key].bind(to) : to[key]) });
  const home = join(dir, 'host');
  mkdirSync(home);
  const host = await openExtensionHost({ record, supervisor, trust: await openTrust({ record, now: Date.now }), home, now: Date.now, release: [] });
  opened.push(host);
  await host.ready();
  const events = async () => {
    const all = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      all.push(...page);
      if (page.length < 1000) return all;
      after = page.at(-1).log_pos;
    }
  };

  if (mode === 'tracked') {
    const code = `export default function (deep: any): void {
  deep.registerCheck('ext.pid.report', async () => ({ outcome: 'failed', testsRun: 1, evidence: [], read: [], mask: null, failures: [{ test: 'pid', file: 'index.ts', line: 1, stack: null, assertion: false, message: String(process.pid) }] }));
}
`;
    const installed = await host.install({ from: pkg('test/pid', 'index.ts', code, { checks: ['ext.pid.report'] }), builtBy: null });
    const checked = await host.check(installed);
    out.check = { passed: checked.passed, reasons: checked.reasons };
    const load = await host.load(installed);
    out.load = load;
    out.trackedAtLoad = (await events()).filter((e) => e.kind === 'process.tracked' && e.data?.run === load.run).map((e) => e.data.pid);
    if (load.status === 'loaded') {
      const spec = { kind: 'probe', runner: 'report', inputs: [], depth: 'unit', oracle: 'code', contract: null };
      // deadline: a check that never answers ends the probe with a failure instead of a hang
      const result = await host.runCheck('ext.pid.report', spec, { checkout: realpathSync(mkdtempSync(join(dir, 'checkout-'))), deadline: 30_000 });
      out.packagePid = Number(result.failures?.[0]?.message);
    }
  }

  if (mode === 'grants') {
    const was = process.env.PATH;
    const you = realpathSync(mkdtempSync(join(dir, 'you-')));
    process.env.HOME = you;
    const node = (install) => {
      mkdirSync(join(install, 'bin'), { recursive: true });
      copyFileSync(realpathSync(process.execPath), join(install, 'bin', 'node'));
      chmodSync(join(install, 'bin', 'node'), 0o755);
      return join(install, 'bin', 'node');
    };
    const granted = async (id, install) => {
      const program = node(install);
      process.env.PATH = `${join(install, 'bin')}:${was}`;
      reads.length = 0;
      try {
        const installed = await host.install({ from: pkg(id, 'main', `#!${program}\nprocess.exit(0);\n`, { checks: [] }), builtBy: null });
        await host.check(installed);
      } finally {
        process.env.PATH = was;
      }
      return { install, runs: reads.length, read: reads.flat() };
    };
    out.home = you;
    out.hostHome = home;
    out.grants = {
      own: await granted('test/own', join(dir, 'opt', 'node-own')),
      home: await granted('test/yours', you),
      package: await granted('test/beside', home),
    };
  }
} catch (error) {
  out.error = String(error?.stack ?? error);
} finally {
  for (const one of opened.reverse()) await one.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
}
console.log(JSON.stringify(out));
process.exit(0);
