import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { PLAIN_LOOK } from '../424/helpers.ts';
import {
  REPO, arr, decodePng, getEvidence, inconclusive, isObject, obj, quadInside, show, toScreen,
  type Image, type JsonObject, type JsonValue,
} from '../506/helpers.ts';
import {
  ADVANCE, BLOCKS, BLOCK_IDS, COLUMNS, EYE, FLICKS, FRAME, ITEM, LEAF, LENS_DEFAULTS, LENS_PROBE, PROBE, PROBE_STRIP_TOP, RULE, SAFE, SAMPLES, SOURCE,
  TEXELS, TEXT_AT, TEXT_BOTTOM, TEXT_BOX, TYPE, VIEW, asAWriterSendsIt, asTheHubStoresIt, auditRow, besideFailures, blockAtTexel, brightness, bytesFailures,
  cardsFailFailures, codesApart, differing, drawnFailures, eyeToLeafCentre, frameLinearTexel, frameOfTexel, graphemesToRead, holdNeeded, insideBox, insideDisc, leafCorners,
  lensRow, lookMinimum, magnified, meanAround, openedFailures, pixel, probeSlot, pxFromBox, readableFailures, roleOfTheLook, sameFrameFailures, sampleFailures, sightAngleToLeaf,
  sizeOnFrame, texelOfFrame, texelsFromLineBoxEdge, throughLensFailures, tickerProgram, unreadableFailures, walkFailures, wrapAtColumns, xy,
  type AuditRow, type Box, type Lens, type Picture, type Pt, type Rgb, type Seen,
} from './page.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export * from './page.ts';
export { REPO, apng, arr, decodePng, finalOf, framesOf, inconclusive, none, obj, putEvidence, requireGpu, runGpu, runShow, sha256, show, useBins, writeJson } from '../506/helpers.ts';
export type { Image } from '../506/helpers.ts';

