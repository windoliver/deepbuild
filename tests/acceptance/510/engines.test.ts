import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FIXTURE_LINE, FULL, KOKORO, NETWORKED, PRICE, TAG_ENGINE, TIMEOUT, callsShown, coded, dataOf, enginesWorld, evenly, fieldOf, filmRun, heardBack, install, isObject,
  judgeAgain, kinds, mismatchesOf, putEvidence, runJob, show, shown, speechArgs, spokeOf, spokenFilm, startsBy, tagEngine, timedBy, toolsOf, useShow, useTemp, verdictCall, wordsOf,
  type Engines, type Judged, type Line, type Spoke,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const WHISPERS: Line = { tags: ['whispers'] };
const INSIDE_MS = [20, -20, 12, 20, -12, 8, -8, 16, -20];
const OUTSIDE_MS = INSIDE_MS.map((ms, k) => (k === 3 ? 21 : ms));
const VOICES = { inside: 'TestVoiceInside00001', outside: 'TestVoiceOutside0002', directed: 'TestVoiceTagged00003' } as const;
const DIRECTED: Line = { emotion: 'calm', style: 'Slowly, close to the microphone.', tags: ['whispers'] };
const close = (v: unknown, want: number): boolean => typeof v === 'number' && Math.abs(v - want) < 1e-9;
const enc = (v: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(v));

let made: Promise<Engines> | undefined;
const world = (): Promise<Engines> => (made ??= enginesWorld({ [VOICES.inside]: INSIDE_MS, [VOICES.outside]: OUTSIDE_MS, [VOICES.directed]: INSIDE_MS }));

async function networked(): Promise<Engines> {
  const e = await world();
  const tools = toolsOf(await kinds(e.w), 'speech');
  const tool = tools.find((t) => t['tool'] === NETWORKED);
  expect(tool?.['plugin'], `deep_job lists ${NETWORKED} under speech, registered by deepbuild/speech: ${JSON.stringify(tools.map((t) => t['tool']))}`).toBe('deepbuild/speech');
  expect(close(tool?.['cost']?.['usd'], PRICE), `deep_job lists ${NETWORKED}'s price, $${PRICE} a line: ${JSON.stringify(tool)}`).toBe(true);
  return e;
}

interface Tagged { tagged: Spoke; words: string; judged: Judged; own: Line; mix: Line }
let tagging: Promise<Tagged> | undefined;
const taggedLine = (): Promise<Tagged> => (tagging ??= (async () => {
  const { w, line } = await world();
  const installed = await install(w, await tagEngine(join(w.tmp, 'tags'), line.wav));
  expect(installed.code, `deep install of test/speech-tags, whose tool ${TAG_ENGINE} takes tags: ${shown(installed)}`).toBe(0);
  const tagged = spokeOf(w, (await runJob(w, speechArgs(TAG_ENGINE, 'samantha', WHISPERS))).outcome, TAG_ENGINE, 'samantha', WHISPERS, 'the line with tags: [whispers] on the engine that takes tags');
  const words = wordsOf(shows.bin(FULL), w.evidence, tagged, line.words, 'the tagged line');
  const judged = await heardBack(shows.bin(FULL), w, spokenFilm(tagged, [words]), 'the tagged line on the engine that takes tags');
  const scope = (name: string): Line => {
    const found = judged.transcripts.find((t) => t['line'] === 'l1' && t['scope'] === name);
    expect(found, `the tagged line's ${name} scope was transcribed`).toBeDefined();
    return found!;
  };
  return { tagged, words, judged, own: scope('line'), mix: scope('mix') };
})());

interface Inside { spoke: Spoke; words: string; judged: Judged }
let timing: Promise<Inside> | undefined;
const insideLine = (): Promise<Inside> => (timing ??= (async () => {
  const { w, line, paid } = await networked();
  const spoke = spokeOf(w, (await paid(VOICES.inside)).after, NETWORKED, VOICES.inside, undefined, 'the fixture line on the networked engine');
  const words = wordsOf(shows.bin(FULL), w.evidence, spoke, line.words, 'the networked engine\'s line');
  const judged = await heardBack(shows.bin(FULL), w, spokenFilm(spoke, [words]), 'the networked engine\'s line');
  expect(judged.row['result'], `narration.transcript@1 passes the networked engine's line, which its marks wait on: ${show(judged.row, 1500)}`).toBe('PASS');
  return { spoke, words, judged };
})());

