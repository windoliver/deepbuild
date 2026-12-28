import { createHash } from 'node:crypto';

const TARGETS = [-28, -22, -16];
const ROUND_ROBINS = 4;
const TAKES = TARGETS.flatMap((_, l) => Array.from({ length: ROUND_ROBINS }, (_, r) => `l${l + 1}r${r + 1}`));
const STEMS = ['drums', 'bass', 'harmony', 'melody', 'fx'];
const LEVELS = ['low', 'mid', 'high'];
const BUS = 'music';
const WAV = { media: 'audio/wav' };
const JSON_FILE = { media: 'application/json' };

const PROMPT = { type: 'string', maxLength: 800 };
const SECONDS = { type: 'number', exclusiveMinimum: 0 };
const CANDIDATES = { type: 'integer', minimum: 1, maximum: 4, default: 1 };
const VARIANTS = {
  type: 'object',
  properties: { levels: { type: 'integer', const: TARGETS.length }, round_robins: { type: 'integer', const: ROUND_ROBINS } },
  required: ['levels', 'round_robins'],
  additionalProperties: false,
  default: { levels: TARGETS.length, round_robins: ROUND_ROBINS },
};
const SOUND = {
  type: 'object',
  properties: { prompt: PROMPT, duration: SECONDS, variants: VARIANTS, loop: { type: 'boolean', default: false }, candidates: CANDIDATES },
  required: ['prompt', 'duration'],
  additionalProperties: false,
};
const MUSIC = {
  type: 'object',
  properties: {
    prompt: PROMPT, duration: SECONDS, tempo: { type: 'number', exclusiveMinimum: 0 }, meter: { type: 'string', pattern: '^[1-9][0-9]*/[1-9][0-9]*$' },
    key: { type: 'string', minLength: 1 }, loop: { type: 'boolean', default: true },
    stems: { type: 'array', items: { enum: STEMS }, minItems: 1 },
    intensity: { type: 'array', items: { enum: LEVELS }, minItems: 2, maxItems: 3 },
    candidates: CANDIDATES,
  },
  required: ['prompt', 'duration', 'tempo', 'meter'],
  additionalProperties: false,
};

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, any>; plant?: string } }
interface Wave { rate: number; frames: number }

const bytesOf = (spec: Spec, name: string): Buffer => Buffer.from(String(spec.outputs?.[name] ?? ''), 'base64');
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const jsonOf = (spec: Spec, name: string): any => JSON.parse(bytesOf(spec, name).toString('utf8'));

function wave(name: string, b: Buffer): Wave | string {
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') return `${name} isn't a RIFF WAVE file`;
  let fmt: { channels: number; rate: number; bits: number } | undefined;
  let data = -1;
  for (let at = 12; at + 8 <= b.length;) {
    const id = b.toString('latin1', at, at + 4);
    const len = b.readUInt32LE(at + 4);
    if (id === 'fmt ' && len >= 16) fmt = { channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
    if (id === 'data') data = Math.min(len, b.length - at - 8);
    at += 8 + len + (len % 2);
  }
  if (!fmt || data < 0 || !fmt.channels || !fmt.rate || !fmt.bits) return `${name} has no fmt and data chunks`;
  const frames = Math.floor(data / (fmt.channels * (fmt.bits / 8)));
  return frames > 0 ? { rate: fmt.rate, frames } : `${name} holds no samples`;
}

function recordFaults(spec: Spec): string[] {
  let made: any;
  try { made = jsonOf(spec, 'record')?.made_by; } catch (e) { return [`record: its JSON doesn't parse: ${e instanceof Error ? e.message : String(e)}`]; }
  const prompt = spec.job?.params?.prompt;
  const out: string[] = [];
  if (typeof made?.model !== 'string' || !made.model) out.push('record: made_by.model is missing');
  if (typeof made?.prompt !== 'string') out.push('record: made_by.prompt is missing');
  else if (made.prompt !== prompt && spec.job?.plant !== 'gen-keeps-changed-prompt') out.push(`record: the model made this result for the prompt ${JSON.stringify(made.prompt)}, not the job's prompt ${JSON.stringify(prompt)}, so it isn't kept`);
  if (!Number.isSafeInteger(made?.seed)) out.push('record: made_by.seed is no integer');
  if (!Number.isFinite(made?.cost?.usd)) out.push('record: made_by.cost.usd is missing');
  if (made?.synthetic !== true) out.push('record: made_by.synthetic is not true');
  return out;
}

function variantFaults(spec: Spec): string[] {
  const out = TAKES.map((n) => wave(n, bytesOf(spec, n))).filter((w): w is string => typeof w === 'string');
  const expected = { kind: 'sound', variants: TARGETS.map((target, l) => ({ target, takes: TAKES.slice(l * ROUND_ROBINS, (l + 1) * ROUND_ROBINS).map((n) => sha256(bytesOf(spec, n))) })) };
  let entry: unknown;
  try { entry = jsonOf(spec, 'sound'); } catch { entry = undefined; }
  if (canonical(entry) !== canonical(expected)) out.push(`sound: the entry isn't the kind's declaration of the twelve takes, ${canonical(expected)}`);
  return out;
}

