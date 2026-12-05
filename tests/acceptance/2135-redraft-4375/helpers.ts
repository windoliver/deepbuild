import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { t26, t806 } from '../1454/helpers.ts';

export const AC2 = '#2135.b8eee63a';
export const MINUTE = 60_000;
export const VIEW = 'status';

export interface Pack { id: string; dir: string; page: string; text: string; script: string }

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

const panelSource = (text: string): string => `import { View, div } from "@deepbuild/panel";

export default class Status extends View {
  init(props) {
    this.page = props && props.page ? props.page : null;
  }

  render() {
    const words = this.page ? "${text} page" : "${text}";
    return div().size_full().p(8).bg("#ffffff").text_color("#111111").child(words);
  }
}
`;

export function writePack(id: string, page: string, text: string): Pack {
  const dir = join(t806.tempDir(), id.replace('/', '-'));
  mkdirSync(join(dir, 'panel'), { recursive: true });
  const source = panelSource(text);
  writeFileSync(join(dir, 'panel', 'main.js'), source);
  writeFileSync(join(dir, 'index.ts'), `export default async function (deep: any): Promise<void> {
  await deep.registerView('${VIEW}', 'panel', 'sidebar', { pages: [{ name: '${page}', param: 'part', values: ['now'] }] });
}
`);
  const manifest: Record<string, unknown> = {
    id, version: '1.0.0', digest: '', access: { words: ['record'] },
    panels: [{ name: VIEW, area: 'sidebar' }], requires: { preview: ['deep.registerView'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { id, dir, page, text, script: sha256(source) };
}

export async function installPack(home: string, pack: Pack): Promise<string> {
  const installed = await t26.deep(home, ['install', pack.dir]);
  const said = `${installed.stdout}\n${installed.stderr}`;
  if (/platform sandbox: it exited \(SIG/.test(said)) throw Error(`BLOCKED: this Mac can't run a sandboxed package, so nothing installed loads: ${said.trim().slice(-300)}`);
  if (/reads BLOCKED on panel@1/.test(said)) throw Error(`BLOCKED: panel@1 couldn't run here, so no installed panel loads: ${said.trim().slice(-300)}`);
  return installed.code === 0 && !/not loaded/i.test(said) ? '' : `${pack.id}, registering view ${VIEW}, did not install and load with deep install (exit ${installed.code}): ${said.trim().slice(-800)}`;
}

export function setupFinished(home: string): void {
  const version = (JSON.parse(readFileSync(join(t26.REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(t26.rootOf(home), 'setup-finished.json'), JSON.stringify({ version }));
}

export const panelsOf = (home: string): string => join(t26.rootOf(home), 'app', 'panels');

export function foldersHolding(panels: string, packs: readonly Pack[]): Record<string, string[]> {
  const folders = existsSync(panels) ? readdirSync(panels).filter((name) => statSync(join(panels, name)).isDirectory()).sort() : [];
  const scriptOf = (name: string): string | null => (existsSync(join(panels, name, 'main.js')) ? sha256(readFileSync(join(panels, name, 'main.js'))) : null);
  return Object.fromEntries(packs.map((pack) => [pack.id, folders.filter((name) => scriptOf(name) === pack.script)]));
}

export async function openAddress(home: string, address: string): Promise<{ code: number | null; said: string }> {
  const ran = await t26.deep(home, ['open', address]);
  return { code: ran.code, said: `${ran.stdout}${ran.stderr}`.trim() };
}
