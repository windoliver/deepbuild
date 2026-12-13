import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { IMPORT_PACKAGE, KIND, REPO, isObj, parse, show, type Line, type World } from '../516/helpers.ts';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const MIDI_TOOL = /^midi[a-z0-9_-]*@\d+\.\d+\.\d+$/;

export const PLANT = 'moves_change_to_bar_line';
export const PLANT_TOOL = 'moves-change-to-bar-line@1.0.0';
export const CONTROL_TOOL = 'midi-as-is@1.0.0';

export interface Installed { code: number | null; said: string }
function install(w: World, dir: string): Installed {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  const r = spawnSync(process.execPath, [CLI, 'install', dir], {
    cwd: w.work, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL',
    env: { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' },
  });
  return { code: r.error ? null : r.status, said: `${String(r.stdout ?? '')}\n${String(r.stderr ?? '')}${r.error ? `\n${r.error.message}` : ''}` };
}

export async function toolsOf(w: World): Promise<string[]> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'list' } });
  const result = (reply['result'] ?? {}) as Line;
  const text = Array.isArray(result['content']) ? String((result['content'] as Line[]).find((c) => c?.['type'] === 'text')?.['text'] ?? '') : '';
  const value = (result['structuredContent'] ?? parse(text) ?? {}) as Line;
  const kind = (Array.isArray(value['kinds']) ? (value['kinds'] as Line[]) : []).find((k) => k['kind'] === KIND);
  expect(kind, `deep_job lists the kind ${KIND}: ${show(reply, 600)}`).toBeDefined();
  return (Array.isArray(kind!['tools']) ? (kind!['tools'] as unknown[]) : []).filter(isObj).map((t) => String(t['tool']));
}

async function midiDescriptor(): Promise<Line> {
  const tools: Line[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { if (kind === KIND) tools.push(JSON.parse(JSON.stringify(descriptor ?? {})) as Line); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(IMPORT_PACKAGE, 'index.ts')).href) as { default?: (deep: unknown) => Promise<void> };
  expect(typeof plugin.default, 'packages/jobs/import/index.ts has a default export').toBe('function');
  await plugin.default!(deep);
  const mine = tools.filter((t) => MIDI_TOOL.test(String(t['tool'])));
  expect(mine.length, `the import plug-in registers one midi tool: ${show(tools.map((t) => t['tool']))}`).toBe(1);
  const runs = mine[0]!['run'];
  expect(isObj(runs) && typeof runs['dir'] === 'string' && typeof runs['entry'] === 'string', `the midi tool runs as its own files (run {dir, entry}): ${show(runs, 200)}`).toBe(true);
  return mine[0]!;
}

const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
export async function installPlanted(w: World, plant: string | null): Promise<Installed> {
  const right = await midiDescriptor();
  const tool = plant ? PLANT_TOOL : CONTROL_TOOL;
  const runs = right['run'] as Line;
  const dir = join(w.tmp, `planted-${tool.split('@')[0]!}`);
  const folder = join(dir, String(runs['dir']));
  mkdirSync(dir, { recursive: true });
  cpSync(join(IMPORT_PACKAGE, String(runs['dir'])), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-5453-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-5453-plan.json'), `${JSON.stringify({ entry: runs['entry'], plant })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(HERE, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor: { ...right, tool, run: { ...runs, entry: 'deep-5453-plant.mjs' } } }, null, 2)}\n`);
  const manifest: Line = { id: `test/${tool.split('@')[0]!}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest['digest'] = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return install(w, dir);
}

