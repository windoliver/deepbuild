import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const corpus = 'packages/conformance/fixtures/gate';
const cases = process.argv.slice(2).flatMap((id) => ['--case', id]);
const kit = spawn(process.execPath, [join(repo, 'packages/conformance/dist/bin.js'), 'gate', 'run', ...cases], { cwd: repo, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
let printed = '';
kit.stdout.setEncoding('utf8').on('data', (text) => { printed += text; });
kit.on('close', () => {
  const verdicts = {};
  const unplayed = {};
  for (const [line, , id, which, verdict] of printed.matchAll(/^(PASS|FAIL|BLOCKED|INCONCLUSIVE) (\S+) (claim|twin): (\S+).*$/gm)) {
    if (verdict === 'none') unplayed[`${id} ${which}`] = line.slice(0, 300);
    else verdicts[`${id} ${which}`] = verdict;
  }
  let fixture = '';
  try { fixture = execFileSync('git', ['rev-parse', `HEAD:${corpus}`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { fixture = ''; }
  process.stdout.write(`${JSON.stringify({ platform: `${process.platform}-${process.arch}`, fixture, verdicts, unplayed })}\n`);
});
