import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { changeOf, heldIn, writeReport, type ReportChange } from '@deepbuild/github';
import { installedRoot, rootOf } from './paths.js';

const USAGE = 'Usage: deep report <claim:id> | --change <change file> [--highlight]   one self-contained HTML file for a change';

async function recorded(claim: string): Promise<ReportChange | undefined> {
  const root = rootOf(installedRoot());
  if (!existsSync(root.ledger)) return undefined;
  const [{ openRecordReader }, { openEvidenceStore }] = await Promise.all([import('@deepbuild/record'), import('@deepbuild/evidence')]);
  const store = await openEvidenceStore({ root: root.evidence, readOnly: true });
  const record = openRecordReader({ path: root.ledger, evidence: store });
  try {
    return await changeOf((sql, params) => record.raw(sql, params), claim, heldIn(store, root.evidence));
  } finally { record.close(); }
}

export async function reportCommand(args: readonly string[]): Promise<number> {
  const at = args.indexOf('--change');
  const file = at >= 0 ? args[at + 1] : undefined;
  const rest = args.filter((a, i) => (at < 0 || (i !== at && i !== at + 1)) && a !== '--highlight');
  const claim = !file && rest.length === 1 && /^claim:[0-9A-Za-z]+$/.test(rest[0]!) ? rest[0] : undefined;
  if ((!file && !claim) || (file && rest.length)) { process.stderr.write(`${USAGE}\n`); return 2; }
  const home = homedir();
  const tilde = (text: string): string => text.replaceAll(home, '~');
  let change: ReportChange | undefined;
  try { change = file ? JSON.parse(readFileSync(file, 'utf8')) as ReportChange : await recorded(claim!); } catch (error) {
    process.stderr.write(`deep report: ${tilde(file ?? claim!)} holds no change: ${tilde((error as Error).message)}\n`);
    return 1;
  }
  if (!change) { process.stderr.write(`deep report: the record holds no change ${claim}\n`); return 1; }
  let out: string;
  try { out = await writeReport(change, { highlight: args.includes('--highlight') }); } catch (error) {
    process.stderr.write(`deep report: ${tilde((error as Error).message)}\n`);
    return 1;
  }
  process.stdout.write(`${tilde(out)}\n`);
  return 0;
}
