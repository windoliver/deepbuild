import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { availableParallelism, loadavg } from 'node:os';
import { after, before, test } from 'node:test';
import { copyHome, perSecond, READ_MS, readerOrBlocked, removeHome, seedThirtyDayHome, SETTLE_MS, startHub, twin, unbuiltReason } from './idle-hub.mjs';

const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const ALL_PERCENT = 0.1;
const OWN_PERCENT = 0.5;
let seed;
let reader;
let blocked = unbuiltReason();

function notAReferenceReading() {
  const model = process.platform === 'darwin' ? execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim() : process.platform;
  if (!REFERENCE_MACS.includes(model)) return `INCONCLUSIVE: ${model} is not a reference Mac (${REFERENCE_MACS.join(', ')})`;
  const load = loadavg()[0];
  if (load > availableParallelism() / 2) return `INCONCLUSIVE: load ${load.toFixed(0)} on ${availableParallelism()} cores`;
  return undefined;
}

before(async () => {
  blocked ??= notAReferenceReading();
  if (blocked) return;
  const read = await readerOrBlocked();
  blocked = read.blocked;
  reader = read.reader;
  if (!blocked) seed = await seedThirtyDayHome();
});
after(() => { if (seed) removeHome(seed); });

async function shareFailures(imports) {
  const home = copyHome(seed);
  const running = await startHub(home, imports);
  try {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS)); // deadline: the issue's 15 s for the hub to settle, a span no event announces
    const reading = reader.startReading(running.hub.pid);
    await new Promise((resolve) => setTimeout(resolve, READ_MS)); // deadline: the issue's 60 s reading span, which no event announces
    const rates = perSecond(reading.stop());
    const own = rates.processes.find((p) => p.pid === running.hub.pid);
    const failures = [];
    const percent = (cpuMsPerSecond) => cpuMsPerSecond / 10;
    if (!(percent(rates.total.cpuMs) < ALL_PERCENT)) failures.push(`share of a core: the hub and every process it keeps use ${percent(rates.total.cpuMs).toFixed(3)}%, not under ${ALL_PERCENT}%`);
    if (!(percent(own.cpuMs) < OWN_PERCENT)) failures.push(`share of a core: the hub's own process uses ${percent(own.cpuMs).toFixed(3)}%, not under ${OWN_PERCENT}%`);
    return failures;
  } finally {
    await running.stop();
    removeHome(home);
  }
}

test("on a reference Mac the idle hub and every process it keeps use under 0.1% of a core and the hub's own process under 0.5%", { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.deepEqual(await shareFailures([]), []);
});

test('a planted hub that spins 2 ms every 100 ms fails naming its share of a core', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.match((await shareFailures([twin('spins-2ms-every-100ms')])).join('\n'), /^share of a core: the hub's own process uses/m);
});
