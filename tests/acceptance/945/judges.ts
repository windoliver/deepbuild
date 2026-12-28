export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

export const LINE_LIMIT = 200;
export const PLANTED_LINES = 260;
export const SEEK_STEPS = [150, 300, 600] as const;
export const LADDER_NAME = /^([a-z][a-z0-9]*)_([0-9]{2})_([a-z0-9]+(?:_[a-z0-9]+)*)$/;
export const FIRST_MODULES = ['logic', 'marks2d'] as const;
export const FIRST_NUMBERS = [1, 2, 3, 4, 5, 6] as const;
export const PART_MODULES: Record<string, number> = {
  input: 1072, scene3d: 1077, physics: 1075, media: 1073, net: 1074, voxels: 1080, skin: 1078, effects: 1071, text: 1079, motion: 1977, data: 1978, cells: 1979,
};
export const LEFT_OUT_MODULES = ['graph', 'vector', 'record', 'sheet'] as const;
export const OWN_BOT_FORMS_REFUSED = ['logic', 'model'] as const;
export const RUN_PARTS = ['seek', 'golden', 'bot', 'logic.determinism', 'cross_machine', 'web'] as const;
export type RunPart = (typeof RUN_PARTS)[number];

export interface LadderName { name: string; module: string; number: number; idea: string }

export function ladderName(name: JsonValue | undefined): LadderName | null {
  if (typeof name !== 'string') return null;
  const m = LADDER_NAME.exec(name);
  return m ? { name, module: m[1]!, number: Number(m[2]), idea: m[3]! } : null;
}

export function canonicalTextProblems(file: string, bytes: Buffer): string[] {
  const problems: string[] = [];
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) problems.push(`${file}: its stored bytes are not UTF-8`);
  if (text.startsWith('\uFEFF')) problems.push(`${file}: it starts with a byte-order mark`);
  if (text.length === 0) problems.push(`${file}: it is empty`);
  if (text.includes('\r')) problems.push(`${file}: a line ends with CR`);
  if (text.length > 0 && !text.endsWith('\n')) problems.push(`${file}: its last line has no LF`);
  if (text.endsWith('\n\n')) problems.push(`${file}: it ends with a blank line`);
  const lines = text.split('\n');
  const trailing = lines.findIndex((line) => /[ \t]$/.test(line));
  if (trailing >= 0) problems.push(`${file}: line ${trailing + 1} ends with a blank or a tab`);
  return problems;
}

export const lineCount = (text: string): number => text.split('\n').length - 1;

export const linesTogether = (document: string, source: string | null): number => lineCount(document) + (source === null ? 0 : lineCount(source));

export function gradeOf(used: number): 1 | 2 | 3 | 4 {
  if (used <= 3) return 1;
  if (used <= 6) return 2;
  if (used <= 10) return 3;
  return 4;
}

export interface WasmImport { module: string; name: string }

export function wasmImports(bytes: Buffer): WasmImport[] {
  if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x0061736d) throw Error('the program is not a WebAssembly module');
  let at = 8;
  const leb = (): number => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = bytes[at++];
      if (byte === undefined) throw Error('the WebAssembly module ends inside a number');
      value += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) return value;
    }
  };
  const text = (): string => { const n = leb(); const s = bytes.subarray(at, at + n).toString('utf8'); at += n; return s; };
  const limits = (): void => { const flags = leb(); leb(); if (flags & 1) leb(); };
  const imports: WasmImport[] = [];
  while (at < bytes.length) {
    const id = bytes[at++]!;
    const size = leb();
    const end = at + size;
    if (id === 2) {
      const count = leb();
      for (let k = 0; k < count; k++) {
        const module = text();
        const name = text();
        const kind = bytes[at++];
        if (kind === 0) leb();
        else if (kind === 1) { at++; limits(); }
        else if (kind === 2) limits();
        else if (kind === 3) at += 2;
        else if (kind === 4) { at++; leb(); }
        else throw Error(`the WebAssembly module imports a kind this reader does not know (${String(kind)})`);
        imports.push({ module, name });
      }
    }
    at = end;
  }
  return imports;
}

export type Interfaces = ReadonlyMap<string, ReadonlySet<string>>;

