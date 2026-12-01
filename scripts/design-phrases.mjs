import { readFileSync } from 'node:fs';

const DESIGN = 'docs/technical-design.md';
const REPLACED_BY = {
  'until a time you pick': '#1462',
  'Send stays off': '#574 and #1342',
  'only after one ask about it': '#303',
  'which is your Esc in its focused terminal tab': '#1587',
  'three levels deep': '#1096',
};

export function replacedPhrases() {
  return readFileSync(DESIGN, 'utf8').split(/\r?\n/).flatMap((line, index) => Object.entries(REPLACED_BY)
    .filter(([phrase]) => line.includes(phrase))
    .map(([phrase, issues]) => `${DESIGN}:${index + 1} holds "${phrase}", which ${issues} replaced`));
}
