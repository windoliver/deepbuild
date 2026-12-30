import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTestFile, listFiles, tagsWithImports, underTestPaths } from '../../../scripts/proof-change.mjs';
import { runBeforeLane, scratchBox, startRepository, write } from './fixture.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const ISSUES = [28, 47, 18];
const BY_HAND = /^before: (.+): by hand, from the byHand list in scripts\/lanes\.mjs, so not run here and proves nothing$/;

export function filesTagsWithImportsTakes() {
  const taken = new Map(ISSUES.map((issue) => [issue, new Set()]));
  for (const path of listFiles(ROOT).filter(isTestFile)) {
    const tags = tagsWithImports(ROOT, null, path);
    for (const issue of ISSUES) if (tags.some((tag) => tag.startsWith(`#${issue}.`))) taken.get(issue).add(path);
  }
  return taken;
}

function copyTestPathsInto(repo) {
  for (const path of listFiles(ROOT).filter(underTestPaths)) {
    const from = join(ROOT, path);
    if (!statSync(from, { throwIfNoEntry: false })?.isFile()) continue;
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    copyFileSync(from, join(repo, path));
  }
}

export function filesTheProofLists(t) {
  const box = scratchBox(t, 'deep-6524-tree-');
  copyTestPathsInto(box.repo);
  const git = startRepository(box.repo, { 'scripts/lanes.mjs': "export const byHand = ['tests/', 'packages/', 'crates/'];\n" });
  const listed = new Map(), shown = new Map();
  for (const issue of ISSUES) {
    write(box.issues, { [`${issue}.md`]: '### Acceptance criteria\n- [ ] Listed\n' });
    git('checkout', '-q', '-B', `change-${issue}`, 'main');
    write(box.repo, { [`CHANGE-${issue}.md`]: `${issue}\n` });
    git('add', '-A', '-f', '.');
    git('commit', '-qm', `Listing\n\nPart of #${issue}`);
    const lane = runBeforeLane(box, 900_000);
    listed.set(issue, new Set(lane.lines.map((line) => line.match(BY_HAND)?.[1]).filter(Boolean)));
    shown.set(issue, lane.shown);
  }
  return { listed, shown };
}