export const TIMEOUT = 3_600_000;
export const MS = FLICKS / 1000;
export const VSYNC = FLICKS / 120;
const LATCH_LEAD = 2 * MS;
const CLOCK: JsonObject = { refresh_hz: 120, lead: LATCH_LEAD, check: MS / 2 };
const REFERENCE_DISPLAY: Pt = [1728, 1117];
export const SESSION = 'sess-1184';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-1184', name: 'An agent session: the reading lens', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1184D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1184C', n)}`;
export const requirementId = (n: number): string => `req:${ulid('01JB1184Q', n)}`;

export function useFolder(): () => string {
  let folder = '';
  beforeAll(() => { folder = mkdtempSync(join(tmpdir(), 'deep-1184-')); });
  afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); folder = ''; });
  return () => folder;
}
export function freshFolder(parent: string, name: string): string {
  const path = mkdtempSync(join(parent, `${name}-`));
  return path;
}
export function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => (made ??= { value: make() }).value;
}

export interface Staged {
  evidence: string;
  shown?: readonly string[];
  stored?: Record<string, JsonObject>;
  claims?: JsonObject;
  calls: JsonObject[];
  rect?: Box;
  window?: Pt;
}
export function scenario(s: Staged): JsonObject {
  const rect = s.rect ?? [0, 0, FRAME[0], FRAME[1]];
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  (s.shown ?? []).forEach((doc, k) => { panels[`p${k + 1}`] = { rect: [...rect] }; docs[doc] = { panel: `p${k + 1}` }; });
  for (const [doc, document] of Object.entries(s.stored ?? {})) { panels['main'] = { rect: [...rect] }; docs[doc] = { panel: 'main', document: asTheHubStoresIt(document, doc) }; }
  return {
    evidence: s.evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs,
    ...(s.shown?.length ? { clock: CLOCK } : {}), ...(s.window ? { window: [...s.window], display: [...REFERENCE_DISPLAY] } : {}), ...(s.claims ? { claims: s.claims } : {}), calls: s.calls,
  };
}
export const claimOn = (doc: string, requirement: string, check: JsonObject): JsonObject => ({ session: SESSION, deliverables: [doc], requirements: [{ id: requirement, check }] });

export class Script {
  readonly calls: JsonObject[] = [];
  panel = 'p1';
  private now = 0;
  get time(): number { return this.now; }
  onPanel(n: number): this { this.panel = `p${n}`; return this; }
  private add(call: JsonObject, gapMs: number): number {
    this.now += Math.round(gapMs * MS);
    this.calls.push({ ...call, at: this.now });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number { return this.add({ call: 'deep_show', session: SESSION, doc, document: asAWriterSendsIt(document), include: ['issues'] }, 1); }
  scope(): number { return this.add({ call: 'scope', panel: this.panel }, 160); }
  move(to: Pt): number { return this.add({ call: 'input', panel: this.panel, event: { type: 'move', pos: [to[0], to[1]] } }, 100); }
  key(key: string, shift = false): number { return this.add({ call: 'input', panel: this.panel, event: { type: 'key', key, ...(shift ? { mods: ['shift'] } : {}) } }, 100); }
  viewOnTheFirstFrameAfter(): number {
    this.now = Math.ceil((this.now + LATCH_LEAD) / VSYNC) * VSYNC;
    this.calls.push({ call: 'view', panel: this.panel, at: this.now });
    return this.calls.length - 1;
  }
  golden(doc: string, paths: readonly string[] = []): number { return this.add({ call: 'eval', doc, t: 0, pixels: true, ...(paths.length ? { paths: [...paths] } : {}) }, 50); }
  renderBack(doc: string): number { return this.add({ call: 'render_back', session: SESSION, doc, t: 0, rev: 1 }, 50); }
  export(doc: string, out: string, fps: number): number { return this.add({ call: 'export', doc, out, video: { codec: 'png_seq' }, frame_rate: [fps, 1] }, 50); }
  verdict(claim: string): number { return this.add({ call: 'verdict', claim }, 50); }
}

export function presentedWithNoError(reply: JsonObject | undefined, what: string): void {
  const r = obj(reply, what);
  const issues = (Array.isArray(r['issues']) ? r['issues'] : []).filter(isObject);
  const notices = (Array.isArray(r['notices']) ? r['notices'] : []).filter(isObject);
  expect(r['outcome'], `${what} is presented: ${show(r['issues'] ?? r, 2500)}`).toBe('presented');
  expect([...issues, ...notices].filter((i) => i['code'] === 'unknown_kind').map((i) => show(i, 300)), `${what}: no item is skipped as a kind the build doesn't know`).toEqual([]);
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 600)), `${what} is presented with no error`).toEqual([]);
}
const wholeName = (text: string, word: string): boolean => new RegExp(`(^|[^A-Za-z0-9_])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(text);
export function refusedNaming(reply: JsonObject | undefined, item: string, what: string): void {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is refused at check: ${show(r, 2500)}`).toBe('refused');
  const errors = (Array.isArray(r['issues']) ? r['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error');
  const naming = errors.filter((i) => {
    const ids = Array.isArray(i['ids']) ? i['ids'].map(String) : [];
    const path = typeof i['path'] === 'string' ? i['path'] : '';
    const { what: _what, fix: _fix, close: _close, ...own } = i;
    return ids.includes(item) || path === `items/${item}` || path.startsWith(`items/${item}/`) || wholeName(JSON.stringify(own), item);
  });
  expect(naming.length, `${what}: an error names the logic item ${item}; the errors: ${show(errors, 2500)}`).toBeGreaterThan(0);
}
export function stateOf(reply: JsonObject | undefined, what: string): JsonObject {
  return obj(obj(reply, what)['state'], `${what}: state (${show(reply, 600)})`);
}
export function focusOf(reply: JsonObject | undefined, what: string): string | null {
  const focus = stateOf(reply, what)['focus'];
  return typeof focus === 'string' ? focus : null;
}
export function panelShowsTheFrame(reply: JsonObject | undefined, what: string, size: Pt = FRAME): void {
  expect(stateOf(reply, what)['rect'], `${what}: the panel's rect is the ${size[0]} x ${size[1]} view, so a panel point is a frame point`).toEqual([0, 0, size[0], size[1]]);
}

