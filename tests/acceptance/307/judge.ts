import type { JsonObject, JsonValue } from './fixtures.ts';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, n = 300): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const short = (hash: string | null): string => (hash === null ? 'no pixel hash' : hash.slice(0, 12));

export interface References { empty: string | null; frames: Record<number, string | null> }
export function referenceProblems(r: References, wanted: number): string[] {
  const out: string[] = [];
  if (r.empty === null) out.push('the frame with no item in it reports no pixel hash');
  const seen = new Map<string, number>();
  for (const [frame, hash] of Object.entries(r.frames)) {
    if (hash === null) { out.push(`the sequence item at frame ${frame} reports no pixel hash`); continue; }
    if (hash === r.empty) out.push(`the sequence item at frame ${frame} draws the empty frame: the item isn't drawn`);
    const twin = seen.get(hash);
    if (twin !== undefined) out.push(`the sequence item draws the same pixels at frames ${twin} and ${frame}: the reference can't tell them apart`);
    seen.set(hash, Number(frame));
  }
  if (!(wanted in r.frames)) out.push(`the references hold no frame ${wanted}`);
  return out;
}

export interface ElementReading { element: string; when: string; drawn: string | null; wanted: number; references: References }
export function elementProblems(e: ElementReading): string[] {
  const want = e.references.frames[e.wanted] ?? null;
  if (e.drawn === null) return [`${e.element} ${e.when}: the frame reports no pixel hash`];
  if (want !== null && e.drawn === want) return [];
  if (e.drawn === e.references.empty) return [`${e.element} ${e.when} isn't drawn: the frame is the empty frame's, not frame ${e.wanted} of its sequence (${short(want)})`];
  const other = Object.entries(e.references.frames).find(([, hash]) => hash === e.drawn);
  if (other) return [`${e.element} ${e.when} draws frame ${other[0]} of its sequence, not frame ${e.wanted}`];
  return [`${e.element} ${e.when} draws ${short(e.drawn)}, not the sequence item's frame ${e.wanted} (${short(want)})`];
}

export function seekProblems(what: string, sought: string | null, played: string | null): string[] {
  if (sought === null || played === null) return [`${what}: a frame reports no pixel hash (sought ${short(sought)}, played ${short(played)})`];
  return sought === played ? [] : [`${what}: seeking draws ${short(sought)}, playing drew ${short(played)}`];
}

export function movingProblems(what: string, hashes: (string | null)[]): string[] {
  const out: string[] = [];
  hashes.forEach((hash, k) => {
    if (hash === null) out.push(`${what}: frame ${k} of the run reports no pixel hash`);
    else if (k > 0 && hash === hashes[k - 1]) out.push(`${what}: frame ${k} of the run draws the pixels of the frame before it (${short(hash)}): nothing cycles`);
  });
  return out;
}

export interface Draw { of: string; mesh: string; material: string; instances: number }
export function drawsOf(rows: JsonValue | undefined): Draw[] | string {
  if (!Array.isArray(rows)) return `the frame reports no draws (counts): ${text(rows)}`;
  return rows.filter(isObject).map((r) => ({ of: String(r['of']), mesh: String(r['mesh']), material: String(r['material']), instances: Number(r['instances']) }));
}
export function drawProblems(rows: JsonValue | undefined, instancer: string, least: number, most: number): string[] {
  const draws = drawsOf(rows);
  if (typeof draws === 'string') return [draws];
  const mine = draws.filter((d) => d.of === instancer);
  if (mine.length >= least && mine.length <= most) return [];
  const wanted = least === most ? `${most}, one instanced draw a sequence` : `${least} to ${most}`;
  return [`${instancer} draws its elements in ${mine.length} draws, not ${wanted}: ${text(mine.slice(0, 6), 600)}`];
}

export function elementListProblems(rows: JsonValue | undefined, instancer: string, slots: number, gen: number): string[] {
  if (!Array.isArray(rows)) return [`items/${instancer}/elements is no list: ${text(rows)}`];
  const out: string[] = [];
  if (rows.length !== slots) out.push(`${instancer} holds ${rows.length} elements, not ${slots}`);
  const wrong = rows.findIndex((r, i) => !isObject(r) || r['id'] !== `${instancer}#${i}.${gen}` || r['slot'] !== i);
  if (wrong >= 0) out.push(`${instancer}'s element ${wrong} is ${text(rows[wrong])}, not ${instancer}#${wrong}.${gen} in slot ${wrong}`);
  return out;
}

