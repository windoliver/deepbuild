import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { EXAMPLES } from './examples.js';
import { hubAddress } from './paths.js';
import { parseYaml } from './yaml.js';

type Guide = { title: string; text: string };
let guides: Record<string, Guide> | undefined;
const loaded = (): Record<string, Guide> => (guides ??= JSON.parse(readFileSync(new URL('../guides.json', import.meta.url), 'utf8')) as Record<string, Guide>);

export const guideNames = (): string[] => Object.keys(loaded());
export const guide = (name: string): Guide | undefined => (Object.hasOwn(loaded(), name) ? loaded()[name] : undefined);

export const deepResources = (): { uri: string; name: string; description: string; mimeType: string }[] => [
  ...EXAMPLES.map((e) => ({ uri: `deep://examples/${e.family}`, name: e.family, description: e.about, mimeType: 'application/json' })),
  { uri: 'deep://llms.txt', name: 'llms.txt', description: 'Start here: this repo\'s spec checks, the installed packs and the happy path, with links to the examples and guides.', mimeType: 'text/markdown' },
  ...guideNames().map((name) => ({ uri: `deep://guides/${name}`, name, description: guide(name)!.title, mimeType: 'text/markdown' })),
];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function specChecks(cwd: string): string {
  const file = join(cwd, '.deepbuild', 'done.yaml');
  if (!existsSync(file)) return NO_SPEC;
  let spec: unknown;
  try { spec = parseYaml(readFileSync(file, 'utf8')); } catch { return UNREAD_SPEC; }
  const done = isObj(spec) && isObj(spec.claims) && isObj(spec.claims.done) && Array.isArray(spec.claims.done.checks) ? spec.claims.done.checks.map(String) : [];
  const named = [...new Set([...(isObj(spec) && isObj(spec.checks) ? Object.keys(spec.checks) : []), ...done])];
  return checksLine(named, done);
}

const NO_SPEC = 'none: this folder has no .deepbuild/done.yaml, so no check can decide a task here; propose one with deep_propose.';
const UNREAD_SPEC = 'unknown: .deepbuild/done.yaml could not be read here; open it for its checks.';
const UNREAD_HUB = 'unknown: ~/.deepbuild/config.json gives no hub address that reads.';
const checksLine = (named: string[], done: string[]): string => (named.length ? `${named.join(', ')}${done.length ? `; a done claim needs ${done.join(', ')}` : ''}.` : 'none: .deepbuild/done.yaml names no check.');
const packsLine = (refs: string[]): string => (refs.length ? `${refs.join(', ')}. deep_kinds lists each one's kinds and recipes.` : 'none installed on this hub.');

function installedPacks(): string {
  let folder: string;
  try { folder = join(dirname(hubAddress().path), 'packs'); } catch { return UNREAD_HUB; }
  const refs = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')).sort().flatMap((name) => {
    try {
      const pack = JSON.parse(readFileSync(join(folder, name), 'utf8')) as unknown;
      return isObj(pack) && typeof pack.ref === 'string' ? [pack.ref] : [];
    } catch { return []; }
  }) : [];
  return packsLine(refs);
}

export const llmsText = (cwd: string): string => llmsPage(basename(cwd), specChecks(cwd), installedPacks());

export function hookResources(): { resources: ReturnType<typeof deepResources>; texts: Record<string, string>; llms: Record<string, string | string[]> } {
  const [a, b, c] = ['\u0001', '\u0002', '\u0003'];
  return {
    resources: deepResources(),
    texts: Object.fromEntries([
      ...EXAMPLES.map((e) => [`deep://examples/${e.family}`, JSON.stringify(e.document)]),
      ...guideNames().map((name) => [`deep://guides/${name}`, guide(name)!.text]),
    ]),
    llms: { page: llmsPage(a, b, c), noSpec: NO_SPEC, unreadSpec: UNREAD_SPEC, unreadHub: UNREAD_HUB, checks: [checksLine([], []), checksLine([a], []), checksLine([a], [b])], packs: [packsLine([]), packsLine([a])] },
  };
}

function llmsPage(folder: string, checks: string, packs: string): string {
  return [
    `# DeepBuild in ${folder}`,
    '',
    `Spec checks: ${checks}`,
    `Packs: ${packs}`,
    '',
    '## Happy path',
    '',
    '1. deep_status: where your session stands and what is left to prove.',
    '2. Do the work. For a canvas piece, start from an example below and call deep_show with doc null and the document as a JSON object; the reply\'s doc names the new document, and dry_run true checks it without making a revision.',
    '3. Commit, then deep_claim at that commit with what you expect each spec check to show.',
    '4. deep_run each spec check for that claim: one name, fast, all, or several joined by commas.',
    '5. deep_status: only the checks\' verdict says the task is done, never your word.',
    '',
    '## Read next',
    '',
    `- deep://examples/<family>, a starter document: ${EXAMPLES.map((e) => e.family).join(', ')}.`,
    `- deep://guides/<name>, a working order and its tools: ${guideNames().join(', ')}.`,
    '- deep://codes/<code>: what a refusal code means and how to fix it.',
    '',
  ].join('\n');
}