export interface Shot { seen: Seen; picture: Image }
export function shotOf(evidence: string, reply: JsonObject | undefined, what: string): Shot {
  const r = obj(reply, what);
  if (r['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform: the lens draws in the app's 3D renderer, on a Mac`);
  const snapshot = obj(r['snapshot'], `${what}: snapshot (the reply was ${show(r, 600)})`);
  const picture = decodePng(getEvidence(evidence, String(snapshot['sha256']), `${what}: its snapshot`));
  expect([picture.width, picture.height], `${what}: the snapshot is the ${FRAME[0]} x ${FRAME[1]} view`).toEqual([...FRAME]);
  return { seen: lensRow(r), picture };
}
export function goldenOf(evidence: string, reply: JsonObject | undefined, what: string): { picture: Image; values: Record<string, JsonValue> } {
  const r = obj(reply, what);
  if (r['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(r['outcome'], `${what} is evaluated: ${show(r, 1200)}`).toBe('evaluated');
  const first = arr(r['snapshots'], `${what}: snapshots (${show(r, 600)})`)[0];
  const picture = decodePng(getEvidence(evidence, String(obj(first, `${what}: snapshots[0]`)['sha256']), `${what}: its picture`));
  return { picture, values: isObject(r['values']) ? r['values'] : {} };
}
export function renderedBackOf(evidence: string, reply: JsonObject | undefined, what: string): Image {
  const r = obj(reply, what);
  if (r['code'] === 'unsupported_platform' || r['code'] === 'gpu_unavailable') inconclusive(`${what} reports ${String(r['code'])}`);
  const first = arr(r['snapshots'], `${what}: snapshots (${show(r, 600)})`)[0];
  return decodePng(getEvidence(evidence, String(obj(first, `${what}: snapshots[0]`)['sha256']), `${what}: its picture`));
}
export function exportedFrames(reply: JsonObject | undefined, out: string, what: string): Image[] {
  const r = obj(reply, what);
  if (r['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(r['outcome'], `${what} is exported: ${show(r, 1200)}`).toBe('exported');
  const files = existsSync(out) ? readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort() : [];
  expect(files.length, `${what} writes its frames into its folder`).toBeGreaterThan(0);
  return files.map((f) => decodePng(readFileSync(join(out, f))));
}
export function rowOfVerdict(reply: JsonObject | undefined, requirement: string, what: string): AuditRow | null {
  const r = obj(reply, what);
  expect(typeof r['result'], `${what} is a verdict with a result: ${show(r, 1200)}`).toBe('string');
  return auditRow(r, requirement);
}
export function screenOf(bin: string, staged: JsonObject, out: string, t: number, scale: number, what: string): Buffer {
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify({ ...staged, out, t, scale })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const stdout = (r.stdout ?? '').trim();
  let reply: JsonValue;
  try { reply = JSON.parse(stdout.split('\n').pop() ?? '') as JsonValue; } catch { reply = stdout; }
  if (isObject(reply) && reply['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on a Mac; this is ${process.platform}`);
  const answer = obj(reply, `${what}: the answer of deep-show screen (stderr ${(r.stderr ?? '').slice(-800)})`);
  expect(answer['ok'], `${what}: deep-show screen draws the window: ${show(answer, 1200)}`).toBe(true);
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return readFileSync(out);
}

export function fixtureHolds(): void {
  const minimum = lookMinimum();
  const size = sizeOnFrame();
  const lesson = wrapAtColumns(SOURCE[1], COLUMNS);
  expect(BLOCKS.length, 'the fixture: the page holds 6 blocks, one for each line of its source').toBe(6);
  expect(SOURCE.every((line) => line.length > 0 && !/[\n\d]/.test(line) && /^[\x20-\x7e]+$/.test(line)), 'the fixture: each line of the source is printable ASCII with no digit, so it is its own NFC form and shows no number').toBe(true);
  expect(BLOCKS.map((b) => b.rows.length), 'the fixture: the lesson wraps to 3 rows and every other block sets on one').toEqual([1, 3, 1, 1, 1, 1]);
  expect(lesson.spare >= 2 && lesson.overshoot >= 2, `the fixture: each wrapped row of the lesson leaves ${lesson.spare} columns spare and the next word overshoots by ${lesson.overshoot}, 2 or more each, so the break doesn't hang on a rounding`).toBe(true);
  expect(TEXT_BOX.w, 'the fixture: the box wraps at 66 columns and a half of the mono face, 0.6 em a glyph').toBeCloseTo((COLUMNS + 0.5) * TYPE.advanceInEm * TYPE.size, 9);
  expect(TEXT_BOTTOM - TEXT_AT[1], 'the fixture: the 8 rows fit the text\'s box').toBeLessThanOrEqual(TEXT_BOX.h);
  expect([Math.round(LEAF.size[0] * LEAF.texelsPerMetre), Math.round(LEAF.size[1] * LEAF.texelsPerMetre)], 'the fixture: the page is 640 x 896 texels').toEqual([...TEXELS]);
  expect(sightAngleToLeaf(), 'the fixture: the line of sight to the page\'s middle meets the page at 35 degrees').toBeCloseTo(VIEW.angle, 9);
  expect(eyeToLeafCentre(), 'the fixture: the camera is 1.2 m from the page\'s middle').toBeCloseTo(VIEW.distance, 12);
  expect(FRAME, 'the fixture: the view is 1920 x 1080').toEqual([1920, 1080]);
  expect(minimum, 'the fixture: the look\'s minimum is its smallest text role, and nothing draws under 10 pt').toBeGreaterThanOrEqual(10);
  expect(TYPE.size, 'the fixture: the page sets its text at or above the look\'s minimum in its own texels').toBeGreaterThanOrEqual(minimum);
  expect(size.high, `the fixture: the text is at most ${size.widest.toFixed(2)} px on the frame by its width and ${size.tallest.toFixed(2)} px by its height, under the look's minimum ${minimum} px either way`).toBeLessThan(minimum);
  expect(holdNeeded(), `the fixture: the page's ${graphemesToRead()} graphemes need a hold the audited span covers`).toBeLessThan(AUDITED_SPAN - 1);
  const cam = { kind: 'perspective' as const, position: EYE, target: LEAF.centre, fov: VIEW.fov, size: FRAME };
  for (const corner of [[0, 0], [TEXELS[0], 0], [TEXELS[0], TEXELS[1]], [0, TEXELS[1]]] as Pt[]) {
    const mine = frameOfTexel(corner);
    const theirs = toScreen(cam, [LEAF.centre[0] - LEAF.size[0] / 2 + corner[0] / LEAF.texelsPerMetre, LEAF.centre[1], LEAF.centre[2] - LEAF.size[1] / 2 + corner[1] / LEAF.texelsPerMetre]);
    expect(Math.hypot(mine[0] - theirs.x, mine[1] - theirs.y), `the fixture: the page's corner ${xy(corner, 0)} projects where the pinhole of the base's suites puts it`).toBeLessThan(1e-9);
    const back = texelOfFrame(mine);
    expect(Math.hypot(back[0] - corner[0], back[1] - corner[1]), 'the fixture: a frame point goes back to its texel').toBeLessThan(1e-6);
  }
  const quad = leafCorners() as [number, number][];
  for (const b of BLOCKS) {
    const at = frameOfTexel(b.centre);
    expect(blockAtTexel(b.centre)?.id, `the fixture: the middle of ${b.id} lies in its own line boxes`).toBe(b.id);
    expect(texelsFromLineBoxEdge(b.centre), `the fixture: the middle of ${b.id} is clear of every edge of its line boxes`).toBeGreaterThanOrEqual(TYPE.line / 2 - 1e-9);
    expect(quadInside(quad, at[0], at[1]).inside && at[0] > SAFE + LENS_DEFAULTS.radius && at[1] > SAFE + LENS_DEFAULTS.radius && at[0] < FRAME[0] - SAFE - LENS_DEFAULTS.radius && at[1] < FRAME[1] - SAFE - LENS_DEFAULTS.radius,
      `the fixture: the middle of ${b.id} projects to ${xy(at)}, on the page and a lens's radius inside the safe area`).toBe(true);
  }
  expect(SAMPLES.length, 'the fixture: 20 sampled points along the line across the page').toBe(20);
  expect(SAMPLES.every((s, k) => k === 0 || s.at[1] > SAMPLES[k - 1]!.at[1]), 'the fixture: the samples run down the page in order').toBe(true);
  expect(SAMPLES.every((s) => texelsFromLineBoxEdge(s.texel) >= 3 - 1e-9), 'the fixture: every sample is 3 texels or more clear of each line box\'s edge').toBe(true);
  expect([...new Set(SAMPLES.map((s) => s.block))], 'the fixture: the samples start above the text, cross all 6 blocks in reading order and end below it').toEqual([null, ...BLOCK_IDS]);
  const [first, last] = [SAMPLES[0]!.at, SAMPLES[19]!.at];
  const offTheLine = SAMPLES.map((s) => Math.abs((s.at[0] - first[0]) * (last[1] - first[1]) - (s.at[1] - first[1]) * (last[0] - first[0])) / Math.hypot(last[0] - first[0], last[1] - first[1]));
  expect(Math.max(...offTheLine), 'the fixture: the samples lie on one straight line of the frame').toBeLessThan(1e-6);
  const fooled = SAMPLES.filter((s) => (blockAtTexel(frameLinearTexel(s.at))?.id ?? null) !== s.block).length;
  expect(fooled, 'the fixture: a card chosen by the pointer\'s share of the page\'s box on the frame, with no projection, is wrong at 10 or more of the samples').toBeGreaterThanOrEqual(10);
  const pointer = frameOfTexel([...LENS_PROBE.pointer]);
  expect(blockAtTexel([...LENS_PROBE.pointer])?.id, 'the fixture: the lens probe\'s pointer lies in the lesson\'s line boxes').toBe(BLOCK_IDS[1]);
  for (const source of [LENS_PROBE.ruleMiddle, LENS_PROBE.ruleNearEdge, LENS_PROBE.blankMargin]) {
    const shown = magnified(pointer, frameOfTexel([...source]), LENS_DEFAULTS.zoom);
    expect(Math.hypot(shown[0] - pointer[0], shown[1] - pointer[1]), `the fixture: the page's texel ${xy(source, 0)} shows inside the lens, 8 px or more inside its radius`).toBeLessThan(LENS_DEFAULTS.radius - 8);
  }
  expect(insideRule(LENS_PROBE.ruleMiddle) && insideRule(LENS_PROBE.ruleNearEdge) && !insideRule(LENS_PROBE.blankMargin), 'the fixture: two of the lens probe\'s sources lie on the margin rule and one on the blank paper beside it').toBe(true);
  expect(new WebAssembly.Module(tickerProgram() as BufferSource) instanceof WebAssembly.Module, 'the fixture: the logic program is a valid module').toBe(true);
}
const insideRule = (texel: readonly number[]): boolean => texel[0]! > RULE[0] + 3 && texel[0]! < RULE[0] + RULE[2] - 3 && texel[1]! > RULE[1] + 3 && texel[1]! < RULE[1] + RULE[3] - 3;
export const AUDITED_SPAN = 24;

export function judgesFailPlanted(): void {
  const minimum = lookMinimum();
  const lesson = BLOCKS[1]!;
  const at = frameOfTexel(lesson.centre);
  const lens: Lens = { item: ITEM, block: lesson.id, at, radius: 72, zoom: 2, card: { text: lesson.text, size: minimum, box: [at[0] + 96, at[1] - 60, 360, 96] } };
  const open: Seen = { lens, problem: null };
  const shut: Seen = { lens: null, problem: null };
  expect(openedFailures(open, lesson.id, at, 'planted'), 'the card judge passes the lesson\'s card over the pointer').toEqual([]);
  expect(openedFailures(open, BLOCK_IDS[2]!, at, 'planted').join(), 'the card judge fails another block\'s card, naming the block').toContain(BLOCK_IDS[2]);
  expect(openedFailures(shut, lesson.id, at, 'planted').join(), 'the card judge fails a block with no card').toContain('no card is open');
  expect(openedFailures(open, null, null, 'planted').join(), 'the card judge fails a card where no block is under the pointer').toContain('over no block');
  expect(openedFailures({ ...open, lens: { ...lens, at: [at[0] + 3, at[1]] } }, lesson.id, at, 'planted').join(), 'the card judge fails a lens 3 px off the pointer').toContain('not over the pointer');
  expect(openedFailures(lensRow({ snapshot: {} }), lesson.id, at, 'planted').join(), 'the card judge fails a reply with no lens member').toContain('no `lens` member');
  expect(readableFailures(lens, minimum, 'planted'), 'the readable judge passes a card at the look\'s minimum inside the safe area').toEqual([]);
  expect(readableFailures({ ...lens, card: { ...lens.card, size: minimum - 1 } }, minimum, 'planted').join(), 'the readable judge fails a card under the minimum').toContain('under the look\'s minimum');
  expect(readableFailures({ ...lens, card: { ...lens.card, box: [FRAME[0] - 200, 60, 360, 96] } }, minimum, 'planted').join(), 'the readable judge fails a card across the safe area\'s edge').toContain('leaves the safe area');
  expect(readableFailures({ ...lens, card: { ...lens.card, text: '' } }, minimum, 'planted').join(), 'the readable judge fails an empty card').toContain('shows no text');
  expect(besideFailures(lens, 'planted'), 'the beside judge passes a card clear of the disc').toEqual([]);
  expect(besideFailures({ ...lens, card: { ...lens.card, box: [at[0] - 40, at[1] - 40, 360, 96] } }, 'planted').join(), 'the beside judge fails a card over the lens').toContain('over the lens');
  expect(bytesFailures(lens, lesson, 'planted'), 'the bytes judge passes the block\'s own source').toEqual([]);
  expect(bytesFailures({ ...lens, card: { ...lens.card, text: SOURCE[0] } }, lesson, 'planted').join(), 'the bytes judge fails the page\'s first block shown for the lesson, naming the block').toContain(`the card of ${lesson.id} shows`);
  expect(bytesFailures({ ...lens, card: { ...lens.card, text: `${lesson.text} ` } }, lesson, 'planted').length, 'the bytes judge fails one byte more').toBe(1);
  expect(bytesFailures(null, lesson, 'planted').length, 'the bytes judge fails no card').toBe(1);
  const cardOf = (id: string): Seen => ({ lens: { ...lens, block: id }, problem: null });
  const walked = BLOCK_IDS.map((id) => ({ focus: id, seen: cardOf(id) }));
  expect(walkFailures(walked, BLOCK_IDS, 'Tab'), 'the walk judge passes the 6 blocks in reading order with the card on each').toEqual([]);
  expect(walkFailures(walked.map((s, k) => (k === 3 ? { focus: null, seen: shut } : s)), BLOCK_IDS, 'Tab').join(), 'the walk judge fails a stop the keyboard misses, naming the item').toContain(`the item ${ITEM}'s keyboard path misses it`);
  expect(walkFailures([...walked].reverse(), BLOCK_IDS, 'Tab').length, 'the walk judge fails the blocks out of reading order').toBeGreaterThan(0);
  expect(walkFailures(walked.map((s) => ({ ...s, seen: cardOf(BLOCK_IDS[0]!) })), BLOCK_IDS, 'Tab').length, 'the walk judge fails a card that stays on the first block').toBe(5);
  const frames = SAMPLES.map((s): Seen => (s.block ? { lens: { ...lens, block: s.block, at: s.at }, problem: null } : shut));
  expect(sampleFailures(frames, SAMPLES), 'the sample judge passes each sample\'s own block').toEqual([]);
  const late = SAMPLES.map((_, k): Seen => frames[Math.max(0, k - 1)]!);
  expect(sampleFailures(late, SAMPLES).length, 'the sample judge fails a card that follows the pointer one frame late').toBeGreaterThanOrEqual(7);
  const linear = SAMPLES.map((s): Seen => { const b = blockAtTexel(frameLinearTexel(s.at)); return b ? { lens: { ...lens, block: b.id, at: s.at }, problem: null } : shut; });
  expect(sampleFailures(linear, SAMPLES).join('\n'), 'the sample judge fails a card chosen by the pointer\'s place on the frame, naming the sample').toMatch(/sample \d+ of 20, the pointer at /);
  const size = sizeOnFrame();
  const issue = (ids: string[], more: JsonObject): JsonObject => ({ check: 'film.audit', code: 'planted', severity: 'error', ids, ...more });
  const row = (result: string, issues: JsonObject[], more: JsonObject = {}): AuditRow => auditRow({ requirements: [{ id: 'r', kind: 'film.audit', result, issues, ...more }] }, 'r')!;
  expect(unreadableFailures(row('FAIL', [issue([ITEM], { size: size.tallest })]), ITEM, size, minimum, 'planted'), 'the unreadable judge passes a FAIL naming the item and its size on the frame').toEqual([]);
  expect(unreadableFailures(row('FAIL', [issue([ITEM], { actual: { size: size.widest } })]), ITEM, size, minimum, 'planted'), 'the unreadable judge reads the size from the issue\'s actual').toEqual([]);
  expect(unreadableFailures(row('PASS', []), ITEM, size, minimum, 'planted').length, 'the unreadable judge fails a PASS').toBe(2);
  expect(unreadableFailures(row('FAIL', [issue(['desk'], { size: 5 })]), ITEM, size, minimum, 'planted').join(), 'the unreadable judge fails an error that names another item').toContain(`names the item ${ITEM}`);
  expect(unreadableFailures(row('FAIL', [issue([ITEM], { size: TYPE.size })]), ITEM, size, minimum, 'planted').join(), 'the unreadable judge fails the size in the page\'s own texels').toContain('gives its size as');
  expect(unreadableFailures(row('FAIL', [issue([ITEM], {})]), ITEM, size, minimum, 'planted').length, 'the unreadable judge fails an error with no size').toBe(1);
  const record = [{ item: ITEM, blocks: [...BLOCK_IDS] }];
  expect(throughLensFailures(row('PASS', [], { lens: record }), ITEM, BLOCK_IDS, 'planted'), 'the record judge passes a PASS that records the item and its 6 blocks').toEqual([]);
  expect(throughLensFailures(row('PASS', []), ITEM, BLOCK_IDS, 'planted').join(), 'the record judge fails a PASS with no record').toContain('nothing records the item');
  expect(throughLensFailures(row('PASS', [], { lens: [{ item: ITEM, blocks: BLOCK_IDS.slice(0, 5) }] }), ITEM, BLOCK_IDS, 'planted').length, 'the record judge fails a record of 5 blocks').toBe(1);
  expect(throughLensFailures(row('FAIL', [issue([ITEM], {})], { lens: record }), ITEM, BLOCK_IDS, 'planted').length, 'the record judge fails a FAIL').toBe(2);
  expect(cardsFailFailures(row('FAIL', [issue([BLOCK_IDS[2]!], {})]), ITEM, 'planted'), 'the cards judge passes a FAIL naming a block of the item').toEqual([]);
  expect(cardsFailFailures(row('PASS', []), ITEM, 'planted').length, 'the cards judge fails a PASS').toBe(2);
  const side = 128;
  const painted = (fills: readonly (readonly [Rgb, (x: number, y: number) => boolean])[]): Picture => {
    const rgba = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) rgba.set([...(fills.findLast(([, covers]) => covers(x, y))?.[0] ?? [240, 240, 236]), 255], (y * side + x) * 4);
    return { width: side, height: side, rgba };
  };
  const small: Lens = { ...lens, at: [30, 80], radius: 24, card: { ...lens.card, box: [60, 20, 60, 40] } };
  const cardGround: readonly [Rgb, (x: number, y: number) => boolean] = [[252, 252, 252], insideBox(small.card.box)];
  const cardInk: readonly [Rgb, (x: number, y: number) => boolean] = [[30, 30, 34], insideBox([70, 30, 40, 10])];
  const paper = painted([]);
  const carded = painted([cardGround, cardInk]);
  const lensed = painted([cardGround, cardInk, [[200, 60, 60], insideDisc(small.at, small.radius)]]);
  expect(sameFrameFailures(paper, painted([]), () => true, 'planted', 'its twin'), 'the frame judge passes equal frames').toEqual([]);
  expect(sameFrameFailures(paper, carded, () => true, 'planted', 'its twin').join(), 'the frame judge fails a frame with a card drawn in it, naming the first pixel').toContain('the first at (60, 20)');
  expect(sameFrameFailures(paper, carded, (x) => x < 60, 'planted', 'its twin'), 'the frame judge reads only the pixels it is asked').toEqual([]);
  expect(drawnFailures(paper, lensed, small, 'planted'), 'the drawn judge passes a card of text on a ground beside a lens').toEqual([]);
  expect(drawnFailures(paper, carded, small, 'planted').length, 'the drawn judge fails a card with no lens beside it').toBe(1);
  expect(drawnFailures(paper, paper, small, 'planted').length, 'the drawn judge fails a frame that draws nothing').toBe(3);
}

