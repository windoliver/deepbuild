import { pathToFileURL } from 'node:url';

const message = (e) => (e instanceof Error ? e.message : String(e));
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const { plugin, pixel, calls } = JSON.parse(Buffer.concat(chunks).toString('utf8'));

const checks = {};
const jobs = {};
const inert = new Proxy(function inert() {}, { get: (_t, n) => (n === 'then' ? undefined : inert), apply: () => Promise.resolve(undefined) });
const deep = new Proxy({}, {
  get: (_t, n) => {
    if (n === 'then') return undefined;
    if (n === 'registerCheck') return async (k, f) => { if (typeof f === 'function') checks[String(k)] = f; };
    if (n === 'registerJob') return async (k, d) => { jobs[String(k)] = JSON.parse(JSON.stringify(d ?? {})); };
    return inert;
  },
});

let broke = null;
try {
  await (await import(pathToFileURL(plugin).href)).default(deep);
} catch (e) {
  broke = `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${message(e)}`;
}
let pixels = {};
try {
  pixels = await import(pathToFileURL(pixel).href);
} catch (e) {
  pixels = {};
  broke ??= `packages/jobs/asset-tools/check/pixel.mjs can't be loaded: ${message(e)}`;
}

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
const texts = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : String(x?.message ?? JSON.stringify(x)))) : []);

async function one(call) {
  if (broke) return { error: broke };
  if (call.op === 'kinds') return { checks: Object.keys(checks), jobs };
  if (call.op === 'check') {
    const f = checks[call.name];
    if (!f) return { error: `the asset-tools plug-in registers no check ${call.name}; it registers ${Object.keys(checks).join(', ')}` };
    return { verdict: plain(await f(call.spec)) };
  }
  if (call.op === 'outputs') {
    const names = Array.isArray(jobs[call.kind]?.output_checks) ? jobs[call.kind].output_checks.map(String) : [];
    const verdicts = {};
    for (const name of names) {
      const f = checks[name];
      verdicts[name] = f ? plain(await f({ ...call.spec, kind: name })) : { outcome: 'missing', failures: [{ message: `no check ${name} is registered` }] };
    }
    return { names, verdicts };
  }
  if (call.op === 'hold') {
    if (typeof pixels.seamsHold !== 'function') return { error: `packages/jobs/asset-tools/check/pixel.mjs exports no function seamsHold; it exports ${Object.keys(pixels).join(', ')}` };
    const tiles = Object.fromEntries(Object.entries(call.tiles).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
    const r = await pixels.seamsHold(tiles, call.options);
    const evidence = r?.evidence && typeof r.evidence === 'object' ? r.evidence : {};
    return {
      hold: {
        failures: texts(r?.failures),
        notices: texts(r?.notices),
        readings: plain(r?.readings ?? {}),
        evidence: Object.fromEntries(Object.entries(evidence).map(([h, b]) => [h, Buffer.from(b).toString('base64')])),
      },
    };
  }
  return { error: `no op ${call.op}` };
}

const out = [];
for (const call of calls) {
  try {
    out.push(await one(call));
  } catch (e) {
    out.push({ error: `${call.op} ${call.name ?? ''} threw: ${message(e)}` });
  }
}
process.stdout.write(JSON.stringify(out));
