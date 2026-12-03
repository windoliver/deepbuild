import { describe, expect, it } from 'vitest';
import { AC, FALLER, TIMEOUT, bakeDigest, checkIssues, prebuild, shapedWorlds, shapelessDynamicBodies, world2d, world3d, type JsonObject } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];
const MERGE_BASE = {
  'free_fall': { stepHashes: '9032bed5d8023e34c83d51e7b70d8672aedb77f1d61f3160b4e333d1194e34c3', bakeBytes: '422f5f4b95ce52acc227a2ad720a0c266fb0225aa758fbf1e9274c57f1d17eb0' },
  'bar_period': { stepHashes: '1e2e63ed8d2f3c235053ec87e80973c6973829e826ae689b5b535e6e1c4c69ec', bakeBytes: 'b6e0d4879efc0b6662483bc4492f8717c9637728e94c60173bd5310502c2e407' },
  'bar_period_centre': { stepHashes: '3dc426c4fbc4684f70e3034f9a45564a5c41174613dc10508089cbb7a62f45d0', bakeBytes: '6dad728629eb557c5b3aa655d2fee61e9709e92a3874121954ac3c0518abca12' },
  'turntable': { stepHashes: '6a997a9e9d9e0364bbe2a2e74fa3bcb0f0571e52bb4fd21c8e54ef874566b558', bakeBytes: '9c65c149151e01eb407e79c7d37bb4ee999f854ac3a55b2d7a7cf769d3a5b5a2' },
  'articulated/swing': { stepHashes: 'c8607f45d1465654a8f438eb10e5f4d0374740dc8ec9001c7a58a70dc744785f', bakeBytes: '74f03063efc32cd7b3c72c2afcc1ade9326a02417d2f8de8f3d26d5fbace99fe' },
  'articulated/frames/robot': { stepHashes: '31722af90a4443edd74cae90ca60ab2e8462556be2781e6e9e55efb0363e76ea', bakeBytes: 'be7de28fc6e2230a442d7ef6fb4938cd1889e9fe24bb276c584e0f180266c4c5' },
  'shaped/inertia': { stepHashes: '747cad2a8f8caef291d74c7cf2be45ded3757804ffd88c2e3ae7f04c6daf357d', bakeBytes: '48cee30707ccc660ec3fe9be5746dbb8962cdbd7c91a226a175e1802b23c96a1' },
  'shaped/mass': { stepHashes: 'd806da57fde6ac5091d93be67a843075dd8aae4d2e70358e48ead8ea6a674a7f', bakeBytes: 'dd0438968a37a7999f9443e7978807a031b2c08e76ade99c10e9daf6ac8219d7' },
  'shaped/2d': { stepHashes: '446604da8f0b05ba33d87b3a85c20a5bc951db567741f07a86fa6fb80beac4d5', bakeBytes: '6d64d847cb469a2619274c69686aafcf925868881da9fa9ea24bd33bf9fab130' },
  'shaped/gimbal_chain': { stepHashes: '622175e2ade13fa96ff8363d80ec33387cb5f1864c79efaafc58c18d9462be61', bakeBytes: 'd67fc4a1b66c4f5f6850be180a991e76177833152b439595614a27097df95501' },
} as const;
const PATH = `bodies/${FALLER}/mass`;

describe(`${ID} a shapeless body with no mass is refused at check, and worlds whose dynamic bodies all have shapes keep the merge base's bytes`, () => {
  it(`${ID} a dynamic body with shapes [] and no mass is refused at check with physics.missing_field at ${PATH}, in 3D and in 2D`, () => {
    const worlds: [string, JsonObject][] = [['3D', world3d({})], ['2D', world2d({})]];
    const failures = worlds.flatMap(([name, w]) => {
      const { problem, issues } = checkIssues(w);
      if (problem) return [`${name}: ${problem}`];
      return issues.some((i) => i['code'] === 'physics.missing_field' && i['path'] === PATH) ? [] : [`${name}: the check raises no physics.missing_field at ${PATH}; its issues are ${JSON.stringify(issues).slice(0, 600)}`];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} every world whose dynamic bodies all have shapes bakes the merge base's step hashes and bake bytes`, () => {
    const failures = shapedWorlds().flatMap((w) => {
      if (shapelessDynamicBodies(w.world).length > 0) return [`${w.name}: a dynamic body of its world has no shapes`];
      const want = MERGE_BASE[w.name as keyof typeof MERGE_BASE];
      if (!want) return [`${w.name}: no merge-base reading`];
      const got = bakeDigest(w);
      if (got.problem) return [`${w.name}: ${got.problem}`];
      return [
        ...(got.stepHashes === want.stepHashes ? [] : [`${w.name}: its step hashes digest to ${got.stepHashes}, not the merge base's ${want.stepHashes}`]),
        ...(got.bakeBytes === want.bakeBytes ? [] : [`${w.name}: its bake bytes digest to ${got.bakeBytes}, not the merge base's ${want.bakeBytes}`]),
      ];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
