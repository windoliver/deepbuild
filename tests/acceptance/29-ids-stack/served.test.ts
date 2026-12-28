import { describe, expect, it } from 'vitest';
import { attributeStack, type StackRecords, type Trees } from '../../../packages/gate/src/index.ts';

const WORKTREE = '/tmp/dh29s/w/repo';
const CHECKOUT = '/tmp/dh29s/co/claim-a';
const EARLIER = '/tmp/dh29s/co/claim-0';

function asHub(cwd: string, o: { pid?: number; reads?: string[]; others?: string[]; checkout?: string; worktree?: string } = {}): ReturnType<typeof attributeStack> {
  const records: StackRecords = { processes: [{ name: 'app', pid: o.pid ?? 4242, cwd, reads: o.reads ?? [] }], containers: [] };
  const trees: Trees = { checkout: o.checkout ?? CHECKOUT, worktree: o.worktree ?? WORKTREE, others: o.others ?? [], digests: {} };
  return attributeStack(records, trees);
}

describe('#29.3b6733d9 the core works out the tree a stack served from the supervisor\'s records', () => {
  it('#29.3b6733d9 an app working in the claim\'s own checkout served the checkout, so its run counts', () => {
    expect(asHub(CHECKOUT)).toEqual({ served: 'checkout' });
    expect(asHub(`${CHECKOUT}/web`)).toEqual({ served: 'checkout' });
  });

  it('#29.3b6733d9 an app working in the live worktree served another tree, naming the process, its working folder and the worktree', () => {
    const served = asHub(WORKTREE, { pid: 7311 });
    expect(served.served).toBe('other');
    if (served.served !== 'other') return;
    expect(served.kind).toBe('process');
    expect(served.tree).toBe(WORKTREE);
    expect(served.named).toContain('7311');
    expect(served.named).toContain(WORKTREE);
  });

  it('#29.3b6733d9 an app working in a folder inside the worktree is named by that working folder and by the worktree', () => {
    const cwd = `${WORKTREE}/web`;
    const served = asHub(cwd);
    expect(served.served).toBe('other');
    if (served.served !== 'other') return;
    expect(served.tree).toBe(WORKTREE);
    expect(served.named).toContain(cwd);
    expect(served.named.replace(cwd, '')).toContain(WORKTREE);
  });

  it('#29.3b6733d9 a worktree whose path starts with the checkout\'s is still another tree', () => {
    const served = asHub('/tmp/dh29s/x/a-live', { checkout: '/tmp/dh29s/x/a', worktree: '/tmp/dh29s/x/a-live' });
    expect(served.served).toBe('other');
    if (served.served !== 'other') return;
    expect(served.tree).toBe('/tmp/dh29s/x/a-live');
  });

  it('#29.3b6733d9 an app still working in an earlier run\'s checkout served another tree, naming it', () => {
    const served = asHub(EARLIER, { others: [EARLIER] });
    expect(served.served).toBe('other');
    if (served.served !== 'other') return;
    expect(served.tree).toBe(EARLIER);
    expect(served.named).toContain(EARLIER);
  });

  it('#29.3b6733d9 an app working where no tree the core knows is, is one the records can\'t place, never the checkout', () => {
    const served = asHub('/tmp/dh29s/elsewhere');
    expect(served.served).toBe('unknown');
    if (served.served !== 'unknown') return;
    expect(served.kind).toBe('process');
    expect(served.named).toContain('/tmp/dh29s/elsewhere');
  });

  it('#29.3b6733d9 an app working in the checkout that read a file of the worktree served another tree, naming the file and the worktree', () => {
    const file = `${WORKTREE}/src/cart.ts`;
    const served = asHub(CHECKOUT, { reads: [file] });
    expect(served.served).toBe('other');
    if (served.served !== 'other') return;
    expect(served.tree).toBe(WORKTREE);
    expect(served.named).toContain(file);
  });
});
