import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { AC, REPO } from './helpers.ts';

interface Dependency { name: string; kind: string | null; target: string | null }
interface Package { id: string; name: string; dependencies: Dependency[] }

function workspaceCrates(): Package[] {
  const r = spawnSync('cargo', ['metadata', '--no-deps', '--format-version', '1', '--locked'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) expect.fail(`BLOCKED: cargo metadata exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  const metadata = JSON.parse(r.stdout) as { packages: Package[]; workspace_members: string[] };
  const members = new Set(metadata.workspace_members);
  return metadata.packages.filter((p) => members.has(p.id));
}

describe(`${AC[3]} no workspace crate depends on image directly`, () => {
  it(`${AC[3]} cargo metadata lists no workspace member with a normal, dev or build dependency on the image package, on any target`, () => {
    const crates = workspaceCrates();
    expect(crates.map((c) => c.name), 'the workspace holds deep-images').toContain('deep-images');
    const direct = crates.flatMap((c) => c.dependencies.filter((d) => d.name === 'image').map((d) => `${c.name} (${d.kind ?? 'normal'}${d.target ? `, ${d.target}` : ''})`));
    expect(direct, `${direct.length} workspace crates depend on image directly`).toEqual([]);
  }, 600_000);
});