export interface Uses { kinds: string[]; exports: string[] }

export function usesOf(document: JsonObject, programs: readonly Buffer[], interfaces: Interfaces): Uses {
  const items = isObject(document['items']) ? Object.values(document['items']).filter(isObject) : [];
  const kinds = new Set(items.map((item) => item['kind']).filter((kind): kind is string => typeof kind === 'string'));
  const exports = new Set<string>();
  for (const program of programs) {
    for (const { module, name } of wasmImports(program)) {
      const iface = module.startsWith('lib:') ? module.slice(4) : '';
      if (interfaces.get(iface)?.has(name)) exports.add(`${iface}.${name}`);
    }
  }
  return { kinds: [...kinds].sort(), exports: [...exports].sort() };
}

export const usedCount = (uses: Uses): number => uses.kinds.length + uses.exports.length;

export interface Listed { name: string; grade: JsonValue | undefined; lines: JsonValue | undefined; hash: JsonValue | undefined }
export interface Stored { name: string; hash: string; lines: number; uses: Uses }

export function gradeFailures(listed: readonly Listed[], stored: readonly Stored[]): string[] {
  const failures: string[] = [];
  for (const example of stored) {
    const row = listed.find((r) => r.name === example.name);
    if (!row) { failures.push(`${example.name}: not listed`); continue; }
    const used = usedCount(example.uses);
    const grade = gradeOf(used);
    if (row.grade !== grade) failures.push(`${example.name}: listed with grade ${JSON.stringify(row.grade ?? null)}, yet it uses ${used} distinct kinds and library exports (${[...example.uses.kinds, ...example.uses.exports].join(', ')}), which is grade ${grade}`);
  }
  return failures;
}

export function lineFailures(listed: readonly Listed[], stored: readonly Stored[]): string[] {
  const failures: string[] = [];
  for (const example of stored) {
    const row = listed.find((r) => r.name === example.name);
    if (!row) { failures.push(`${example.name}: not listed`); continue; }
    if (example.lines > LINE_LIMIT) failures.push(`${example.name}: its document and logic source hold ${example.lines} lines, over ${LINE_LIMIT}`);
    if (row.lines !== example.lines) failures.push(`${example.name}: listed with ${JSON.stringify(row.lines ?? null)} lines, yet its stored bytes hold ${example.lines}`);
    if (row.hash !== example.hash) failures.push(`${example.name}: listed with hash ${JSON.stringify(row.hash ?? null)}, yet its document's bytes hash to ${example.hash}`);
  }
  return failures;
}

export function orderFailures(names: readonly string[]): string[] {
  const failures: string[] = [];
  const closed = new Set<string>();
  let last: LadderName | null = null;
  for (const name of names) {
    const parsed = ladderName(name);
    if (!parsed) { failures.push(`${name}: not named <module>_<number>_<idea>`); continue; }
    if (last && last.module !== parsed.module) closed.add(last.module);
    if (closed.has(parsed.module)) failures.push(`${name}: listed apart from the other examples of ${parsed.module}`);
    else if (last && last.module === parsed.module && parsed.number <= last.number) failures.push(`${name}: listed after ${last.name}, out of number order`);
    last = parsed;
  }
  return failures;
}

export function firstTwelveFailures(names: readonly string[]): string[] {
  const failures: string[] = [];
  const parsed = names.map(ladderName).filter((n): n is LadderName => n !== null);
  if (parsed.length < 12) failures.push(`the ladder holds ${parsed.length} examples, fewer than 12`);
  for (const module of FIRST_MODULES) {
    const numbers = parsed.filter((n) => n.module === module).map((n) => n.number);
    if (numbers.length < 6) failures.push(`the ladder holds ${numbers.length} examples in ${module}, fewer than 6`);
    for (const number of FIRST_NUMBERS) {
      const count = numbers.filter((n) => n === number).length;
      if (count !== 1) failures.push(`the ladder holds ${count} examples named ${module}_${String(number).padStart(2, '0')}_<idea>, not one`);
    }
  }
  return failures;
}