export interface Hiding { element: string; neighbour: string; before: { element: string | null; neighbour: string | null }; after: { element: string | null; neighbour: string | null }; step: number }
export function hidingProblems(h: Hiding): string[] {
  const out: string[] = [];
  const saw = (id: string | null): string => id ?? 'nothing';
  if (h.before.element !== h.element) out.push(`step ${h.step - 1}: ${h.element}'s place draws ${saw(h.before.element)}, not ${h.element}`);
  if (h.before.neighbour !== h.neighbour) out.push(`step ${h.step - 1}: ${h.neighbour}'s place draws ${saw(h.before.neighbour)}, not ${h.neighbour}`);
  if (h.after.element !== null) out.push(`step ${h.step}: ${h.element} isn't hidden: its place draws ${saw(h.after.element)}`);
  if (h.after.neighbour !== h.neighbour) out.push(`step ${h.step}: ${h.neighbour}'s place draws ${saw(h.after.neighbour)}: the step hid more than ${h.element}`);
  return out;
}

export interface RangeWant { set: string; slot: number; step: number }
const namesPhase = (issue: JsonObject): boolean =>
  /(^|\.)phase$/.test(String(issue['column'] ?? '')) || /\/cycle\/phase(\/|$)/.test(String(issue['path'] ?? ''));
const namesSet = (issue: JsonObject, set: string): boolean =>
  issue['set'] === set || issue['reader'] === set || (Array.isArray(issue['ids']) && issue['ids'].includes(set));
export const rangeIssues = (issues: JsonValue | undefined): JsonObject[] =>
  (Array.isArray(issues) ? issues.filter(isObject).filter((i) => i['code'] === 'column.out_of_range') : []);
export function raisedProblems(issues: JsonValue | undefined, want: RangeWant, when: string): string[] {
  const raised = rangeIssues(issues);
  const out: string[] = [];
  const hit = raised.filter((i) => namesSet(i, want.set) && namesPhase(i) && (i['row'] === want.slot || i['slot'] === want.slot) && i['step'] === want.step);
  if (hit.length !== 1) out.push(`${when}: ${hit.length} column.out_of_range issues name the set ${want.set}, its phase column, slot ${want.slot} and step ${want.step}; raised: ${text(raised, 900)}`);
  const more = raised.filter((i) => !hit.includes(i));
  if (more.length) out.push(`${when}: ${more.length} more column.out_of_range issues are raised, though no other value leaves its range: ${text(more.slice(0, 3), 900)}`);
  return out;
}
export function quietProblems(issues: JsonValue | undefined, when: string): string[] {
  const raised = rangeIssues(issues);
  return raised.length ? [`${when}: column.out_of_range is raised though every value is in range: ${text(raised.slice(0, 3), 900)}`] : [];
}

export interface FieldRow { name: JsonValue | undefined; forms: JsonValue | undefined; default: JsonValue | undefined }
export function kindsProblems(rows: FieldRow[]): string[] {
  if (!rows.some((r) => r.name === 'cycle')) return [`deep_kinds lists no field named cycle: ${text(rows.map((r) => r.name))}`];
  const out: string[] = [];
  const forms = rows.flatMap((r) => (Array.isArray(r.forms) ? r.forms.map(String) : [])).join(' | ');
  const named = `${rows.map((r) => String(r.name)).join(' ')} ${forms}`;
  for (const word of ['phase', 'rate', 'hashed']) if (!new RegExp(`(^|[^a-z_])${word}([^a-z_]|$)`).test(named)) out.push(`the listing doesn't name ${word}: ${text(named, 600)}`);
  const defaults = rows.map((r) => text(r.default)).join(' ');
  const tight = forms.replace(/\s+/g, '');
  if (!/hashed/.test(defaults) && !/=hashed/.test(tight)) out.push(`the listing gives no default hashed for phase: forms ${text(forms, 600)}, defaults ${defaults}`);
  if (!/\[1,1\]/.test(defaults) && !/=\[1,1\]/.test(tight)) out.push(`the listing gives no default [1, 1] for rate: forms ${text(forms, 600)}, defaults ${defaults}`);
  return out;
}

