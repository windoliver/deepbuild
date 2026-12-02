import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { writeReport, type ReportChange } from '@deepbuild/github';

const USAGE = 'Usage: deep report --change <change file> [--highlight]   one self-contained HTML file for a change';

export async function reportCommand(args: readonly string[]): Promise<number> {
  const at = args.indexOf('--change');
  const file = at >= 0 ? args[at + 1] : undefined;
  if (!file || args.some((a, i) => i !== at && i !== at + 1 && a !== '--highlight')) { process.stderr.write(`${USAGE}\n`); return 2; }
  const home = homedir();
  const tilde = (text: string): string => text.replaceAll(home, '~');
  let change: ReportChange;
  try { change = JSON.parse(readFileSync(file, 'utf8')) as ReportChange; } catch (error) {
    process.stderr.write(`deep report: ${tilde(file)} holds no change: ${tilde((error as Error).message)}\n`);
    return 1;
  }
  let out: string;
  try { out = await writeReport(change, { highlight: args.includes('--highlight') }); } catch (error) {
    process.stderr.write(`deep report: ${tilde((error as Error).message)}\n`);
    return 1;
  }
  process.stdout.write(`${tilde(out)}\n`);
  return 0;
}
