import { afterAll, describe, it } from 'vitest';
import {
  AC1, AC5, ENFORCER, LISTED, MAKE_DEPLOY, NO_EFFECT, cleanupEverything, judged, must, openWorld, pageShown, permissionLine, stopHub, syncRules, wrongProgramFailure,
} from './helpers.ts';

afterAll(cleanupEverything, 120_000);

async function listsEachEntry(plant?: string): Promise<void> {
  const { w, hub } = await openWorld(plant);
  try {
    const sync = await syncRules(w);
    must(sync.code === 0, `deep rules sync must end with exit 0: ${pageShown(w, sync)}`);
    for (const want of LISTED) {
      const got = permissionLine(w, want.entry);
      must(got !== undefined, `the rules page must list the permission entry ${want.entry} from ${want.file}; it lists:\n  ${pageShown(w, sync)}`);
      must(got.file === want.file, `the rules page must name ${want.file} as the file of ${want.entry}; it names ${got.file}`);
      must(got.scope === want.scope, `the rules page must name the scope ${want.scope} for ${want.entry}; it names ${got.scope}`);
      must(got.line.includes(ENFORCER), `the rules page must name the enforcer of ${want.entry} as "${ENFORCER}": ${got.line}`);
    }
  } finally {
    await stopHub(hub);
  }
}

async function listsUnmapped(plant?: string): Promise<void> {
  const { w, hub } = await openWorld(plant);
  try {
    const sync = await syncRules(w);
    must(sync.code === 0, `deep rules sync must end with exit 0: ${pageShown(w, sync)}`);
    const got = permissionLine(w, MAKE_DEPLOY);
    must(got !== undefined, `the rules page must list the entry ${MAKE_DEPLOY}, never drop it; it lists:\n  ${pageShown(w, sync)}`);
    must(got.line.includes(NO_EFFECT), `the rules page must list ${MAKE_DEPLOY} as "${NO_EFFECT}": ${got.line}`);
  } finally {
    await stopHub(hub);
  }
}

describe(`${AC1} permission entries on the rules page`, () => {
  it(`${AC1} the rules page lists Bash(git push --force*), Read(**/.env*) and Edit(**/*.bin) with their file, scope and enforcer`, async () => {
    await judged(AC1, () => listsEachEntry());
  }, 300_000);

  it(`${AC1} (wrong program) a reader that sees only instruction files (DEEP_HUB_PLANT=permissions-instruction-files-only) lists none and fails, naming Bash(git push --force*)`, async () => {
    const why = await wrongProgramFailure(AC1, () => listsEachEntry('permissions-instruction-files-only'));
    must(why.includes(LISTED[0].entry), `${AC1} the instruction-files-only reader must fail naming ${LISTED[0].entry}; it failed with: ${why}`);
  }, 300_000);
});

describe(`${AC5} an entry with no effect mapping`, () => {
  it(`${AC5} Bash(make deploy:*) is listed as "${NO_EFFECT}", never dropped`, async () => {
    await judged(AC5, () => listsUnmapped());
  }, 300_000);

  it(`${AC5} (wrong program) a reader that drops unmapped entries (DEEP_HUB_PLANT=permissions-drop-unmapped) fails, naming Bash(make deploy:*)`, async () => {
    const why = await wrongProgramFailure(AC5, () => listsUnmapped('permissions-drop-unmapped'));
    must(why.includes(MAKE_DEPLOY), `${AC5} the dropping reader must fail naming ${MAKE_DEPLOY}; it failed with: ${why}`);
  }, 300_000);
});
