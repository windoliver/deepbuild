import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [dir, png] = process.argv.slice(2);
const checks = JSON.parse(readFileSync(join(dir, 'checks.json'), 'utf8'));
const reading = existsSync(join(dir, 'reading.json')) ? JSON.parse(readFileSync(join(dir, 'reading.json'), 'utf8')) : null;
const frames = readdirSync(join(dir, 'flock-frames')).filter((f) => f.endsWith('.png')).sort();
const cell = (k) => `<figure><img src="file://${join(dir, 'flock-frames', frames[Math.min(k, frames.length - 1)])}" width="410"><figcaption>frame ${k}, t = ${(k / 60).toFixed(2)} s</figcaption></figure>`;
const whole = (n) => Number(n).toLocaleString('en-US');
const row = (what, value) => `<tr><td>${what}</td><td>${value}</td></tr>`;
const f = checks.film ?? {};
const forms = checks.forms ?? { runs: [] };
const before = checks.before ?? {};
const ran = (r) => `${r.verdict}, ${r.threads} ${r.threads === 1 ? 'thread' : 'threads'}, blocks ${typeof r.block_order === 'object' ? 'shuffled' : r.block_order ?? 'ascending'}: ${r.ok && r.traps === 0 && r.same_bits ? 'same bits' : 'DIFFERS'}`;
const page = `<!doctype html><meta charset="utf-8"><style>body{font:13px system-ui;margin:16px;background:#fff;width:1290px}
figure{display:inline-block;margin:4px;vertical-align:top}figcaption{font-weight:600}td,th{padding:3px 10px;text-align:left;vertical-align:top}table{border-collapse:collapse;margin-bottom:10px}tr:nth-child(odd){background:#f3f3f3}</style>
<h2>#212 on film: the product's own export (H.264, 1280 × 720, 60 fps), shown at a third of its size</h2>
<h3>After: one logic item, 8,000 agents. Each step, <code>step</code> finds the crowd's centre, 8 blocks each move their own 1,000 agents (one colour a block) reading the others as the step left them, and <code>join</code> measures the spread</h3>
${[0, 44, 89, 134, 179].map(cell).join('')}
<table><tr><th>Before, on main: the same document</th><th>Reading</th></tr>
${row('deep_show', `${before.outcome ?? 'not run'}${(before.issues ?? []).map((i) => `<br><code>${i.code}</code> at <code>${i.path}</code>: ${i.what}`).join('')}`)}</table>
<table><tr><th>Check, from the same run's logic call</th><th>Reading</th></tr>
${row('Presented, exported, frames', `${f.presented}, ${f.export}, ${f.frames}`)}
${row('Steps run, traps', `${f.steps}, ${JSON.stringify(f.traps ?? [])}`)}
${row('Every position the film drew, against the program run block by block in Node\'s own engine', `${whole(f.elements_compared)} numbers compared, ${whole(f.elements_differing)} differ`)}
${row('The spread <code>join</code> wrote after the merge, against the same model', `${f.steps} compared, ${f.spreads_differing} differ; ${Number(f.spread_first).toFixed(3)} m at step 0, ${Number(f.spread_last).toFixed(3)} m at the last`)}</table>
<table><tr><th>The same item baked by deep-logic, ${forms.step_hashes_each} step hashes and ${forms.deep_hashes_each} full-state hashes a run, against one instance on 1 thread</th><th>Reading</th></tr>
${forms.runs.map((r) => row(ran(r), `${r.traps} traps`)).join('')}
${row('Fuel: the busiest step, its busiest block, and its critical path on 4 logic threads', `${whole(forms.fuel_a_step_most)}, ${whole(forms.block_fuel_most)}, ${whole(forms.critical_path_4_threads_most)}`)}</table>
${reading ? `<table><tr><th>Criterion 9, one reading under load (${reading.host?.model ?? 'this Mac'}, 1-minute load ${reading.load_1m.start.toFixed(1)} to ${reading.load_1m.end.toFixed(1)}): a reading, not a budget result</th><th>Reading</th><th>Limit</th></tr>
<tr><td>Merging 1 MB of slices, one instance and copy-on-write (p50)</td><td>${reading.merge_1mb.one_instance.merge_ms_p50.toFixed(4)} ms and ${reading.merge_1mb.copy_on_write.merge_ms_p50.toFixed(4)} ms</td><td>under ${reading.merge_1mb.limit_ms} ms</td></tr>
<tr><td>The 8,000-agent fixture's step: copy-on-write on 4 threads over one instance (p50 wall time)</td><td>${reading.copy_on_write_step.step_times_one_instance.toFixed(2)} × (${reading.copy_on_write_step.copy_on_write_wall_ms_p50.toFixed(3)} ms over ${reading.copy_on_write_step.one_instance_wall_ms_p50.toFixed(3)} ms)</td><td>at most 0.5 ×</td></tr>
<tr><td>Its mapping and page faults, summed over the 8 blocks (p50)</td><td>${reading.copy_on_write_step.mapping_and_faults_ms_p50.toFixed(3)} ms</td><td>under 0.3 ms</td></tr></table>` : ''}`;
writeFileSync(join(dir, 'sheet.html'), page);
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shot = spawnSync(chrome, ['--headless=new', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'sheet-'))}`, '--hide-scrollbars', '--allow-file-access-from-files', '--window-size=1320,1180', `--screenshot=${png}`, `file://${join(dir, 'sheet.html')}`], { encoding: 'utf8' });
console.log(shot.status === 0 ? `wrote ${png}` : (shot.stderr ?? '').slice(-400));