export function pageIsDrawnFailures(picture: Picture): string[] {
  const failures: string[] = [];
  const corners = leafCorners();
  const middle: Pt = [(corners[0]![0] + corners[2]![0]) / 2, (corners[0]![1] + corners[2]![1]) / 2];
  const paper = meanAround(picture, frameOfTexel([TEXELS[0] / 2, TEXELS[1] * 0.7]), 2);
  corners.forEach((from, k) => {
    const to = corners[(k + 1) % 4]!;
    const mid: Pt = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const inward = Math.hypot(middle[0] - mid[0], middle[1] - mid[1]);
    const step = (px: number): Pt => [mid[0] + ((middle[0] - mid[0]) * px) / inward, mid[1] + ((middle[1] - mid[1]) * px) / inward];
    const inside = meanAround(picture, step(8), 1);
    const outside = meanAround(picture, step(-5), 1);
    const side = ['far', 'right', 'near', 'left'][k]!;
    if (codesApart(inside, paper) > 40) failures.push(`8 px inside the page's ${side} edge the frame shows ${xy(inside, 0)}, not the paper's ${xy(paper, 0)}: the page isn't drawn where the camera and its pose put it`);
    if (codesApart(outside, paper) <= 40) failures.push(`5 px outside the page's ${side} edge the frame shows the paper's ${xy(paper, 0)}: the page isn't drawn where the camera and its pose put it`);
  });
  const rule = meanAround(picture, frameOfTexel([RULE[0] + RULE[2] / 2, RULE[1] + RULE[3] / 2]), 1);
  if (codesApart(rule, paper) <= 40) failures.push(`the margin rule, at ${xy(frameOfTexel([RULE[0] + RULE[2] / 2, RULE[1] + RULE[3] / 2]))} px, shows the paper's ${xy(paper, 0)}: the page's content isn't laid from its top left corner, y toward the camera`);
  const alongRow = (v: number, columns: number): number => {
    let sum = 0; let n = 0;
    for (let u = TEXT_AT[0] + 2; u < TEXT_AT[0] + columns * ADVANCE - 2; u += 2) { sum += brightness(pixel(picture, frameOfTexel([u, v]))); n++; }
    return sum / n;
  };
  const blank = alongRow(TEXT_BOTTOM + 1.5 * TYPE.line, 18);
  BLOCKS.forEach((b) => b.rows.forEach((row, r) => {
    const ink = alongRow(b.top + (r + 0.5) * TYPE.line, Math.min(row.length, 50));
    if (!(blank - ink >= 3)) failures.push(`row ${r + 1} of ${b.id} carries no ink where the page's layout puts it: its mean brightness is ${ink.toFixed(1)} against ${blank.toFixed(1)} on the blank paper under the text`);
  }));
  const under = alongRow(TEXT_BOTTOM + 0.5 * TYPE.line, 18);
  if (Math.abs(blank - under) > 3) failures.push(`the row under the question carries ink (${under.toFixed(1)} against ${blank.toFixed(1)}): the page sets more rows than the 8 its layout gives`);
  return failures;
}

