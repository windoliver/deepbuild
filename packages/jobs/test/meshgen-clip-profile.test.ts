import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Run = (spec: unknown) => Promise<{ outcome: string; failures: { message: string }[] }>;
interface Profile { bones: Record<string, { side: string | null; required: boolean }> }

const SHIPPED = JSON.parse(readFileSync(new URL('../asset-tools/mesh/humanoid.json', import.meta.url), 'utf8')) as Profile;
const REQUIRED = Object.keys(SHIPPED.bones).filter((b) => SHIPPED.bones[b]!.required);

function glbOf(json: object): string {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const chunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + chunk.length, 8);
  head.writeUInt32LE(chunk.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, chunk]).toString('base64');
}

function clipWith(bones: string[]): string {
  return glbOf({
    asset: { version: '2.0' },
    nodes: bones.map((name) => ({ name })),
    skins: [{ joints: bones.map((_, i) => i) }],
    accessors: [{ componentType: 5126, count: 2, type: 'SCALAR', max: [1], min: [0] }],
    animations: [{ name: 'walk', samplers: [{ input: 0, output: 0 }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] }],
  });
}

function requiring(bone: string): Profile {
  return { ...SHIPPED, bones: { ...SHIPPED.bones, [bone]: { ...SHIPPED.bones[bone]!, required: true } } };
}

async function clipProfile(): Promise<Run> {
  const checks = new Map<string, Run>();
  const { default: register } = await import('../meshgen/index.ts');
  await register({ registerJob: async () => undefined, registerJobTool: async () => undefined, registerCheck: async (kind: string, run: Run) => void checks.set(kind, run) });
  return checks.get('clip.profile')!;
}

describe('#6092 clip.profile requires the bones of the humanoid profile the hub serves it', () => {
  it('passes a clip with a joint for each bone the shipped profile requires', async () => {
    const ran = await (await clipProfile())({ outputs: { clip: clipWith(REQUIRED) }, job: { params: {}, data: { 'profile.humanoid': SHIPPED } } });
    expect(ran.failures).toEqual([]);
    expect(ran.outcome).toBe('passed');
  });

  it('fails the same clip naming neck once the served profile marks neck required', async () => {
    const ran = await (await clipProfile())({ outputs: { clip: clipWith(REQUIRED) }, job: { params: {}, data: { 'profile.humanoid': requiring('neck') } } });
    expect(ran.outcome).toBe('failed');
    expect(ran.failures.map((f) => f.message)).toEqual(["clip.profile: the clip isn't on the humanoid profile: it has no joint for neck"]);
  });

  it('passes a clip with a neck joint once the served profile marks neck required', async () => {
    const ran = await (await clipProfile())({ outputs: { clip: clipWith([...REQUIRED, 'neck']) }, job: { params: {}, data: { 'profile.humanoid': requiring('neck') } } });
    expect(ran.outcome).toBe('passed');
  });

  it('is blocked, never passed, when the job carries no humanoid profile', async () => {
    const ran = await (await clipProfile())({ outputs: { clip: clipWith(REQUIRED) }, job: { params: {} } });
    expect(ran.outcome).toBe('missing');
    expect(ran.failures.map((f) => f.message).join('')).toContain('profile.humanoid');
  });

  it('planted clip-profile-copy keeps its own list and passes the clip that lacks the newly required neck', async () => {
    const ran = await (await clipProfile())({ outputs: { clip: clipWith(REQUIRED) }, job: { params: {}, plant: 'clip-profile-copy', data: { 'profile.humanoid': requiring('neck') } } });
    expect(ran.outcome).toBe('passed');
  });
});
