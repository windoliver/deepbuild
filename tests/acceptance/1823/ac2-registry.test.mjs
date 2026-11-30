import test from 'node:test';
import { binary, constraintRows, controlsOf, mergeBaseListing, refusalOf, shownDocuments } from './helpers.mjs';
import { KIND, REGISTRY, droppedFrom, kitFindings, listingFindings, settle } from './judges.mjs';

const TAG = '#1823.de7c0d5e';

test(`${TAG} the constraint registry's listing equals the merge base's byte for byte, on a build that still checks a document with no spring_chain clean`, { timeout: 10 * 60_000 }, (t) => {
  const base = mergeBaseListing();
  t.diagnostic(`the merge base's listing, ${base.bytes.length} bytes: ${base.from}`);
  const bin = binary('deep-show');
  settle(TAG, [...listingFindings(base.bytes, constraintRows(bin)), ...controlsOf(shownDocuments(bin))]);
});

test(`${TAG} the constraint kit's results for spring_chain equal the merge base's byte for byte, and a build that drops spring_chain from the registry fails here, naming the kind, while it passes the first criterion`, { timeout: 10 * 60_000 }, (t) => {
  const base = mergeBaseListing();
  t.diagnostic(`the merge base's listing, ${base.bytes.length} bytes: ${base.from}`);
  const bin = binary('deep-show');
  const rows = constraintRows(bin);
  const shown = shownDocuments(bin);
  const first = droppedFrom(rows, KIND) ? [...refusalOf(shown), ...controlsOf(shown)] : [];
  if (first.length) throw Error(`INVALID: ${TAG}: this build drops ${KIND} from ${REGISTRY} and doesn't pass the first criterion, so it isn't the planted fix the criterion names: ${first.join('; ')}`);
  settle(TAG, [...kitFindings(base.bytes, rows), ...controlsOf(shown)]);
});