export function smallestOf(users: readonly { name: string; lines: number }[]): string[] {
  const ranked = users.map((u) => ({ ...u, number: ladderName(u.name)?.number ?? Number.MAX_SAFE_INTEGER }));
  const lines = Math.min(...ranked.map((u) => u.lines));
  const fewest = ranked.filter((u) => u.lines === lines);
  const number = Math.min(...fewest.map((u) => u.number));
  return fewest.filter((u) => u.number === number).map((u) => u.name).sort();
}

export interface CoverageEntry { entry: string; examples: JsonValue | undefined; smallest: JsonValue | undefined }

export type Verdict = 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE' | 'INVALID';

export interface RunRead {
  example: string; moduleSet: string; played: number;
  parts: Record<RunPart, JsonValue | undefined>;
}
export interface RowRead { name: string; hash: string; steps: number; status: JsonValue | undefined; verdict: JsonValue | undefined; reason: JsonValue | undefined; played: JsonValue | undefined }

export function verifiedFailures(rows: readonly RowRead[], runs: readonly RunRead[], moduleSet: string): string[] {
  const failures: string[] = [];
  for (const row of rows) {
    const run = [...runs].reverse().find((r) => r.example === row.hash && r.moduleSet === moduleSet);
    const said = `listed ${JSON.stringify(row.status ?? null)} with verdict ${JSON.stringify(row.verdict ?? null)} and reason ${JSON.stringify(row.reason ?? null)}`;
    if (!run) {
      if (row.status !== 'not_run' || row.verdict !== 'INCONCLUSIVE') failures.push(`${row.name}: no run on this digest, ${said}, not not_run and INCONCLUSIVE`);
      continue;
    }
    if (run.played < row.steps) {
      const count = `${run.played} of ${row.steps} steps`;
      if (row.status === 'verified') failures.push(`${row.name}: listed verified, yet its last run played ${count}`);
      else if (row.status !== 'unverified' || row.verdict !== 'INCONCLUSIVE') failures.push(`${row.name}: its last run played ${count}, ${said}, not unverified and INCONCLUSIVE`);
      if (typeof row.reason !== 'string' || !row.reason.includes(count)) failures.push(`${row.name}: its last run played ${count}, yet its reason reads ${JSON.stringify(row.reason ?? null)}`);
      if (row.played !== run.played) failures.push(`${row.name}: listed with ${JSON.stringify(row.played ?? null)} steps played, not ${run.played}`);
      continue;
    }
    const open = RUN_PARTS.filter((part) => run.parts[part] !== 'PASS');
    if (!open.length) {
      if (row.status !== 'verified' || row.verdict !== 'PASS') failures.push(`${row.name}: its last run played ${run.played} of ${row.steps} steps and passed every part, ${said}, not verified`);
      continue;
    }
    const first = open[0]!;
    if (row.status === 'verified' || row.verdict === 'PASS') failures.push(`${row.name}: listed verified, yet its last run's ${open.map((p) => `${p} reads ${JSON.stringify(run.parts[p] ?? null)}`).join(' and ')}`);
    else if (row.status !== 'unverified') failures.push(`${row.name}: its last run's ${first} reads ${JSON.stringify(run.parts[first] ?? null)}, ${said}, not unverified`);
    if (typeof row.reason !== 'string' || !open.some((part) => (row.reason as string).includes(part))) failures.push(`${row.name}: its last run's ${first} reads ${JSON.stringify(run.parts[first] ?? null)}, yet its reason reads ${JSON.stringify(row.reason ?? null)}`);
  }
  return failures;
}

export function firstDifference(app: readonly (string | null | undefined)[], other: readonly (string | null | undefined)[]): number | null {
  for (let k = 0; k < app.length; k++) if (app[k] !== other[k]) return k;
  return null;
}

export function nonZero(value: JsonValue | undefined): boolean {
  if (Array.isArray(value)) return value.some(nonZero);
  return value === true || (typeof value === 'number' && value !== 0);
}

export interface SeekSide { to: number; at: number | null; deepHash: Readonly<Record<string, string>> }
export type Checkpoints = Readonly<Record<string, ReadonlyMap<number, string>>>;

