import { readFileSync } from 'node:fs';

const templates = (JSON.parse(readFileSync(new URL('../row-sentences.json', import.meta.url), 'utf8')) as { templates: Record<string, string> }).templates;

export function say(name: string, ...fills: readonly (string | number)[]): string {
  const text = templates[name];
  if (text === undefined) throw Error(`packages/hub/row-sentences.json holds no template ${name}`);
  return text.replace(/\{(\d+)\}/g, (_, at: string) => String(fills[Number(at)]));
}
