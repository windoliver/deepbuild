import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, BOLT, FIXTURE_LOOK, TIMEOUT, boltDoc, brief, exportPage, exportedPage, failsNaming, none, putEvidence, stoodIn, useBin, useFolders, type Planted,
} from './helpers.ts';

const show = useBin('deep-show');
const folders = useFolders();

function undrawnFailures(planted?: Planted): string[] {
  const ev = folders();
  putEvidence(ev, [FIXTURE_LOOK]);
  const bundle = join(folders(), 'bundle');
  const what = planted ? `the bolt's page exported under ${planted}` : "the bolt's page exported";
  const reply = exportPage(show(), ev, boltDoc(), bundle, what, planted);
  if (reply['outcome'] !== 'exported') return [`${BOLT}: the page that uses it isn't exported: ${brief(reply, 1200)}`];
  const receipt = exportedPage(reply, bundle, what);
  const refused = (Array.isArray(receipt['refused']) ? receipt['refused'] : []).filter((r) => JSON.stringify(r).includes(`"${BOLT}"`));
  const named = stoodIn(receipt).filter((s) => s['item'] === BOLT && s['path'] === 'web');
  const failures = refused.length ? [`${BOLT}: the receipt refuses it in an exported page: ${brief(refused)}`] : [];
  if (named.length !== 1) return [...failures, `${BOLT}: the reply names the effect the page doesn't draw ${named.length} times in its receipt's stand_in on the web path, not once: ${brief(receipt['stand_in'])}`];
  const draws = named[0]!['draws'];
  if (typeof draws !== 'string' || draws.trim() === '') failures.push(`${BOLT}: its stand_in entry doesn't say what the page draws in its place: ${brief(named[0])}`);
  return failures;
}

describe(`${AC[3]} until a set draws an effect, exporting a page that uses it says so in the reply, naming the item`, () => {
  it(`${AC[3]} the web export of a scene with an effect@1 arc, which the player's set doesn't draw, is exported and its reply's receipt lists the item ${BOLT} once in stand_in on the web path, saying what the page draws in its place`, () => {
    none(undrawnFailures(), "the bolt's page");
  }, TIMEOUT);

  it(`${AC[3]} a planted export that leaves the undrawn effect out of its reply (web_export_omits_undrawn) fails, naming the item`, () => {
    failsNaming(undrawnFailures('web_export_omits_undrawn'), [BOLT], 'the export that leaves the undrawn effect out');
  }, TIMEOUT);
});
