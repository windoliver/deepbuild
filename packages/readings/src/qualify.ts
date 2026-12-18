export type Cap = 'turns' | 'tokens' | 'wall' | 'spend';
export interface Caps { turns: number; tokens: number; wall: number; spend: number }
export interface QualificationTurn { n: number; agent: string; version: string; model: string; effort: string; said: string }
export interface QualificationSession {
  session: string; adapter: string; date: string; caps: Caps; turns: QualificationTurn[];
  checks: { check: string; passed: boolean }[]; stoppedBy: Cap | null;
}
export interface Qualification { id: string; sessions: QualificationSession[] }
export interface QualificationBuild { session: string; passed: boolean; capped: Cap | 'none'; mixed: boolean }
export interface TallyRow {
  adapter: string; agent: string; version: string; model: string; effort: string; caps: Caps; date: string;
  builds: QualificationBuild[]; k: number; n: number; interval: [number, number];
  status: 'met' | 'not met' | 'BLOCKED'; ask: string | null;
}
export interface Tally { qualification: string; rows: TallyRow[]; mixed: QualificationBuild[] }

const BUILDS = 5;
const BAR = 4;
const Z = 1.959963984540054;
const KEYS = ['agent', 'model', 'effort'] as const;

function interval(k: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n, z2 = Z * Z, d = 1 + z2 / n;
  const mid = (p + z2 / (2 * n)) / d, half = (Z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

const change = (s: QualificationSession): { turn: number; field: 'model' | 'effort'; from: string; to: string } | null => {
  const first = s.turns[0];
  for (const t of s.turns)
    for (const field of ['model', 'effort'] as const)
      if (first && t[field] !== first[field]) return { turn: t.n, field, from: first[field], to: t[field] };
  return null;
};

const build = (s: QualificationSession): QualificationBuild => ({
  session: s.session,
  passed: s.stoppedBy === null && s.checks.length > 0 && s.checks.every((c) => c.passed),
  capped: s.stoppedBy ?? 'none',
  mixed: change(s) !== null,
});

const keyOf = (r: { agent: string; model: string; effort: string }) => KEYS.map((f) => r[f]).join('\u0000');
const two = (x: number) => x.toFixed(2);

export function tally(q: Qualification): Tally {
  const groups = new Map<string, QualificationSession[]>();
  const mixed: QualificationBuild[] = [];
  for (const s of q.sessions) {
    const first = s.turns[0];
    if (!first || change(s)) { mixed.push({ ...build(s), mixed: true }); continue; }
    const key = keyOf(first);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const rows = [...groups.values()].map((sessions): TallyRow => {
    const [s] = sessions as [QualificationSession];
    const { agent, version, model, effort } = s.turns[0] as QualificationTurn;
    const builds = sessions.map(build);
    const k = builds.filter((b) => b.passed).length, n = builds.length;
    const blocked = n < BUILDS;
    return {
      adapter: s.adapter, agent, version, model, effort, caps: { ...s.caps },
      date: sessions.map((x) => x.date).sort().at(-1) as string,
      builds, k, n, interval: interval(k, n),
      status: blocked ? 'BLOCKED' : k >= BAR ? 'met' : 'not met',
      ask: blocked ? `Run ${BUILDS - n} more build${BUILDS - n === 1 ? '' : 's'} of ${q.id} with ${agent} ${version} on ${model} at ${effort} effort, so this row has its own ${BUILDS}` : null,
    };
  });
  return { qualification: q.id, rows, mixed };
}

export function checkTally(q: Qualification, t: Tally): string[] {
  const out: string[] = [];
  const say = (text: string) => out.push(`${q.id}: ${text}`);
  const truth = tally(q);
  const sessions = new Map(q.sessions.map((s) => [s.session, s]));
  if (t.qualification !== q.id) say(`the tally names qualification ${t.qualification}`);
  const seen = new Set<string>();
  for (const row of t.rows) {
    const label = `the row for ${row.agent} on ${row.model} at ${row.effort} effort`;
    for (const b of row.builds) {
      seen.add(b.session);
      const s = sessions.get(b.session);
      if (!s) { say(`${label} lists build ${b.session}, which no session of this qualification recorded`); continue; }
      const moved = change(s);
      if (moved) { say(`${label} counts build ${b.session}, whose ${moved.field} changed at turn ${moved.turn} (${moved.from} to ${moved.to}): a mixed build counts toward no row`); continue; }
      const first = s.turns[0] as QualificationTurn;
      for (const f of KEYS)
        if (first[f] !== row[f]) say(`${label} counts build ${b.session}, whose recorded turns hold ${f} ${first[f]}: builds of different agents, models or efforts are never pooled`);
      if (first.version !== row.version) say(`${label} reads version ${row.version}, where build ${b.session}'s recorded turns hold ${first.version}`);
      const real = build(s);
      if (b.passed !== real.passed || b.capped !== real.capped || b.mixed) say(`${label} lists build ${b.session} as ${JSON.stringify(b)}, where its record gives ${JSON.stringify(real)}`);
    }
    const match = truth.rows.find((r) => keyOf(r) === keyOf(row));
    if (!match) continue;
    for (const f of ['adapter', 'version', 'date'] as const) if (row[f] !== match[f]) say(`${label} reads ${f} ${row[f]}, where the record gives ${match[f]}`);
    if (JSON.stringify(row.caps) !== JSON.stringify(match.caps)) say(`${label} reads caps ${JSON.stringify(row.caps)}, where the record gives ${JSON.stringify(match.caps)}`);
    const k = row.builds.filter((b) => b.passed).length;
    if (row.k !== k || row.n !== row.builds.length || row.k !== match.k || row.n !== match.n)
      say(`${label} reads ${row.k} of ${row.n}, where its builds give ${k} of ${row.builds.length} and the record gives ${match.k} of ${match.n}`);
    const [lo, hi] = interval(row.k, row.n);
    if (two(row.interval[0]) !== two(lo) || two(row.interval[1]) !== two(hi)) say(`${label} reads its interval as ${two(row.interval[0])} to ${two(row.interval[1])}, where ${row.k} of ${row.n} gives ${two(lo)} to ${two(hi)}`);
    if (row.status !== match.status) say(`${label} reads ${row.status}, where the record gives ${match.status}${match.status === 'BLOCKED' ? ` until its own ${BUILDS} have run` : ''}`);
    if (match.status === 'BLOCKED' && !row.ask?.trim()) say(`${label} is BLOCKED with no unblock ask`);
  }
  for (const r of truth.rows) if (!t.rows.some((row) => keyOf(row) === keyOf(r))) say(`the tally has no row for ${r.agent} on ${r.model} at ${r.effort} effort, which builds ${r.builds.map((b) => b.session).join(', ')} ran on`);
  const listed = new Set(t.mixed.map((b) => b.session));
  for (const s of q.sessions) {
    const moved = change(s);
    if (moved && !listed.has(s.session)) say(`build ${s.session} is not listed as mixed, though its ${moved.field} changed at turn ${moved.turn} (${moved.from} to ${moved.to})`);
    if (!moved && listed.has(s.session)) say(`build ${s.session} is listed as mixed, though its recorded turns hold one model and one effort`);
    if (!seen.has(s.session) && !listed.has(s.session)) say(`build ${s.session}${s.stoppedBy ? `, stopped by its ${s.stoppedBy} cap,` : ''} is left out of the tally: a capped or failed build stays in the count`);
  }
  return out;
}

export function readingSentence(row: TallyRow, where: 'page' | 'hand-off'): string {
  const [lo, hi] = row.interval;
  const said = `${row.k} of ${row.n} (${two(lo)} to ${two(hi)}) builds passed every check, built by ${row.agent} ${row.version} on ${row.model} at ${row.effort} effort, on ${row.date}`;
  const status = row.status === 'BLOCKED' ? `BLOCKED until this row's own ${BUILDS} have run` : `${row.status} at the bar of ${BAR} of ${BUILDS}`;
  return where === 'page' ? `${said}: ${status}.` : `Qualification reading, ${status}: ${said}.`;
}

export function checkSentence(text: string, row: TallyRow): string[] {
  const parts: [string, string][] = [
    ['count', `${row.k} of ${row.n}`], ['interval', `${two(row.interval[0])} to ${two(row.interval[1])}`],
    ['agent', row.agent], ['model', row.model], ['effort', row.effort], ['date', row.date],
  ];
  return parts.filter(([, value]) => !text.includes(value)).map(([part, value]) => `the reading's sentence lacks the ${part} (${value})`);
}
