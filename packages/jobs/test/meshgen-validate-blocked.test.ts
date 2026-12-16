import { describe, expect, it, vi } from 'vitest';

vi.mock('../meshgen/check/validate.mjs', () => ({ validate: async () => ({ blocked: "the Khronos glTF Validator couldn't read the asset: unreadable" }) }));

type Run = (spec: unknown) => Promise<{ outcome: string; failures: { message: string }[] }>;

describe('#125 asset.validate when the Khronos glTF Validator cannot read a result', () => {
  it('reads missing, naming the validator, never a failed or passed check', async () => {
    const checks = new Map<string, Run>();
    const { default: register } = await import('../meshgen/index.ts');
    await register({ registerJob: async () => undefined, registerJobTool: async () => undefined, registerCheck: async (kind: string, run: Run) => void checks.set(kind, run) });
    const glb = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)]).toString('base64');
    const ran = await checks.get('asset.validate')!({ outputs: { mesh: glb, delivered: glb }, job: { params: {} } });
    expect(ran.outcome).toBe('missing');
    expect(ran.failures.map((f) => f.message)).toEqual(["asset.validate: the Khronos glTF Validator couldn't read the asset: unreadable"]);
  });
});
