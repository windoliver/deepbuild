import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const LOCAL = mkdtempSync('/tmp/dh5772-repo-');
const READ_BY_THE_RUN = ['checks-command', 'conformance'];
for (const name of READ_BY_THE_RUN) {
  mkdirSync(join(LOCAL, 'packages', name), { recursive: true });
  execFileSync('cp', ['-R', ...['package.json', 'dist', 'runtime'].map((part) => join(REPO, 'packages', name, part)), join(LOCAL, 'packages', name)]);
}
mkdirSync(join(LOCAL, 'node_modules', '@deepbuild'), { recursive: true });
for (const entry of readdirSync(join(REPO, 'node_modules'))) if (entry !== '@deepbuild') symlinkSync(join(REPO, 'node_modules', entry), join(LOCAL, 'node_modules', entry));
for (const entry of readdirSync(join(REPO, 'node_modules', '@deepbuild'))) symlinkSync(join(READ_BY_THE_RUN.includes(entry) ? LOCAL : REPO, 'packages', entry), join(LOCAL, 'node_modules', '@deepbuild', entry));

const { openRecord } = await import(join(REPO, 'packages/record/dist/index.js'));
const { openAsks } = await import(join(REPO, 'packages/asks/dist/index.js'));
const { openSupervisor } = await import(join(REPO, 'packages/supervisor/dist/index.js'));
const { runCommandCheck } = await import(join(LOCAL, 'packages/checks-command/dist/index.js'));

const scenario = JSON.parse(process.argv[2]);
const GROUP = '/sys/fs/cgroup';
const MIB = 1024 * 1024;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const base32 = (value, length) => Array.from({ length }, (_, i) => CROCKFORD[Number((value >> BigInt(5 * (length - 1 - i))) & 31n)]).join('');
const runHandle = () => `run:${base32(BigInt(Date.now()), 10)}${base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16)}`;
const eventsOfGroup = () => Object.fromEntries(readFileSync(join(GROUP, 'memory.events'), 'utf8').trim().split('\n').map((line) => line.split(' ')).map(([k, v]) => [k, Number(v)]));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const root = mkdtempSync('/tmp/dh5772-');
process.env.HOME = join(root, 'home');
mkdirSync(process.env.HOME);
const checkout = join(root, 'checkout');
mkdirSync(checkout);
copyFileSync(fileURLToPath(new URL('./alloc.mjs', import.meta.url)), join(checkout, 'alloc.mjs'));

const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
const run = runHandle();
const before = eventsOfGroup();
let killed = null;
const killAtHold = async () => {
  const marker = join(checkout, 'held.json');
  const until = Date.now() + 240_000;
  while (!existsSync(marker) && Date.now() < until) await sleep(50);
  if (!existsSync(marker)) return;
  await sleep(200);
  killed = JSON.parse(readFileSync(marker, 'utf8'));
  process.kill(killed.pid, 'SIGKILL');
};
const killing = scenario.hold_mb === undefined ? Promise.resolve() : killAtHold();
const result = await runCommandCheck({
  host: sup, run, checkout, deadline: 300_000,
  spec: { kind: 'command', runner: scenario.hold_mb === undefined ? 'node alloc.mjs' : `node alloc.mjs ${scenario.hold_mb}`, inputs: ['alloc.mjs'], depth: 'unit', oracle: 'code', contract: null },
  memory_mb: scenario.memory_mb,
  ...(scenario.plant === undefined ? {} : { plant: scenario.plant }),
});
await killing;
const after = eventsOfGroup();
const used = sup.used(run) ?? null;
const group = { max: readFileSync(join(GROUP, 'memory.max'), 'utf8').trim(), peak_mb: Number(readFileSync(join(GROUP, 'memory.peak'), 'utf8').trim()) / MIB };
await sup.cleanup(run).catch(() => undefined);
await sup.close();
await record.close();
process.stdout.write(`\n${JSON.stringify({ run: result, used, events: { before, after }, group, killed })}\n`);
process.exit(0);