describe(`${AC[2]} a line's tags reach an engine that takes them and are dropped, with direction_ignored, by one that doesn't`, () => {
  it(`${AC[2]} the line with tags: [whispers] renders on ${TAG_ENGINE}, a test extension's engine that takes tags: its record names the direction and ignores nothing, its transcript row PASSes, and its film raises no direction_ignored`, async () => {
    const { w } = await world();
    const { tagged, judged } = await taggedLine();
    expect([tagged.json['direction'], tagged.json['direction_ignored']], `the record names the direction as given and no dropped field: ${JSON.stringify(tagged.json)}`).toEqual([WHISPERS, undefined]);
    expect(judged.row['result'], `the tagged line's transcript row PASSes: ${show(judged.row, 1500)}`).toBe('PASS');
    const [presented] = filmRun(shows.bin(FULL), w.evidence, judged.document, [], 'the tagged line\'s film');
    expect([presented!['outcome'], coded(presented, 'direction_ignored')], `the film is presented with no direction_ignored: ${show(presented, 1200)}`).toEqual(['presented', []]);
  }, TIMEOUT);

  it(`${AC[2]} a transcriber that writes the tag down, "[Whispers]" before the line, still passes the line that lists whispers; the same record on the same words rendered with no direction FAILs, naming l1 and the extra word whispers`, async () => {
    const { w } = await world();
    const { tagged, words, own, mix } = await taggedLine();
    const heard = own['transcript'] as Line;
    const written = putEvidence(w.evidence, enc({ ...heard, text: `[Whispers] ${String(heard['text'])}`, words: [{ text: '[Whispers]', phonemes: [] }, ...(heard['words'] as Line[])] }));
    const listed = judgeAgain(shows.bin(FULL), w, spokenFilm(tagged, [words, written, String(mix['record'])]), 'the tagged line, its tag written down by the transcriber');
    expect(listed.row['result'], `the tag is taken out of what was heard, so the row PASSes: ${show(listed.row, 1500)}`).toBe('PASS');
    const plain = spokeOf(w, (await runJob(w, speechArgs(TAG_ENGINE, 'samantha'))).outcome, TAG_ENGINE, 'samantha', undefined, 'the same line with no direction');
    const unlisted = judgeAgain(shows.bin(FULL), w, spokenFilm(plain, [words, written, String(mix['record'])]), 'the line with no direction, the same transcript');
    const extra = mismatchesOf(unlisted.row, 'l1').flatMap((i) => (Array.isArray(fieldOf(i, 'extra')) ? (fieldOf(i, 'extra') as unknown[]).map((x) => String(x).toLowerCase()) : []));
    expect([unlisted.row['result'], extra.includes('whispers')], `a bracketed word the line doesn't list is never taken out: the row FAILs with a narration.mismatch naming l1 and whispers as extra: ${show(unlisted.row, 1500)}`).toEqual(['FAIL', true]);
  }, TIMEOUT);

  it(`${AC[2]} the line asking tags: [shouts] over the take made for tags: [whispers] is BLOCKED with narration.speech_job, naming l1`, async () => {
    const { w } = await world();
    const { tagged, words, own, mix } = await taggedLine();
    const replies = filmRun(shows.bin(FULL), w.evidence, spokenFilm(tagged, [words, String(own['record']), String(mix['record'])], { tags: ['shouts'] }), [verdictCall], 'the line asking another tag');
    expect(coded(replies, 'narration.speech_job').some((p) => fieldOf(p, 'line') === 'l1'), `the line whose record's direction isn't what it asks now is BLOCKED with narration.speech_job: ${show(replies, 2000)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} on ${KOKORO} the same line renders with direction_ignored naming tags, and its film is presented with the notice direction_ignored for l1, {line, engine, ignored: [tags]}`, async () => {
    const { w } = await world();
    const kokoro = spokeOf(w, (await runJob(w, speechArgs(KOKORO, 'af_heart', WHISPERS))).outcome, KOKORO, 'af_heart', WHISPERS, `the line with tags: [whispers] on ${KOKORO}`);
    expect([kokoro.json['direction'], kokoro.json['direction_ignored']], `${KOKORO}'s record names the direction as given and the dropped field, tags: ${JSON.stringify(kokoro.json)}`).toEqual([WHISPERS, ['tags']]);
    const words = wordsOf(shows.bin(FULL), w.evidence, kokoro, evenly(Number(kokoro.json['samples']), Number(kokoro.json['sample_rate'])), `${KOKORO}'s line`);
    const [presented] = filmRun(shows.bin(FULL), w.evidence, spokenFilm(kokoro, [words]), [], `${KOKORO}'s line in a film`);
    const notices = (Array.isArray(presented!['notices']) ? presented!['notices'] : []).filter(isObject).filter((n) => n['code'] === 'direction_ignored');
    expect([presented!['outcome'], notices.length], `the film is presented, the notice refusing nothing, with one direction_ignored: ${show(presented, 1500)}`).toEqual(['presented', 1]);
    expect([Array.isArray(notices[0]!['ids']) && notices[0]!['ids'].includes('l1'), notices[0]!['actual']], `the notice holds the line in ids and names the line, the engine and the dropped field: ${show(notices[0])}`).toEqual([true, { line: 'l1', engine: KOKORO, ignored: ['tags'] }]);
  }, TIMEOUT);

  it(`${AC[2]} ${NETWORKED} takes tags and drops emotion and style: its one call's text is "[whispers] " then the line, its record names the direction, ignores emotion and style, and holds the service's alignment as marks, the tag's entries left out`, async () => {
    const { w, service, paid } = await networked();
    const run = await paid(VOICES.directed, DIRECTED);
    const spoke = spokeOf(w, run.after, NETWORKED, VOICES.directed, DIRECTED, `the directed line on ${NETWORKED}`);
    expect(run.calls.map((c) => [c.text, c.refused]), `the service saw one call, its text the tag in square brackets, a space, then the line: ${callsShown(run.calls)}`).toEqual([[`[whispers] ${FIXTURE_LINE}`, null]]);
    expect([spoke.json['direction'], spoke.json['direction_ignored']], `the record names the direction as given and the dropped fields in order: ${JSON.stringify(spoke.json).slice(0, 1200)}`).toEqual([DIRECTED, ['emotion', 'style']]);
    const given = service.answers.get(VOICES.directed)!;
    expect(spoke.json['marks'], 'the record holds the alignment after the tag as marks, in the service\'s seconds').toEqual({ unit: 's', characters: given.characters, starts: given.starts, ends: given.ends });
  }, TIMEOUT);
});

describe(`${AC[3]} a networked engine's alignments time the line's word markers only within 20 ms of the aligner's and after the transcript passes; otherwise the aligner's do, and the receipt says so`, () => {
  it(`${AC[3]} every word's mark within 20 ms of the aligner's, four of them exactly 20 ms away: @l1 and each word marker resolve to the marks' starts, none to the aligner's, and the receipt lists l1 with source tts_marks`, async () => {
    const { w, line } = await networked();
    const { judged } = await insideLine();
    const timed = timedBy(shows.bin(FULL), w.evidence, judged.document, join(temp(), 'film.mp4'), 'the line whose marks lie within 20 ms');
    expect(timed.starts, 'each word marker starts where the engine\'s marks put it, 0.5 s plus round(seconds × 705,600,000)').toEqual(startsBy(line.words, INSIDE_MS));
    expect(timed.words.map((x) => [x['line'], x['source']]), `the receipt says the marks timed l1: ${show(timed.words)}`).toEqual([['l1', 'tts_marks']]);
  }, TIMEOUT);

  it(`${AC[3]} with fox's mark 21 ms from the aligner's, every other word as before: each word marker resolves to the aligner's start, and the receipt lists l1 with source aligner, reason differs, word l1.word:fox#1 and ms 21`, async () => {
    const { w, line, paid } = await networked();
    const { words, judged } = await insideLine();
    const spoke = spokeOf(w, (await paid(VOICES.outside)).after, NETWORKED, VOICES.outside, undefined, 'the fixture line with one mark 21 ms off');
    const timed = timedBy(shows.bin(FULL), w.evidence, spokenFilm(spoke, [words, ...judged.records['l1']!]), join(temp(), 'film.mp4'), 'the line with one mark 21 ms off');
    expect(timed.starts, 'each word marker starts where the aligner\'s record puts it').toEqual(startsBy(line.words));
    expect(timed.words.map((x) => [x['line'], x['source'], x['reason'], x['word']]), `the receipt says the aligner timed l1 and why: ${show(timed.words)}`).toEqual([['l1', 'aligner', 'differs', 'l1.word:fox#1']]);
    expect(close(timed.words[0]!['ms'], 21), `the receipt says how far apart the two starts lie, 21 ms: ${show(timed.words)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} with the marks within 20 ms and no transcript of the line attached: each word marker resolves to the aligner's start, and the receipt lists l1 with source aligner, reason transcript`, async () => {
    const { w, line } = await networked();
    const { spoke, words } = await insideLine();
    const timed = timedBy(shows.bin(FULL), w.evidence, spokenFilm(spoke, [words]), join(temp(), 'film.mp4'), 'the line with no transcript');
    expect(timed.starts, 'each word marker starts where the aligner\'s record puts it').toEqual(startsBy(line.words));
    expect(timed.words.map((x) => [x['line'], x['source'], x['reason']]), `the receipt says the aligner timed l1, for want of a passing transcript: ${show(timed.words)}`).toEqual([['l1', 'aligner', 'transcript']]);
  }, TIMEOUT);
});

describe(`${AC[4]} the networked engine runs only on your yes to its authority ask, its price reserved before its call`, () => {
  it(`${AC[4]} a run of ${NETWORKED}, asked for twice, is held on one authority ask naming the tool and $${PRICE}, and the service sees no call; after your yes it sees one`, async () => {
    const { paid } = await networked();
    const run = await paid(VOICES.inside);
    expect([run.held.value['status'], run.again.value['status']], `before your yes both requests are held: ${run.held.text.slice(0, 600)} ${run.again.text.slice(0, 600)}`).toEqual(['held', 'held']);
    expect(run.early, 'before your yes the service saw no call').toEqual([]);
    expect(run.asked.map((a) => a.kind), `one authority ask names ${NETWORKED}: ${JSON.stringify(run.asked.map((a) => a.data)).slice(0, 1500)}`).toEqual(['authority']);
    expect(run.asked[0]!.text.includes(String(PRICE)), `the ask shows the run's price, $${PRICE}: ${run.asked[0]!.text.slice(0, 1200)}`).toBe(true);
    expect(run.said.map((r) => r.code), `your one yes, to that ask, is all the run waits on: ${run.said.map(shown).join(' | ') || 'none'}`).toEqual([0]);
    expect(run.calls.map((c) => [c.voice, c.refused]), `after your yes the service saw one call, the design's request: ${callsShown(run.calls)}; deep_job answered ${run.after.text.slice(0, 600)}`).toEqual([[VOICES.inside, null]]);
  }, TIMEOUT);

  it(`${AC[4]} when the service sees the call the record already holds the run's spend.reserved of $${PRICE}, nothing was charged before your yes, and that run is charged $${PRICE}`, async () => {
    const { paid } = await networked();
    const run = await paid(VOICES.inside);
    const usd = (e: Line): number => (Array.isArray(dataOf(e)['budgets']) ? (dataOf(e)['budgets'] as Line[]).reduce((s, b) => s + Number(b['usd'] ?? 0), 0) : NaN);
    expect(run.calls.length, `the service saw the run's one call: ${callsShown(run.calls)}`).toBe(1);
    expect(run.before.filter((e) => e['kind'] === 'spend.charged').length, 'before your yes nothing is charged').toBe(0);
    const reserved = run.atCall.find((e) => e['kind'] === 'spend.reserved' && close(usd(e), PRICE));
    expect(reserved, `the record read while the service held the call holds a spend.reserved of $${PRICE}: ${JSON.stringify(run.atCall.filter((e) => String(e['kind']).startsWith('spend.')).map((e) => [e['kind'], dataOf(e)])).slice(0, 1500)} ${run.calls[0]!.note ?? ''}`).toBeDefined();
    const charged = run.record.filter((e) => e['kind'] === 'spend.charged' && dataOf(e)['run'] === dataOf(reserved!)['run']);
    expect(charged.map((e) => close(dataOf(e)['usd'], PRICE)), `the run that was reserved is charged $${PRICE}, once: ${JSON.stringify(run.record.filter((e) => e['kind'] === 'spend.charged').map(dataOf))}`).toEqual([true]);
  }, TIMEOUT);
});
