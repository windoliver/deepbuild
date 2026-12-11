import { readFileSync } from 'node:fs';
import { activePlant } from './plant.js';

const templates = (JSON.parse(readFileSync(new URL('../row-sentences.json', import.meta.url), 'utf8')) as { templates: Record<string, string> }).templates;

const before3498: Record<string, string> = {
  moved_commit: 'its verdict is on a commit that has moved since',
  unpushed_one: '1 commit on no remote branch',
  unpushed_one_on: '1 commit on {0} on no remote branch',
  unpushed_many: '{0} commits on no remote branch',
  unpushed_many_on: '{0} commits on {1} on no remote branch',
};

export function say(name: string, ...fills: readonly (string | number)[]): string {
  const text = (activePlant() === 'merge-base-sentences' ? before3498[name] : undefined) ?? templates[name];
  if (text === undefined) throw Error(`packages/hub/row-sentences.json holds no template ${name}`);
  return text.replace(/\{(\d+)\}/g, (_, at: string) => String(fills[Number(at)]));
}