export function lensMagnifiesFailures(before: Picture, live: Picture, lens: Lens, pointer: Pt): string[] {
  const failures: string[] = [];
  const sourceOf = (texel: readonly number[]): Pt => frameOfTexel([texel[0]!, texel[1]!]);
  const rule = meanAround(before, sourceOf(LENS_PROBE.ruleMiddle), 1);
  const blank = meanAround(before, sourceOf(LENS_PROBE.blankMargin), 1);
  if (codesApart(rule, blank) <= 40) return [`the frame before the pointer came shows the margin rule ${xy(rule, 0)} and the paper beside it ${xy(blank, 0)}, under 40 codes apart: the fixture's page isn't drawn as laid out`];
  for (const [name, texel, want] of [['the margin rule\'s middle', LENS_PROBE.ruleMiddle, rule], ['the margin rule near its edge', LENS_PROBE.ruleNearEdge, rule], ['the blank paper beside the rule', LENS_PROBE.blankMargin, blank]] as const) {
    const source = sourceOf(texel);
    const shownAt = magnified(pointer, source, lens.zoom);
    const offset = Math.hypot(shownAt[0] - pointer[0], shownAt[1] - pointer[1]);
    const there = meanAround(live, shownAt, 1);
    const was = meanAround(before, shownAt, 1);
    if (codesApart(was, want) <= 40) failures.push(`the fixture: ${name} and the frame ${offset.toFixed(1)} px from the pointer show one color before the lens, so the probe proves nothing`);
    if (codesApart(there, want) > 24) {
      failures.push(`${offset.toFixed(1)} px from the pointer, at ${xy(shownAt)}, the lens shows ${xy(there, 0)}, not ${name} ${xy(want, 0)}, which lies ${(offset / lens.zoom).toFixed(1)} px from the pointer: the frame under the lens isn't magnified by ${lens.zoom}`);
    }
  }
  const reach = LENS_PROBE.untouchedAt * lens.radius;
  const clear = ([[reach, 0], [-reach, 0], [0, reach], [0, -reach]] as Pt[]).map((d): Pt => [pointer[0] + d[0], pointer[1] + d[1]]).filter((p) => pxFromBox(p, lens.card.box) > 24);
  if (clear.length < 2) failures.push(`the card of ${lens.block} covers 3 of the 4 points ${reach} px from the pointer, so the lens's extent can't be read`);
  for (const p of clear) {
    const d = differing(before, live, insideDisc(p, 3), 2);
    if (d.count) failures.push(`${reach} px from the pointer, at ${xy(p)}, the frame changed by up to ${d.worst} codes: the lens reaches past ${LENS_PROBE.untouchedAt} times its ${lens.radius} px radius`);
  }
  return failures;
}

