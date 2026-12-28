import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = fileURLToPath(new URL('../../../packages/hub/src/', import.meta.url));

export interface HostScripts { start(cmd: string, end: string): string; READ_BACK: string; FOLLOW: string; ROOT_RUN: string }

export async function hostScripts(): Promise<HostScripts> {
  const text = readFileSync(join(SRC, 'hosts.ts'), 'utf8')
    .replace(/from '\.\/([\w-]+)\.js'/g, (_, name: string) => `from '${pathToFileURL(join(SRC, `${name}.ts`)).href}'`);
  const folder = mkdtempSync(join(tmpdir(), 'ac4468-hosts-'));
  const file = join(folder, 'hosts-scripts.ts');
  writeFileSync(file, `${text}\nexport { start as acStart, READ_BACK as acReadBack, FOLLOW as acFollow, ROOT_RUN as acRootRun };\n`);
  try {
    const m = await import(pathToFileURL(file).href) as { acStart: HostScripts['start']; acReadBack: string; acFollow: string; acRootRun: string };
    return { start: m.acStart, READ_BACK: m.acReadBack, FOLLOW: m.acFollow, ROOT_RUN: m.acRootRun };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