export function seekFailures(name: string, items: readonly string[], play: Checkpoints, seeks: readonly SeekSide[], whose: string): string[] {
  const failures: string[] = [];
  for (const step of SEEK_STEPS) {
    const seek = seeks.find((s) => s.to === step);
    if (!seek) { failures.push(`${name}: ${whose} holds no seek to step ${step}`); continue; }
    if (seek.at === null || seek.at < step) { failures.push(`${name}: ${whose}'s seek to step ${step} reaches no checkpoint at or after it (${String(seek.at)})`); continue; }
    for (const item of items) {
      const [played, start, sought] = [play[item]?.get(seek.at), play[item]?.get(0), seek.deepHash[item]];
      if (played === undefined || start === undefined) failures.push(`${name}: the play holds no full-state hash of ${item} at step ${seek.at} or at step 0, so the seek to step ${step} is compared with nothing`);
      else if (played === start) failures.push(`${name}: the play left ${item}'s full state at step ${seek.at} as it was at step 0, so the seek to step ${step} proves nothing`);
      else if (sought !== played) failures.push(`${name}: ${whose}'s seek to step ${step} reaches ${item}'s full-state hash ${String(sought)} at step ${seek.at}, where play reaches ${played}`);
    }
  }
  return failures;
}

export interface GoldenSide { step: JsonValue | undefined; deepHash: Readonly<Record<string, JsonValue | undefined>>; frame: JsonValue | undefined }

export function goldenFailures(name: string, items: readonly string[], stored: GoldenSide, play: Checkpoints, ran: GoldenSide): string[] {
  const failures: string[] = [];
  if (typeof stored.step !== 'number') return [`${name}: its golden declares no step`];
  if (ran.step !== stored.step) failures.push(`${name}: its run took its golden at step ${JSON.stringify(ran.step ?? null)}, not at its golden step ${stored.step}`);
  for (const item of items) {
    const [played, start] = [play[item]?.get(stored.step), play[item]?.get(0)];
    if (played === undefined) { failures.push(`${name}: its golden step ${stored.step} is no checkpoint step of ${item}, so the app answers no full-state hash there`); continue; }
    if (played === start) failures.push(`${name}: the play left ${item}'s full state at its golden step ${stored.step} as it was at step 0, so its golden holds nothing a run reached`);
    if (stored.deepHash[item] !== played) failures.push(`${name}: its golden's deep hash of ${item} at step ${stored.step} is ${JSON.stringify(stored.deepHash[item] ?? null)}, where play reaches ${played}`);
    if (ran.deepHash[item] !== played) failures.push(`${name}: its run reports ${item}'s deep hash at step ${stored.step} as ${JSON.stringify(ran.deepHash[item] ?? null)}, where play reaches ${played}`);
  }
  if (typeof stored.frame !== 'string' || ran.frame !== stored.frame) failures.push(`${name}: its run's object-ID frame at step ${stored.step} hashes to ${JSON.stringify(ran.frame ?? null)}, and its golden's to ${JSON.stringify(stored.frame ?? null)}`);
  return failures;
}

export interface BotSide { steps: number; withBot: number | null; withoutBot: number | null; writers: readonly JsonValue[]; goal: JsonValue | undefined; ranGoal: JsonValue | undefined; ranStep: JsonValue | undefined }

export function botFailures(name: string, side: BotSide): string[] {
  const failures: string[] = [];
  if (side.writers.length === 0) failures.push(`${name}: its bot's run recorded no entry`);
  const others = side.writers.filter((writer) => writer !== 'bot');
  if (others.length) failures.push(`${name}: ${others.length} of its recorded entries were written by ${JSON.stringify([...new Set(others)])}, not by its bot`);
  if (side.withoutBot !== null) failures.push(`${name}: a run without its bot reaches its end state at step ${side.withoutBot}, so reaching it shows nothing of the bot`);
  if (side.withBot === null || side.withBot >= side.steps) failures.push(`${name}: its bot's recorded track doesn't reach its end state within its ${side.steps} steps (first reached at ${String(side.withBot)})`);
  if (side.ranGoal !== side.goal) failures.push(`${name}: its run names the goal ${JSON.stringify(side.ranGoal ?? null)}, not its own ${JSON.stringify(side.goal ?? null)}`);
  if (side.ranStep !== side.withBot) failures.push(`${name}: its run says its end state was reached at step ${JSON.stringify(side.ranStep ?? null)}, where a play of its recorded track first reaches it at step ${String(side.withBot)}`);
  return failures;
}

