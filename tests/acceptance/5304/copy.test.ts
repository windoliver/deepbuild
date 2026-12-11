import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, ID, MINUTE, needCli, olderHubParagraph, setUpHome, surfaceName, updateLineNeverChecked, valueWords } from './helpers.ts';

afterAll(cleanup, MINUTE);

describe(`#5304 AC3 ${ID.copy} the older-hub paragraph and the update line`, () => {
  it(`${ID.copy} the older-hub paragraph for a hub whose hello names no contract shows neither none nor never as a value`, async () => {
    const { screen } = await olderHubParagraph();
    const found = valueWords(screen);
    expect(found, `the older-hub paragraph: ${found.join('\n')}`).toEqual([]);
  }, 120 * MINUTE);

  it(`${ID.copy} the update line offline in a home where no check ever succeeded shows neither none nor never as a value, from deep and from the app`, async () => {
    needCli();
    const found: string[] = [];
    for (const surface of ['deep', 'app'] as const) {
      for (const said of valueWords(await updateLineNeverChecked(surface, setUpHome()))) found.push(`${surfaceName(surface)}: ${said}`);
    }
    expect(found, `the update line: ${found.join('\n')}`).toEqual([]);
  }, 120 * MINUTE);
});
