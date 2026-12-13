import { fileURLToPath } from 'node:url';
import { readIssue } from '../../../scripts/proof-change.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ISSUE = 5297;

export const CRITERIA_OF_5297 = [
  {
    id: `#${ISSUE}.fcb6a357`,
    text: '`node scripts/release-stage.mjs --out <dir> --here` passes its planted-variable check on a release build of this checkout, and `strings target/release/deep-show` names no `DEEP_<X>_PLANT`.',
  },
  {
    id: `#${ISSUE}.4b54cbf5`,
    text: 'Each suite above still fails its planted wrong program, now built with the feature.',
  },
];

export function readIssue5297From(fixtureFolder) {
  process.env.DEEP_PROOF_ISSUES = fileURLToPath(new URL(`./fixtures/${fixtureFolder}/`, import.meta.url));
  return readIssue(REPO, { commits: [{ message: `Closes #${ISSUE}` }] });
}
