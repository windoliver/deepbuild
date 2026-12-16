import { findings, said, tilde, type Ran } from '../4264/helpers.ts';

export const GOLDEN_STORE = 'a_golden_store_that_cant_be_read_or_written';
export const GOLDEN_STORE_RUN = ['test', '-p', 'deep-show', '--bin', 'deep-show', '--', GOLDEN_STORE];
export const FAILED_AT_UNWRITABLE = new RegExp(`^\\S*${GOLDEN_STORE}\\S* FAILED: [\\s\\S]*?panicked at [\\s\\S]*?store_unwritable`, 'm');

export function goldenStoreReading(r: Ran): string {
  const text = said(r);
  const runs = [...text.matchAll(new RegExp(`^test (\\S*${GOLDEN_STORE}\\S*) \\.\\.\\. (\\w+)`, 'gm'))].map(([, name, state]) => ({ name: name!, state: state! }));
  if (!runs.length) return `no golden store test (${GOLDEN_STORE}…) ran, and a test compiled out, ignored or filtered away proves nothing; cargo ${GOLDEN_STORE_RUN.join(' ')} exited ${r.code}: ${findings(text).join('; ') || tilde(text).slice(-2500)}`;
  return runs.filter(({ state }) => state !== 'ok')
    .map(({ name, state }) => `${name} ${state}: ${tilde(text.split(`---- ${name} stdout ----`)[1]?.split(/\nfailures:|\n---- /)[0] ?? '').trim().slice(0, 4000)}`)
    .join('\n');
}
