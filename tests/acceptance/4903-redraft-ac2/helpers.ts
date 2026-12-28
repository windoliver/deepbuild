import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = 'AC2 #4903';
export const PLAY_MS = 900_000;
export const BUILT = ['deep-hook', 'deep-evidence', 'deep-js-list'];

export interface Play { line: string; judgement: string; outcome: string }

export function redacted(text: string): string {
  return text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
}

export function builtOrBlocked(root: string, program: string): string {
  const path = join(root, 'target', 'debug', program);
  if (!existsSync(path)) throw Error(`BLOCKED: ${redacted(path)} is not built; run cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list first`);
  return path;
}

export function playSeededBug(root: string): Promise<{ claim: Play; twin: Play; output: string }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [join(root, 'packages/conformance/dist/bin.js'), 'gate', 'run', '--case', 'seeded-bug'], { cwd: root, encoding: 'utf8', timeout: PLAY_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const output = redacted(`${stdout}\n${stderr}`);
      const played = (which: string): Play | undefined => {
        const line = stdout.split('\n').find((l) => l.includes(` seeded-bug ${which}: `));
        const read = line ? /^(\S+) seeded-bug \S+: (\S+)/.exec(line) : null;
        return line && read ? { line: redacted(line), judgement: read[1]!, outcome: read[2]! } : undefined;
      };
      const claim = played('claim');
      const twin = played('twin');
      if (claim && twin) resolve({ claim, twin, output });
      else reject(Error(`the kit printed no claim and twin line for seeded-bug${error ? ` (${error.message})` : ''}:\n${output.slice(-3000)}`));
    });
  });
}