export interface StillFrame { frame: number; encoded: JsonValue | undefined; meshes_built: JsonValue | undefined; instances_written: JsonValue | undefined; element_uploads: JsonValue | undefined }
export function stillProblems(frames: StillFrame[]): string[] {
  const out: string[] = [];
  for (const f of frames.slice(1)) {
    const at = `frame ${f.frame}`;
    for (const key of ['meshes_built', 'instances_written'] as const) {
      if (typeof f[key] !== 'number') out.push(`${at} reports no ${key} (counts): ${text(f[key])}`);
      else if (f[key] !== 0) out.push(`${at}: ${key} is ${f[key]} while nothing changes`);
    }
    if (!isObject(f.element_uploads)) out.push(`${at} reports no element_uploads (counts): ${text(f.element_uploads)}`);
    else {
      const sent = Object.entries(f.element_uploads).filter(([, ids]) => Array.isArray(ids) && ids.length > 0);
      if (sent.length) out.push(`${at} uploads ${sent.map(([id, ids]) => `${(ids as JsonValue[]).length} elements of ${id}`).join(', ')} while nothing changes`);
    }
    if (!Array.isArray(f.encoded)) out.push(`${at} reports no encoded batches (counts): ${text(f.encoded)}`);
    else if (f.encoded.length) out.push(`${at} encodes ${f.encoded.length} batches while nothing changes: ${text(f.encoded, 200)}`);
  }
  if (frames.length < 2) out.push(`the still scene drew ${frames.length} frames, not one and the frames after it`);
  return out;
}

export interface Taste { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; why: string }
export function tasteOf(call: JsonValue | undefined, hashes: Record<string, string>, criterion: string, issue: number): Taste {
  if (call === undefined) return { status: 'INCONCLUSIVE', why: 'no taste call is recorded' };
  if (!isObject(call)) return { status: 'FAIL', why: 'TASTE.json is not an object' };
  if (call['issue'] !== issue || call['criterion'] !== criterion) return { status: 'FAIL', why: `TASTE.json is for ${text(call['issue'])} ${text(call['criterion'])}, not ${issue} ${criterion}` };
  if (call['verdict'] !== 'looks_right' && call['verdict'] !== 'looks_wrong') return { status: 'FAIL', why: `TASTE.json's verdict is ${text(call['verdict'])}, not looks_right or looks_wrong` };
  if (typeof call['who'] !== 'string' || call['who'].trim() === '') return { status: 'FAIL', why: 'TASTE.json names no one who made the call' };
  const when = call['when'];
  if (typeof when !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) || Number.isNaN(Date.parse(when))) return { status: 'FAIL', why: `TASTE.json's when is ${text(when)}, not an ISO 8601 time` };
  const shots = call['screenshots'];
  if (!isObject(shots)) return { status: 'FAIL', why: 'TASTE.json holds no screenshots by name' };
  const names = Object.keys(hashes).sort();
  if (JSON.stringify(Object.keys(shots).sort()) !== JSON.stringify(names)) return { status: 'FAIL', why: `TASTE.json names ${Object.keys(shots).sort().join(', ')}, not ${names.join(', ')}` };
  const other = names.filter((n) => shots[n] !== hashes[n]);
  if (other.length) return { status: 'INCONCLUSIVE', why: `the recorded call (${call['who']}, ${when}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${text(shots[n])}, drawn ${hashes[n]}`).join('; ')}` };
  if (call['verdict'] === 'looks_wrong') return { status: 'FAIL', why: `the taste call (${call['who']}, ${when}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}` };
  return { status: 'PASS', why: `taste call recorded by ${call['who']} at ${when}: looks right` };
}

export function budgetRecordProblems(budgets: JsonValue | undefined, criterion: string, file: string): string[] {
  const tasks = isObject(budgets) && Array.isArray(budgets['tasks']) ? budgets['tasks'].filter(isObject) : null;
  if (tasks === null) return ['benchmarks/budgets.json holds no tasks'];
  const mine = tasks.filter((t) => Array.isArray(t['criteria']) && t['criteria'].includes(criterion));
  if (mine.length === 0) return [`benchmarks/budgets.json has no task whose criteria name ${criterion}, so no budget window compares this budget with the merge base`];
  const out: string[] = [];
  for (const t of mine) if (!Array.isArray(t['command']) || !t['command'].map(String).includes(file)) out.push(`budgets.json task ${text(t['id'])} names ${criterion} and doesn't run ${file}: ${text(t['command'])}`);
  return out;
}

export const median = (values: number[]): number => { const s = [...values].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
export function timedProblems(frames: { frame: number; gpu_ms: JsonValue | undefined }[], wanted: number): string[] {
  const out: string[] = [];
  if (frames.length !== wanted) out.push(`the timed run drew ${frames.length} frames, not ${wanted}`);
  for (const f of frames) if (!(typeof f.gpu_ms === 'number' && Number.isFinite(f.gpu_ms) && f.gpu_ms > 0)) out.push(`frame ${f.frame} reports no frame GPU time above 0 (gpu_ms): ${text(f.gpu_ms)}`);
  return out.slice(0, 8);
}
