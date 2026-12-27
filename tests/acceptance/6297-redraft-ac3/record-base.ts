import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { MACHINE, RECORD, REPO, drawKit, type BaseDocument } from './kit.ts';

const program = process.argv[2];
if (!program) throw Error('usage: node record-base.ts <a deep-show built from the commit to record>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
const shown = drawKit([program], () => 'session');
const stored = drawKit([program], (name) => (shown.get(name)?.refused.length ? 'hub' : undefined));
const lines = [...shown].map(([name, { pictures, refused }]) => {
  const drawn = stored.get(name)?.pictures ?? pictures;
  const draws = new Set(drawn).size === 1 ? drawn.slice(0, 1) : drawn;
  const document: BaseDocument = refused.length ? { by: 'hub', refused, draws } : { by: 'session', draws };
  return `${JSON.stringify(name)}: ${JSON.stringify(document)}`;
});
writeFileSync(RECORD, `{\n"commit": ${JSON.stringify(commit)},\n"machine": ${JSON.stringify(MACHINE)},\n"documents": {\n${lines.join(',\n')}\n}\n}\n`);
console.log(`recorded ${lines.length} documents at ${commit}`);
