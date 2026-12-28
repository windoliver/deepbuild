import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, blocked, cargo, edited, laidOver, makeView, once, requireWindows, stopOwned, takeViewDown, type Twin } from '../4264/helpers.ts';
import { FAILED_AT_UNWRITABLE, GOLDEN_STORE_RUN, goldenStoreReading } from './helpers.ts';

const SAVE = 'fn save(path: &Path, store: &Value) -> std::io::Result<()> {';
const savedAnyway = (): Twin => edited('crates/deep-show/src/kit/goldens.rs', SAVE, [
  SAVE,
  '    let _ = save_as_asked(path, store);',
  '    Ok(())',
  '}',
  '',
  'fn save_as_asked(path: &Path, store: &Value) -> std::io::Result<()> {',
].join('\n'));

const view = once(async () => makeView());
const goldenStoreRan = once(async () => cargo(GOLDEN_STORE_RUN, await view()));

afterAll(async () => {
  await stopOwned();
  takeViewDown();
}, 5 * MINUTE);

describe(`${AC1} On Windows, the golden store test proves the same refusal there with a store Windows won't let it read or write`, () => {
  it(`${AC1} on Windows, the golden store test runs and every run of it reads ok in cargo's own output`, async () => {
    requireWindows();
    const reading = goldenStoreReading(await goldenStoreRan());
    expect(reading, `${AC1} the golden store test refuses a record and a decision on Windows with a store Windows won't let it read or write: store_unreadable, then store_unwritable. cargo ${GOLDEN_STORE_RUN.join(' ')} says: ${reading}`).toBe('');
  }, 160 * MINUTE);

  it(`${AC1} (wrong program) a deep-show whose golden store reports a save as written when Windows refuses the write (saved-anyway) fails the golden store test on Windows, its own panic naming store_unwritable`, async () => {
    requireWindows();
    const right = goldenStoreReading(await goldenStoreRan());
    if (right) blocked(`the right program fails the golden store test itself, so its wrong program proves nothing: ${right.slice(0, 600)}`);
    const at = await view();
    const wrong = goldenStoreReading(await laidOver(at, [savedAnyway()], () => cargo(GOLDEN_STORE_RUN, at)));
    expect(wrong, `${AC1} the wrong program saved-anyway should fail the golden store test on Windows at its refusal of a write, with a panic naming store_unwritable. cargo ${GOLDEN_STORE_RUN.join(' ')} says: ${wrong || 'every run of the golden store test reads ok'}`).toMatch(FAILED_AT_UNWRITABLE);
  }, 60 * MINUTE);
});
