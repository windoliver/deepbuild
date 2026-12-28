import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Engine = typeof import('../../../packages/verdicts/src/index.ts');

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CURRENT_ENTRY = join(REPO, 'packages', 'verdicts', 'src', 'index.ts');

export interface BaseTree { sha: string; root: string; entry: string; packages: string[] }

const git = (args: string[], input?: Buffer) => spawnSync('git', args, { cwd: REPO, maxBuffer: 1 << 30, ...(input ? { input } : {}) });

export function mergeBaseSha(): string {
  const run = git(['merge-base', 'HEAD', 'origin/main']);
  const sha = (run.stdout?.toString() ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw new Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${(run.stderr?.toString() ?? '').trim()}`);
  return sha;
}

function closure(sha: string): string[] {
  const seen = new Set<string>();
  const todo = ['verdicts'];
  while (todo.length) {
    const dir = todo.pop()!;
    if (seen.has(dir)) continue;
    const shown = git(['show', `${sha}:packages/${dir}/package.json`]);
    if (shown.status !== 0) throw new Error(`BLOCKED: the merge base ${sha} has no packages/${dir}/package.json: ${shown.stderr.toString().trim()}`);
    const manifest = JSON.parse(shown.stdout.toString()) as { name?: string; dependencies?: Record<string, string> };
    if (manifest.name !== `@deepbuild/${dir}`) throw new Error(`BLOCKED: packages/${dir} at the merge base ${sha} is ${String(manifest.name)}, not @deepbuild/${dir}`);
    seen.add(dir);
    todo.push(...Object.keys(manifest.dependencies ?? {}).filter((name) => name.startsWith('@deepbuild/')).map((name) => name.slice('@deepbuild/'.length)));
  }
  return [...seen].sort();
}

export function extractBase(sha: string = mergeBaseSha()): BaseTree {
  const packages = closure(sha);
  const root = mkdtempSync(join(tmpdir(), 'deep-5441-base-'));
  try {
    const archive = git(['archive', '--format=tar', sha, 'tsconfig.json', ...packages.map((dir) => `packages/${dir}`)]);
    if (archive.status !== 0) throw new Error(`BLOCKED: git archive of the merge base ${sha} failed: ${archive.stderr.toString().trim()}`);
    const untar = spawnSync('tar', ['-x', '-C', root], { input: archive.stdout, maxBuffer: 1 << 30 });
    if (untar.status !== 0) throw new Error(`BLOCKED: unpacking the merge base ${sha} failed: ${untar.stderr.toString().trim()}`);
    const modules = realpathSync(join(REPO, 'node_modules'));
    const own = join(root, 'node_modules');
    mkdirSync(join(own, '@deepbuild'), { recursive: true });
    for (const name of readdirSync(modules)) if (name !== '@deepbuild') symlinkSync(join(modules, name), join(own, name));
    const scoped = existsSync(join(modules, '@deepbuild')) ? readdirSync(join(modules, '@deepbuild')) : [];
    for (const name of new Set([...scoped, ...packages])) {
      symlinkSync(packages.includes(name) ? join(root, 'packages', name) : realpathSync(join(modules, '@deepbuild', name)), join(own, '@deepbuild', name));
    }
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
  return { sha, root, entry: join(root, 'packages', 'verdicts', 'src', 'index.ts'), packages };
}

export async function loadBase(tree: BaseTree): Promise<Engine> {
  return (await import(tree.entry)) as Engine;
}
