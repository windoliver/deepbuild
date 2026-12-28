import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AC, DIMS, LOOKS, SHOTS_REL, SIZE, TEST_MS, drawn, gpuBinary, isObj, keptShot, metalMac, named, pngSize, printPack, settle, tag, tasteRecord, tempDir, text, underLease } from './helpers.mjs';

const TAG = tag(6);
const RECORD = 'tests/acceptance/152/TASTE.json';
const CALLS = ['looks_right', 'looks_wrong'];
const shotName = (look, dim) => `${look.replace(/^print\./, '')}-${dim}.png`;
const madeBy = (maker) => isObj(maker) && Object.keys(maker).length === 1 && (text(maker.person) || (isObj(maker.agent) && 'model' in maker.agent && 'session' in maker.agent));

function tasteProblems(record, shots) {
  const shown = Object.entries(shots).map(([name, hash]) => `${SHOTS_REL}/${name}  ${hash}`).join('\n  ');
  if (record === null) return [`INCONCLUSIVE: no taste call is recorded on this run's screenshots; judge them, attach them to the PR and record the one call in ${RECORD}:\n  ${shown}`];
  if (record.invalid || !isObj(record)) return [`INVALID: ${RECORD} is not a JSON object: ${record.invalid ?? ''}`];
  if (record.verdict === null || record.verdict === undefined) return [`INCONCLUSIVE: ${RECORD} holds no call yet`];
  const invalid = [];
  if (record.issue !== 152 || record.criterion !== AC[6]) invalid.push(`it is a call on ${record.issue} ${record.criterion}, not on 152 ${AC[6]}`);
  if (!CALLS.includes(record.verdict)) invalid.push(`its verdict is ${JSON.stringify(record.verdict)}, not ${CALLS.join(' or ')}`);
  if (!madeBy(record.maker)) invalid.push('its maker is neither {person} nor {agent: {model, session}}');
  if (!text(record.when) || Number.isNaN(Date.parse(record.when))) invalid.push('its `when` is no time');
  if (invalid.length) return [`INVALID: ${RECORD}: ${invalid.join('; ')}`];
  const recorded = isObj(record.screenshots) ? record.screenshots : {};
  const names = Object.keys(shots).sort();
  if (JSON.stringify(Object.keys(recorded).sort()) !== JSON.stringify(names)) return [`INCONCLUSIVE: the recorded call names ${Object.keys(recorded).length} screenshots, not this run's ${names.length}`];
  const other = names.filter((name) => recorded[name] !== shots[name]);
  if (other.length) return [`INCONCLUSIVE: the recorded call was made on other bytes than this run's for ${other.length} screenshots, ${other.slice(0, 4).join(', ')}:\n  ${shown}`];
  return record.verdict === 'looks_wrong' ? [`the recorded taste call says the looks don't look right${text(record.note) ? `: ${record.note}` : ''}`] : [];
}

test(`${TAG} the check run takes the shared test scene in every print@1 look in 2D and 3D from the canvas's own frames, 28 screenshots at 1920 × 1080, and the one recorded taste call on exactly those says they look right; without it the run stays INCONCLUSIVE`, { timeout: TEST_MS }, async (t) => {
  settle(TAG, printPack().problems);
  metalMac('a screenshot');
  const bin = gpuBinary();
  const dir = tempDir('shots');
  try {
    const { frames, problems } = await underLease('the screenshots', () => drawn(bin, dir.dir, LOOKS, { what: 'the screenshots of every print@1 look' }));
    const shots = {};
    for (const dim of DIMS) for (const look of LOOKS) {
      const frame = frames.get(`${look} ${dim}`);
      if (!frame) continue;
      const bytes = readFileSync(frame.png);
      if (JSON.stringify(pngSize(bytes)) !== JSON.stringify(SIZE)) problems.push(`${named(look, dim)}: its frame is ${JSON.stringify(pngSize(bytes))} px, not 1920 × 1080`);
      shots[shotName(look, dim)] = keptShot(shotName(look, dim), bytes);
    }
    settle(TAG, problems);
    t.diagnostic(`written from this run's frames:\n${Object.entries(shots).map(([name, hash]) => `${SHOTS_REL}/${name}  ${hash}`).join('\n')}`);
    settle(TAG, tasteProblems(tasteRecord(), shots));
  } finally { dir.remove(); }
});
