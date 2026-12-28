import { execFile, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const CORPUS = join(root, 'adapters/corpus');
export const CLI = join(root, 'packages/cli/dist/main.js');
export const RULES = join(root, 'packages/evidence/gitleaks/gitleaks.toml');

const dirs = (path) => readdirSync(path).filter((name) => statSync(join(path, name)).isDirectory()).sort();
const rows = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line)) : []);

export function sessions() {
  const found = [];
  for (const agent of dirs(CORPUS)) {
    for (const version of dirs(join(CORPUS, agent))) {
      for (const name of dirs(join(CORPUS, agent, version))) {
        const dir = join(CORPUS, agent, version, name);
        if (!existsSync(join(dir, 'session.json'))) continue;
        const meta = JSON.parse(readFileSync(join(dir, 'session.json'), 'utf8'));
        found.push({ dir, where: `${agent}/${version}/${name}`, agent, version, meta, rows: rows(join(dir, 'events.jsonl')) });
      }
    }
  }
  return found;
}

const facts = new Map();
export function factsOf(agent) {
  if (!facts.has(agent)) facts.set(agent, JSON.parse(readFileSync(join(root, `adapters/${agent}.facts.json`), 'utf8')));
  return facts.get(agent);
}

export function resolvePointer(doc, pointer) {
  if (typeof pointer !== 'string' || !pointer.startsWith('/')) return undefined;
  let node = doc;
  for (const raw of pointer.slice(1).split('/')) {
    const key = raw.replaceAll('~1', '/').replaceAll('~0', '~');
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return undefined;
    node = node[key];
  }
  return node;
}

const get = (value, path) => path.split('.').reduce((inner, key) => (inner && typeof inner === 'object' && Object.hasOwn(inner, key) ? inner[key] : undefined), value);

export function ruleProblem(agentFacts, pointer, expected, payload) {
  const node = resolvePointer(agentFacts, pointer);
  if (node === undefined) return `names ${JSON.stringify(pointer)}, which is no entry of the facts file`;
  const tool = payload.tool_name;
  const kinds = agentFacts.toolKinds ?? {};
  if (pointer.startsWith('/toolKinds/')) {
    const listed = typeof tool === 'string' && Object.hasOwn(kinds.tools ?? {}, tool);
    const prefixed = Object.keys(kinds.prefixes ?? {}).filter((start) => typeof tool === 'string' && tool.startsWith(start));
    const covers = pointer === `/toolKinds/tools/${String(tool).replaceAll('~', '~0').replaceAll('/', '~1')}` ? listed
      : pointer.startsWith('/toolKinds/prefixes/') ? !listed && prefixed.some((start) => pointer === `/toolKinds/prefixes/${start.replaceAll('~', '~0').replaceAll('/', '~1')}`)
        : pointer === '/toolKinds/otherwise' ? !listed && prefixed.length === 0 : false;
    if (!covers) return `names ${pointer}, which is not the tool kinds entry for tool ${JSON.stringify(tool)}`;
    if (expected.kind === 'tool.before' && expected.data?.kind !== node) return `names ${pointer}, whose kind ${JSON.stringify(node)} is not the event's ${JSON.stringify(expected.data?.kind)}`;
    return null;
  }
  if (pointer === '/patch') {
    const patch = agentFacts.patch ?? {};
    const command = get(payload, patch.command ?? '');
    const isPatch = (patch.tools ?? []).includes(tool) || (typeof command === 'string' && typeof patch.shell === 'string' && new RegExp(patch.shell).test(command));
    return isPatch ? null : `names /patch for a call of ${JSON.stringify(tool)} that runs no patch`;
  }
  if (pointer.startsWith('/questionTools/tools/')) return node === tool ? null : `names ${pointer} (${JSON.stringify(node)}) for a call of ${JSON.stringify(tool)}`;
  if (pointer === '/mapping/common/subagent') return expected.data?.from === 'subagent' ? null : `names ${pointer} for an event whose from is ${JSON.stringify(expected.data?.from)}`;
  const carried = ['kind', 'from', 'cause', 'state'].some((key) => node && typeof node === 'object' && typeof node[key] === 'string');
  if (node && typeof node === 'object' && !Array.isArray(node) && typeof node.hook === 'string' && !carried) return node.hook === payload.hook_event_name ? null : `names ${pointer}, an entry for hook ${JSON.stringify(node.hook)}, behind a ${JSON.stringify(payload.hook_event_name)} payload`;
  const values = [expected.kind, ...['kind', 'from', 'cause', 'state'].map((key) => expected.data?.[key])].filter((value) => typeof value === 'string');
  const named = typeof node === 'string' ? [node]
    : node && typeof node === 'object' && !Array.isArray(node) ? ['kind', 'from', 'cause', 'state'].map((key) => node[key]).filter((value) => typeof value === 'string') : [];
  return named.some((value) => values.includes(value)) ? null : `names ${pointer}, whose entry gives ${JSON.stringify(named)}, none of the event's ${JSON.stringify(values)}`;
}

let home;
const env = () => {
  home ??= realpathSync(mkdtempSync(join(tmpdir(), 'd47x-')));
  const out = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(?:DEEP_|CLAUDE_|CODEX_)/.test(key)) out[key] = value;
  return { ...out, HOME: home, USERPROFILE: home };
};
export const cleanup = () => { if (home) rmSync(home, { recursive: true, force: true }); };

const explainOnce = (dir, json) => new Promise((resolve) => {
  const args = [CLI, 'explain', dir, ...(json ? ['--json'] : [])];
  execFile(process.execPath, args, { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 }, (error, stdout, stderr) => { // deadline: one explain that hangs ends as a failure, not a stuck lane
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : String(error.code ?? error.signal)) : 0, stdout, stderr });
  });
});

export async function explainAll(list) {
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const results = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const at = next++;
      results[at] = { json: await explainOnce(list[at].dir, true), text: await explainOnce(list[at].dir, false) };
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism())) }, worker));
  return results;
}

export function gitleaks(source, report) {
  const run = spawnSync('gitleaks', ['detect', '--no-git', '--source', source, '--config', RULES, '--redact', '--no-banner', '--exit-code', '3', '--report-format', 'json', '--report-path', report], { env: env(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000 }); // deadline: a scan that hangs ends as a failure, not a stuck lane
  if (run.error?.code === 'ENOENT') throw Error('BLOCKED: gitleaks is not on PATH, so the corpus was not scanned; install gitleaks 8.25 or newer');
  if (run.error) throw Error(`BLOCKED: gitleaks did not run: ${run.error.message}`);
  const findings = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8') || '[]') : null;
  return { status: run.status, stderr: run.stderr, findings };
}

export function plantedCopy() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'd47s-')));
  cpSync(CORPUS, join(dir, 'corpus'), { recursive: true });
  const first = sessions()[0];
  const planted = join(dir, 'corpus', first.agent, first.version, 'planted.txt');
  const begin = ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ');
  const end = ['-----END', 'PRIVATE', 'KEY-----'].join(' ');
  writeFileSync(planted, `${begin}\n${'FAKEKEYBODYNOTASECRET0123456789'.repeat(4)}\n${end}\n`);
  return { dir, source: join(dir, 'corpus'), planted };
}
