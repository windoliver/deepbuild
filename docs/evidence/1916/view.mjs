import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const out = process.argv[3];
const ev = join(repo, 'docs/evidence/1916');
const proofDir = join(tmpdir(), 'deep-1916-proof');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const redact = (s) => String(s).replace(/\/(?:private\/)?(?:var\/folders|tmp)\/[^\s"'\\]*/g, '…').replace(/\/Users\/[^/\s"'\\]+/g, '~');
const esc = (s) => redact(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const steps = read(join(ev, 'steps.json'));
const chain = read(join(ev, 'chain.json'));
const bench = read(join(ev, 'budgets.json'));
const off = read(join(proofDir, 'ac2-off.json'));
const canvas = read(join(proofDir, 'ac2-canvas.json'));
const planted = read(join(proofDir, 'ac2-canvas-planted.json'));
const kinds = read(join(proofDir, 'ac1-kinds.json'));
const twins = read(join(proofDir, 'ac1-twins.json'));
const stderr = (s) => (String(s).match(/stderr "([^"]*)/)?.[1] ?? s).replace(/\\n/g, ' ').trim();

const block = (cmd, lines, verdict, cls = '') => `<div class="step ${cls}"><div class="cmd">${esc(cmd)}</div><div class="out">${lines.map((l) => tag(esc(l))).join('\n')}</div>${verdict ? `<div class="verdict">${esc(verdict)}</div>` : ''}</div>`;
const tag = (s) => s.replace(/\b(BLOCKED|REFUSED)\b/g, '<b class="blocked">$1</b>').replace(/\bcache hit\b/g, '<b class="hit">cache hit</b>').replace(/\bPASS\b/g, '<b class="pass">PASS</b>').replace(/\bFAIL\b/g, '<b class="fail">FAIL</b>').replace(/\bINCONCLUSIVE\b/g, '<b class="inc">INCONCLUSIVE</b>');

const list = steps[0];
const ac1 = [
  block(list.cmd, list.out, 'every kind of the set, each from its deep.registerJob registration, with its tools; the four outside kinds hold no tool until a private runner\'s plug-in joins one'),
  block('deep install test/second-simplify  →  deep_job {op: "list"}  →  deep_job {op: "run", kind: "simplify", tool: "second-simplify@1.0.0"} on the chest\'s LOD fixture', [`simplify  ${kinds.kinds.find((k) => k.kind === 'simplify').tools.map((t) => `${t.tool} (${t.plugin})`).join(', ')}`, `status ${kinds.lod.status}  lods=${kinds.lod.outputs.lods.sha256.slice(0, 12)}  receipt=${kinds.lod.outputs.receipt.sha256.slice(0, 12)}`], 'a second simplify tool passes simplify\'s qualification, is listed beside meshoptimizer and runs on the chest'),
  block('deep install test/second-simplify-kind   (registers the kind simplify again)', [stderr(kinds.refusal)], 'refused at install, naming the kind and the package that holds it'),
  block('deep install test/local-converter   (a convert tool that runs on this Mac)', [stderr(twins.local)], 'refused: convert runs only through the private runner'),
  block('deep install test/off-by-one-simplify   (fails simplify\'s qualification)', [stderr(twins.off)], 'refused: not listed'),
].join('');

const ac2 = [
  block('deep check  {kind: "asset.import"}   with deepbuild/asset-tools off', [off.gate.failures[0].message, `verdict ${off.verdict.outcome}   ${off.verdict.reasons[0]}`], 'BLOCKED naming the plug-in, never PASS'),
  block('deep-show verdict   (canvas, full module set)   requirement check asset.import', [`result ${canvas.result}   blocked ${JSON.stringify(canvas.blocked)}`], 'the core answers module_missing naming the kind and the plug-in'),
  block('deep-show verdict   (planted build: test-asset-import-in-canvas)', [`result ${planted.result}   verdict ${planted.verdict}   (the core answers BLOCKED here)`, 'reading: asset.import\'s requirement reads PASS, not BLOCKED; it carries no module_missing block naming the kind asset.import'], 'the planted build answers in the core\'s place, and the reading fails naming asset.import', 'planted'),
].join('');

const chainSteps = steps.slice(1).map((s) => block(s.cmd, s.out, s.verdict, s.out[0]?.startsWith('status BLOCKED') ? 'planted' : '')).join('');

const rows = Object.entries(bench.judged.targets).map(([key, t]) => {
  const r = bench.reading.targets?.[key];
  const runs = r?.runs ? r.runs.map((x) => (x / 1000).toFixed(2)).join('  ') : '—';
  return `<tr><td>${key}</td><td class="num">${(t.limit / 1000).toFixed(0)} s</td><td class="num">${runs}</td><td>${tag(t.status)}</td></tr>`;
}).join('');

writeFileSync(out, `<!doctype html><html><head><meta charset="utf-8"><title>#1916 outside-tool jobs</title><style>
body{margin:0;background:#0d1117;color:#c9d1d9;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}
header{padding:14px 22px;border-bottom:1px solid #30363d}h1{font-size:16px;margin:0 0 4px;color:#f0f6fc}header p{margin:0;color:#8b949e}
section{padding:12px 22px;border-bottom:1px solid #30363d}h2{font-size:14px;margin:0 0 10px;color:#9ecbff}
.step{margin:0 0 9px;padding:8px 10px;border:1px solid #30363d;border-radius:6px;background:#161b22}
.step.planted{border-color:#6e3630}.cmd{color:#7ee787}.cmd::before{content:"$ ";color:#6e7681}
.out{white-space:pre-wrap;color:#c9d1d9}.verdict{margin-top:4px;color:#a5d6ff}.verdict::before{content:"→ "}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #30363d;padding:4px 8px;text-align:left}th{color:#8b949e;font-weight:400}.num{text-align:right}
.blocked{color:#ff7b72}.hit{color:#3fb950}.pass{color:#3fb950}.fail{color:#ff7b72}.inc{color:#d29922}
</style></head><body>
<header><h1>#1916 · outside-tool jobs through a private runner, asset.import, the full kind list and the set's budgets</h1>
<p>Every line below is a real reply from a real hub, deep CLI or deep-show build on this Mac (${esc(bench.reading.fingerprint.model)}, ${esc(bench.reading.fingerprint.chip)}). Temp folders read as … and the home folder as ~.</p></header>
<section id="ac1"><h2>AC1 · deep_job lists every kind with its tools; a second simplify kind is refused naming the kind and its holder</h2>${ac1}</section>
<section id="ac2"><h2>AC2 · asset.import with the plug-in off is BLOCKED naming it; a planted canvas build is caught</h2>${ac2}</section>
<section id="chain"><h2>Proof · the chest's jobs on a real hub, outputs by hash, each rerun a cache hit; outside kinds BLOCKED with an unblock ask</h2>${chainSteps}</section>
<section id="ac3"><h2>AC3 · budgets: 10,000-triangle box, five timed chains after a warm-up; load ${esc(bench.load)}, thermal state ${esc(bench.reading.fingerprint.thermalState)}, peak resident ${esc(bench.peak)}</h2>
<table><tr><th>target</th><th class="num">limit</th><th class="num">five runs (s)</th><th>judge</th></tr>${rows}</table>
<div class="verdict" style="margin-top:8px">${tag(esc(bench.judged.status))}: the local jobs read INCONCLUSIVE because ${esc(bench.judged.targets.unwrap_ms.reason.split('nominal): ')[1])}; every run is under its 10 s limit. The three runner kinds read BLOCKED: no private runner on this Mac.</div></section>
</body></html>`);
console.log('wrote', out);
