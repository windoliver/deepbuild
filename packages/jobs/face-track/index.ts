import { createHash } from 'node:crypto';

const JOB = 'face.track';
const RECORD = `${JOB}_record`;
const SHA = /^[0-9a-f]{64}$/;

interface Spec { runner?: string; outputs?: Record<string, string>; job?: { inputs?: Record<string, unknown> } }

const positive = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) > 0;

function recordFault(spec: Spec): string | undefined {
  let record: Record<string, unknown> | null;
  try {
    record = JSON.parse(Buffer.from(String(spec.outputs?.track ?? ''), 'base64').toString('utf8')) as Record<string, unknown> | null;
  } catch {
    return 'the output track is no JSON record';
  }
  if (typeof record !== 'object' || record === null) return 'the output track is no JSON record';
  const { kind, model, weights, asset_sha256: asset, rate, open, found } = record;
  const input = spec.job?.inputs?.asset;
  if (kind !== JOB) return `the record's kind is ${JSON.stringify(kind)}, not ${JOB}`;
  if (model !== spec.runner) return `the record names the model ${JSON.stringify(model)}, and ${spec.runner} ran`;
  if (typeof weights !== 'string' || !SHA.test(weights)) return 'the record\'s weights is no SHA-256';
  if (typeof input !== 'string' || asset !== createHash('sha256').update(Buffer.from(input, 'base64')).digest('hex')) return 'the record\'s asset_sha256 isn\'t the SHA-256 of the input asset';
  if (!Array.isArray(rate) || rate.length !== 2 || !rate.every(positive)) return 'the record\'s rate is no fraction [p, q] above 0';
  if (!Array.isArray(open) || !Array.isArray(found) || open.length !== found.length) return 'the record\'s open and found columns aren\'t one length';
  if (!open.every((o) => typeof o === 'number' && o >= 0 && o <= 1) || !found.every((f) => typeof f === 'boolean')) return 'the record\'s open isn\'t from 0 to 1 in every frame, or its found isn\'t true or false';
  return undefined;
}

export default async function (deep: any): Promise<void> {
  await deep.registerCheck(RECORD, async (spec: Spec) => {
    const fault = recordFault(spec);
    return {
      outcome: fault === undefined ? 'passed' : 'failed', testsRun: 1, evidence: [], read: [], mask: null,
      failures: fault === undefined ? [] : [{ test: RECORD, file: 'index.ts', line: 1, stack: null, assertion: true, message: `${RECORD}: ${fault}` }],
    };
  });
  await deep.registerJob(JOB, {
    schema: { params: { type: 'object', properties: {}, required: [], additionalProperties: false }, inputs: { asset: { media: 'video/*' } } },
    outputs: { track: { media: 'application/json' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: [RECORD],
    qualification: { fixtures: [{ name: 'answers', params: {}, inputs: { asset: '' }, expect: {} }] },
  });
}
