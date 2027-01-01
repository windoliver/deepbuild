import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const [bin, label] = process.argv.slice(2);
const DOC = '01JB6519R0VER0000000000001';
const doc = JSON.parse(execFileSync('git', ['show', 'HEAD:crates/deep-show/gallery/input_03_rover.json'], { encoding: 'utf8' }));
const program = execFileSync('git', ['cat-file', 'blob', 'HEAD:crates/deep-show/gallery/input_03_rover.wasm'], { maxBuffer: 1 << 26 });
const evidence = mkdtempSync(join(tmpdir(), 'rover-'));
const sha = createHash('sha256').update(program).digest('hex');
mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), program);
const session = { thread: 't', name: 'A', process: { pid: 0, start: 0 } };
const key = (phase) => ({ call: { call: 'input', panel: 'main', event: { type: 'key', key: ' ', code: 'Space', phase }, hid: true } });
const lines = [
  { world: { evidence, record: {}, sessions: { s: session }, panels: { main: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'main' } } } },
  { call: { call: 'deep_show', session: 's', doc: DOC, document: doc } },
  key('down'),
  key('up'),
];
const r = spawnSync(bin, ['canvas'], { input: lines.map((l) => JSON.stringify(l)).join('\n') + '\n', encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000 });
const answers = r.stdout.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
const layer = (p) => (p?.layers ?? []).find((l) => String(l.doc).toLowerCase() === DOC.toLowerCase()) ?? null;
const shown = answers[1]?.reply ?? {};
const before = layer(answers[1]?.presented ?? shown.presented);
const afterKey = [answers[2]?.reply, answers[3]?.reply];
const keyed = [answers[2], answers[3]].map((a) => layer(a?.reply?.presented ?? a?.presented));
const picture = (l) => l?.picture ?? null;
const last = [before, ...keyed].filter((l) => l && l.picture).at(-1);
const out = {
  label, exit: r.status, sha_matches: sha === doc.items.game.params.program,
  shown: shown.outcome, before: before && { fields: Object.keys(before).sort(), keys: before.keys ?? null, from: before.from ?? null, page: before.page ?? null, scene: before.scene ?? null, picture: picture(before) }, plays_before_key: Boolean(before && (before.page || before.scene)),
  key_appended: afterKey.map((rep) => (rep?.appended ?? []).map((e) => ({ control: e.control, value: e.value }))),
  key_presented: keyed.map((l) => l && { keys: l.keys ?? null, page: l.page ?? null, picture: picture(l) }),
  picture_changed: Boolean(before && last && picture(last) !== picture(before)),
  stderr: (r.stderr ?? '').slice(-600),
};
console.log(JSON.stringify(out));
