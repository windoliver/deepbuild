import { atlasJob, runTool, sha256, spritePng, tileNames, toolFor } from '../195/jobs/fixtures.ts';

const fail = (why) => { console.error(why); process.exit(1); };
const mode = process.argv[2];
if (mode !== 'pack') fail('budget-run.mjs pack');
const t = await toolFor('atlas.pack');
if (typeof t === 'string') fail(t);
const names = tileNames(200);
const pngs = names.map((_, k) => spritePng(k));
const before = atlasJob(names.slice(0, 199), pngs.slice(0, 199), [16, 16], 512);
const first = runTool(t, before.params, before.inputs);
if (first.status !== 0 || first.refused !== null || !first.outputs.index) fail(`the keep index wasn't packed: exit ${first.status}, ${first.refused ?? first.stderr}`);
const job = atlasJob(names, pngs, [16, 16], 512);
const keep = first.outputs.index;
const r = runTool(t, { ...job.params, keep: sha256(keep) }, { ...job.inputs, keep });
if (r.status !== 0 || r.refused !== null || !r.outputs.atlas || !r.outputs.index) fail(`atlas.pack with keep didn't do the work: exit ${r.status}, ${r.refused ?? r.stderr}`);
console.log(JSON.stringify({ ms: Math.round(r.ms * 1000) / 1000 }));
