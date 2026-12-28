import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import * as h from '../../../tests/acceptance/1910/helpers.ts';

type Step = { hub: string; cmd: string; out: string[]; verdict: string };
const steps: Step[] = [];
const short = (k: unknown) => String(k).slice(0, 12);
const outs = (r: h.Run) => Object.entries(h.outputsOf(r)).map(([n, s]) => `${n}=${s.slice(0, 12)}`).join(' ');
function ran(hub: string, r: h.Run, verdict: string) {
  const rc = h.receiptOf(r);
  const notices = h.noticesOf(r.outcome.value);
  steps.push({
    hub, verdict,
    cmd: `deep_job {op: "run", tool: "${r.tool}", input: "${r.text}"}`,
    out: [
      `status ${r.outcome.value.status}   cache ${rc.cache}   processes started ${r.started}`,
      `key ${short(rc.key)}…   triple ${rc.triple}   same_bytes ${rc.same_bytes}`,
      `outputs ${outs(r)}`,
      ...notices.map((n) => `NOTICE ${n.code}: held ${n.held.triple} note=${String(n.held.outputs.note).slice(0, 12)}, rerun ${n.rerun.triple} note=${String(n.rerun.outputs.note).slice(0, 12)}`),
    ],
  });
}

it('demo', async () => {
  await h.withPair(undefined, async (p) => {
    for (const w of [p.mac, p.linux]) { await h.installKind(w); for (const s of [h.SAME, h.DIFFER, h.DRIFT]) await h.installStub(w, s); }
    await h.installStub(p.linux, h.ONE);
    steps.push({ hub: 'both', cmd: 'deep install test/twin-kind, twin-same, twin-differ, twin-drift  (+ twin-one on x64-linux only)', out: ['each stub claims same_bytes on arm64-darwin and x64-linux; each hub runs the kind\'s fixtures on its own triple'], verdict: '' });
    const a = await h.exportJobs(p.mac); const b = await h.exportJobs(p.linux);
    await h.importJobs(p.linux, a.folder);
    const t = await h.importJobs(p.mac, b.folder);
    steps.push({ hub: 'both', cmd: 'deep job export <folder>  →  deep job import <folder>   (qualification records only)', out: [t.stdout.trim()], verdict: '' });
    const list = await h.toolsOf(p.linux);
    steps.push({ hub: 'x64-linux', cmd: 'deep_job {op: "list"}', out: list.map((x) => `${x.tool.padEnd(18)} same_bytes ${String(x.same_bytes).padEnd(5)} triples ${JSON.stringify(x.triples)}`), verdict: 'twin-same and twin-drift qualify: equal fixture bytes on both triples. twin-differ does not: its records differ by one byte. twin-one does not: one triple ran.' });

    const m1 = await h.runJob(p.mac, h.SAME, 'abc'); ran('arm64-darwin', m1, 'first run: a miss, one tool process');
    const m2 = await h.runJob(p.mac, h.DIFFER, 'abc'); ran('arm64-darwin', m2, 'unqualified: key carries the triple and build');
    const m3 = await h.runJob(p.mac, h.DRIFT, 'drift'); ran('arm64-darwin', m3, 'qualified on its fixtures, but on the input "drift" it writes a note that differs by triple');
    const l0 = await h.runJob(p.linux, h.DRIFT, 'drift'); ran('x64-linux', l0, 'same key as mac, one byte different (note)');
    const e = await h.exportJobs(p.mac);
    steps.push({ hub: 'arm64-darwin', cmd: 'deep job export <folder>', out: [e.ran.stdout.trim()], verdict: '' });
    const im = await h.importByRpc(p.linux, e.folder);
    steps.push({ hub: 'x64-linux', cmd: 'deep job import <folder>', out: [`taken ${im.taken}   differed ${im.differed}   refused ${JSON.stringify(im.refused)}`, ...h.noticesOf(im).map((n) => `NOTICE ${n.code} ${n.tool}: held ${n.held.triple} note=${String(n.held.outputs.note).slice(0, 12)}, mac's note=${String(n.rerun.outputs.note).slice(0, 12)} — not swapped in`)], verdict: 'the import that differs raises a notice; linux keeps its own bytes' });
    const l1 = await h.runJob(p.linux, h.SAME, 'abc'); ran('x64-linux', l1, 'HIT: mac\'s bytes by hash, no process started, same key');
    const l4 = await h.runJob(p.linux, h.ONE, 'abc'); ran('x64-linux', l4, 'MISS: covered by one triple\'s run alone, so unqualified and its key keeps the triple and build');
    const l2 = await h.runJob(p.linux, h.DIFFER, 'abc'); ran('x64-linux', l2, 'MISS: unqualified, own key, ran here; notice names the differing bytes');
    const l3 = await h.runJob(p.linux, h.DRIFT, 'drift'); ran('x64-linux', l3, 'hit on linux\'s own held bytes: mac\'s were never swapped in');
  });
  writeFileSync(new URL('./steps.json', import.meta.url), JSON.stringify(steps, null, 1).replace(/\/private\/tmp\/dh1910-[A-Za-z0-9]+/g, '/tmp/dh1910-…'));
}, 1_800_000);
