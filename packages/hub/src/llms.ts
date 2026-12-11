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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function specChecks(cwd: string): string {
  const file = join(cwd, '.deepbuild', 'done.yaml');
  if (!existsSync(file)) return 'none: this folder has no .deepbuild/done.yaml, so no check can decide a task here; propose one with deep_propose.';
  let spec: unknown;
  try { spec = parseYaml(readFileSync(file, 'utf8')); } catch (error) { return `none: .deepbuild/done.yaml does not read (${(error instanceof Error ? error.message : String(error)).split('\n')[0]}).`; }
  const done = isObj(spec) && isObj(spec.claims) && isObj(spec.claims.done) && Array.isArray(spec.claims.done.checks) ? spec.claims.done.checks.map(String) : [];
  const named = [...new Set([...(isObj(spec) && isObj(spec.checks) ? Object.keys(spec.checks) : []), ...done])];
  if (!named.length) return 'none: .deepbuild/done.yaml names no check.';
  return `${named.join(', ')}${done.length ? `; a done claim needs ${done.join(', ')}` : ''}. deep_run takes one of these names, fast, all, or several joined by commas.`;
}

function installedPacks(): string {
  let folder: string;
  try { folder = join(dirname(hubAddress().path), 'packs'); } catch (error) { return `unknown: ${error instanceof Error ? error.message : String(error)}`; }
  const refs = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')).sort().flatMap((name) => {
    try {
      const pack = JSON.parse(readFileSync(join(folder, name), 'utf8')) as unknown;
      return isObj(pack) && typeof pack.ref === 'string' ? [pack.ref] : [];
    } catch { return []; }
  }) : [];
  return refs.length ? `${refs.join(', ')}. deep_kinds lists each one's kinds and recipes.` : 'none installed on this hub.';
}

export function llmsText(cwd: string): string {
  return [
    `# DeepBuild in ${basename(cwd)}`,
    '',
    `Spec checks: ${specChecks(cwd)}`,
    `Packs: ${installedPacks()}`,
    '',
    '## Happy path',
    '',
    '1. deep_status: where your session stands and what to call next.',
    '2. Do the work. For a canvas piece, start from an example below and call deep_show with doc null and the document as a JSON object; the reply\'s doc names the new document, and dry_run true checks it without making a revision.',
    '3. Commit, then deep_claim at that commit with what you expect each spec check to show.',
    '4. deep_run each spec check for that claim.',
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