const usersOf = (entry: string, stored: readonly Stored[]): Stored[] => stored.filter((s) => s.uses.kinds.includes(entry) || s.uses.exports.includes(entry));

export function usedFailures(expected: readonly string[], stored: readonly Stored[], reported: readonly CoverageEntry[]): string[] {
  const failures: string[] = [];
  for (const entry of expected) {
    const names = usersOf(entry, stored).map((u) => u.name).sort();
    if (!names.length) failures.push(`${entry}: no example uses it`);
    const row = reported.find((r) => r.entry === entry);
    if (!row) { failures.push(`${entry}: the coverage report holds no entry for it`); continue; }
    const listed = Array.isArray(row.examples) ? row.examples.filter((n): n is string => typeof n === 'string').sort() : null;
    if (JSON.stringify(listed) !== JSON.stringify(names)) failures.push(`${entry}: the report says ${JSON.stringify(row.examples ?? null)} use it, yet by their stored bytes ${JSON.stringify(names)} do`);
  }
  for (const row of reported) if (!expected.includes(row.entry)) failures.push(`${row.entry}: the coverage report counts it, yet it is no available kind of a counted module and no export of a first-party library interface`);
  return failures;
}

export function smallestFailures(expected: readonly string[], stored: readonly Stored[], reported: readonly CoverageEntry[]): string[] {
  const failures: string[] = [];
  for (const entry of expected) {
    const users = usersOf(entry, stored);
    const row = reported.find((r) => r.entry === entry);
    if (!row) { failures.push(`${entry}: the coverage report holds no entry for it`); continue; }
    if (!users.length) {
      if (row.smallest !== null && row.smallest !== undefined) failures.push(`${entry}: the report names ${JSON.stringify(row.smallest)} as its smallest example, yet no example uses it`);
      continue;
    }
    const smallest = smallestOf(users);
    if (typeof row.smallest !== 'string' || !smallest.includes(row.smallest)) {
      failures.push(`${entry}: the report names ${JSON.stringify(row.smallest ?? null)} as its smallest example, yet by line count and then by number it is ${smallest.join(' or ')} (${users.map((u) => `${u.name}: ${u.lines} lines`).join(', ')})`);
    }
  }
  return failures;
}

export interface ModuleRow { name: string; state: JsonValue | undefined; issue: JsonValue | undefined }
export type Batches = Readonly<Record<string, { closed: boolean }>>;
export const MODULE_STATES = { counted: 'counted', none: 'no examples', part: 'part', out: 'left out' } as const;

export function moduleStateOf(module: string, batches: Batches): string {
  if (module in PART_MODULES) return MODULE_STATES.part;
  if ((LEFT_OUT_MODULES as readonly string[]).includes(module)) return MODULE_STATES.out;
  return batches[module]?.closed === true ? MODULE_STATES.counted : MODULE_STATES.none;
}

export function moduleStateFailures(onDigest: readonly string[], reported: readonly ModuleRow[], batches: Batches): string[] {
  const failures: string[] = [];
  for (const module of onDigest) {
    const rows = reported.filter((r) => r.name === module);
    if (rows.length !== 1) { failures.push(`${module}: on this core's digest, in the coverage report ${rows.length} times`); continue; }
    const want = moduleStateOf(module, batches);
    if (rows[0]!.state !== want) failures.push(`${module}: the coverage report lists it as ${JSON.stringify(rows[0]!.state ?? null)}, not ${JSON.stringify(want)}`);
    if (want === MODULE_STATES.part && rows[0]!.issue !== PART_MODULES[module]) failures.push(`${module}: its ladder part is #${PART_MODULES[module]}, and the report names ${JSON.stringify(rows[0]!.issue ?? null)}`);
  }
  for (const row of reported) if (!onDigest.includes(row.name)) failures.push(`${row.name}: in the coverage report, yet not on this core's digest`);
  return failures;
}

export const countedModules = (onDigest: readonly string[], batches: Batches): string[] => onDigest.filter((module) => moduleStateOf(module, batches) === MODULE_STATES.counted);