export const outsideTheProbeStrip = (_x: number, y: number): boolean => y < PROBE_STRIP_TOP;
export function blockSlotsShowingTheProbe(picture: Picture): number[] {
  const accent = roleOfTheLook('accent');
  return BLOCKS.map((b) => b.n).filter((n) => codesApart(meanAround(picture, probeSlot(n), 1), accent) <= 24);
}
export function probeIsDrawnSomewhere(picture: Picture): boolean {
  const accent = roleOfTheLook('accent');
  for (let x = 0; x < FRAME[0] - PROBE.side; x++) if (codesApart(meanAround(picture, [x + PROBE.side / 2, PROBE.y + PROBE.side / 2], 1), accent) <= 24) return true;
  return false;
}
export const whereTheLensWas = (lens: Lens) => (x: number, y: number): boolean => insideDisc(lens.at, lens.radius)(x, y) || insideBox(lens.card.box)(x, y);

export function deskLookForTheGpuLayer(): JsonObject {
  const palette: JsonObject = { ...(PLAIN_LOOK['palette'] as JsonObject), lagoon: '#1aa3c8' };
  const roles: JsonObject = { ...(PLAIN_LOOK['roles'] as JsonObject), ground: 'stone', accent: 'lagoon' };
  return { ...PLAIN_LOOK, id: 'look-1184-desk', description: 'The plain physical look for the reading lens on a desk.', palette, roles };
}

