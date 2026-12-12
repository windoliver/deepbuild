import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, judgeUrls, none, proof } from './helpers.ts';

describe(`${AC[3]} no document holds a provider URL: a result is downloaded once, and a lapsed signed URL never breaks a document`, () => {
  it(`${AC[3]} each file is downloaded once, no reply, output or record holds a signed URL, and after the URLs lapse the rerun is a cache hit that asks the provider nothing`, async () => {
    const failures = await judgeUrls();
    proof('ac3-right.json', failures);
    none(failures, 'the provider URLs');
  }, TIMEOUT);

  it(`${AC[3]} the planted gen-keeps-url writes the signed URL into made_by and the record`, async () => {
    const failures = await judgeUrls('gen-keeps-url');
    proof('ac3-keeps-url.json', failures);
    failsNaming(failures, /holds the provider's signed URL/, 'gen-keeps-url');
  }, TIMEOUT);

  it(`${AC[3]} the planted gen-downloads-again downloads again on a rerun with the same key`, async () => {
    const failures = await judgeUrls('gen-downloads-again');
    proof('ac3-downloads-again.json', failures);
    failsNaming(failures, /went to the provider again|isn't a done cache hit/, 'gen-downloads-again');
  }, TIMEOUT);
});