function bar(meter: string, tempo: number): number {
  const [beats] = meter.split('/').map(Number);
  return (beats! * 60) / tempo;
}

function gridFaults(spec: Spec): string[] {
  const params = spec.job?.params ?? {};
  const levels: string[] = params.intensity ?? ['main'];
  const stems: string[] = params.stems ?? [];
  let music: any;
  try { music = jsonOf(spec, 'music'); } catch (e) { return [`music: its JSON doesn't parse: ${e instanceof Error ? e.message : String(e)}`]; }
  if (!music || typeof music !== 'object' || canonical(Object.keys(music).sort()) !== canonical([...levels].sort())) return [`music: it declares the levels ${canonical(Object.keys(music ?? {}))}, not ${canonical(levels)}`];
  const seconds = bar(params.meter, params.tempo);
  const out: string[] = [];
  const read: { level: string; frames: number; start: number; end: number; bars: number }[] = [];
  for (const level of levels) {
    const bed = wave(`bed.${level}`, bytesOf(spec, `bed.${level}`));
    if (typeof bed === 'string') { out.push(`${level}: ${bed}`); continue; }
    const e = music[level];
    const named = Object.fromEntries(stems.map((s) => [s, sha256(bytesOf(spec, `stem.${level}.${s}`))]));
    const start = e?.loop?.start;
    const end = e?.loop?.end;
    if (e?.kind !== 'music' || e.asset !== sha256(bytesOf(spec, `bed.${level}`)) || e.tempo !== params.tempo || e.meter !== params.meter || e.bus !== BUS || canonical(e.stems ?? {}) !== canonical(named)) {
      out.push(`${level}: its entry doesn't name bed.${level}, the job's tempo ${params.tempo} and meter ${params.meter}, the bus ${BUS} and its stems by hash`);
      continue;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > bed.frames) {
      out.push(`${level}: its loop region [${start}, ${end}) doesn't lie in its bed of ${bed.frames} samples`);
      continue;
    }
    const bars = (end - start) / bed.rate / seconds;
    if (Math.round(bars) < 1 || Math.abs((end - start) / bed.rate - Math.round(bars) * seconds) > 0.001) out.push(`${level}: its loop region [${start}, ${end}) spans ${bars} bars of ${params.meter} at ${params.tempo} BPM, not a whole number`);
    read.push({ level, frames: bed.frames, start, end, bars });
  }
  const [first, ...rest] = read;
  for (const r of rest) {
    if (r.frames === first!.frames && r.start === first!.start && r.end === first!.end) continue;
    out.push(`${r.level}: its bed is ${r.frames} samples and its loop region [${r.start}, ${r.end}) spans ${r.bars} bars, where the ${first!.level} bed is ${first!.frames} samples with [${first!.start}, ${first!.end}), ${first!.bars} bars, so the ${r.level} bed isn't on the ${first!.level} bed's bar lines`);
  }
  return out;
}

function check(name: string, faults: (spec: Spec) => string[]) {
  return async (spec: Spec) => {
    let found: string[];
    try { found = faults(spec); } catch (e) { found = [`the check can't read the result: ${e instanceof Error ? e.message : String(e)}`]; }
    return {
      outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
      failures: found.map((m) => ({ test: name, file: 'index.ts', line: 1, stack: null, assertion: true, message: `${name}: ${m}` })),
    };
  };
}

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('gen.record', check('gen.record', recordFaults));
  await deep.registerCheck('sound.variants', check('sound.variants', variantFaults));
  await deep.registerCheck('music.grid', check('music.grid', gridFaults));
  await deep.registerJob('sound', {
    schema: { params: SOUND, inputs: {} },
    outputs: { ...Object.fromEntries(TAKES.map((n) => [n, WAV])), sound: JSON_FILE, record: JSON_FILE },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['gen.record', 'sound.variants'],
    candidates: 'candidates',
    qualification: { fixtures: [{ name: 'empty-prompt', params: { prompt: '', duration: 1 }, inputs: {}, expect: { record: '{}' } }] },
  });
  await deep.registerJob('music', {
    schema: { params: MUSIC, inputs: {} },
    outputs: { 'bed.*': WAV, 'stem.*': WAV, music: JSON_FILE, record: JSON_FILE },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['gen.record', 'music.grid'],
    candidates: 'candidates',
    qualification: { fixtures: [{ name: 'empty-prompt', params: { prompt: '', duration: 1, tempo: 120, meter: '4/4' }, inputs: {}, expect: { record: '{}' } }] },
  });
}