export const load = (): number => loadavg()[0]!;
interface Bench { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject; validateBudgets: (current: unknown, base: unknown) => unknown }
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const b = await bench();
  return b.judgeLimit({ limit, runs, fingerprint: b.fingerprint(), loads });
}
export async function whyNoTimingCountsHere(): Promise<string> {
  const now = load();
  const verdict = await judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return verdict['status'] === 'PASS' ? '' : String(verdict['reason'] ?? verdict['status']);
}
export async function validateBudgets(current: JsonObject, base: JsonObject): Promise<void> {
  (await bench()).validateBudgets(current, base);
}
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
export const REFERENCE_PANEL: Box = [0, 0, 1504, 846];
export const REFERENCE_PANEL_SIZE: Pt = [REFERENCE_PANEL[2], REFERENCE_PANEL[3]];
export function releaseGpuLayer(): string {
  const rustup = '/opt/homebrew/opt/rustup/bin';
  const args = ['build', '--locked', '--release', '--bin', 'deep-gpu'];
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1', PATH: `${rustup}:${process.env['PATH'] ?? ''}` };
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (built.error && (built.error as NodeJS.ErrnoException).code === 'ENOENT') throw Error(`BLOCKED: cargo isn't on this machine (looked on PATH and in ${rustup}); this is not a pass`);
  expect(built.status, `the release deep-gpu builds: cargo ${args.join(' ')}: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  return join(target, 'release', 'deep-gpu');
}
