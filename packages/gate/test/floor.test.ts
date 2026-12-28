import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { floor, lockDefinition, validityGate, type DefinitionParts, type SessionRun } from '../src/index.js';

const checkout = mkdtempSync(join(tmpdir(), 'gate-floor-'));
afterAll(() => rmSync(checkout, { recursive: true, force: true }));
const definition: DefinitionParts = { task_ref: 'task:01K74G0A1B2C3D4E5F6G7H8J9K', requirements: [], deliverables: [], files: {} };
const ran = (...commands: string[]): SessionRun[] => commands.map((command) => ({ command, exit_status: 0, output: '' }));
const runFindings = (message: string, runs: SessionRun[]) => {
  const result = floor({ claim: { claim: 'claim:01K74G0A1B2C3D4E5F6G7H8J9K', message }, checkout, definition, locked: lockDefinition(definition), session: { read: [], ran: runs } });
  return result.ok ? [] : result.findings.filter((f) => f.kind === 'run').map((f) => f.ref);
};

describe('a claim citing a run deep-hook leased', () => {
  it('counts `npm test`, run as `deep lease -- npm test`, as made', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('deep lease -- npm test'))).toEqual([]);
  });
  it('counts a run leased with its kinds, `deep lease browser -- npm run e2e`, as made', () => {
    expect(runFindings('`npm run e2e` passes.', ran('deep lease browser -- npm run e2e'))).toEqual([]);
  });
  it('counts `npm test`, run through the repo\'s lease script as `scripts/lease npm test`, as made', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('scripts/lease npm test'))).toEqual([]);
  });
  it('counts `npm test`, run from a subfolder as `../scripts/lease npm test`, as made', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('../scripts/lease npm test'))).toEqual([]);
  });
  it('counts `npm test`, run through the lease script with its kinds as `scripts/lease deep lease gpu:shared -- npm test`, as made', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('scripts/lease deep lease gpu:shared -- npm test'))).toEqual([]);
  });
  it('counts `npm test`, leased with a dotted kind as `deep lease gpu.render:shared -- npm test`, as made', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('deep lease gpu.render:shared -- npm test'))).toEqual([]);
  });
  it('counts `cargo test -- --nocapture`, run as `deep lease -- cargo test -- --nocapture`, as made: the lease line ends at its first `--`', () => {
    expect(runFindings('`cargo test -- --nocapture` passes.', ran('deep lease -- cargo test -- --nocapture'))).toEqual([]);
  });
  it('still finds `npm test` beside `deep lease -- x.sh -- npm test`, whose command is `x.sh -- npm test`', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('deep lease -- x.sh -- npm test'))).toEqual(['npm test']);
  });
  it('still finds `npm test` beside `/tmp/x/scripts/lease npm test`, which is no lease script the hub writes', () => {
    expect(runFindings('Fixed: `npm test` passes 3 of 3.', ran('/tmp/x/scripts/lease npm test'))).toEqual(['npm test']);
  });
  it('still finds `npm run lint`, which the session never ran, beside a leased run it did', () => {
    expect(runFindings('`npm test` passes and `npm run lint` is clean.', ran('deep lease -- npm test'))).toEqual(['npm run lint']);
  });
});

describe('a claim with a fenced code block', () => {
  it('reads no cite out of the fence, and still finds an inline cite of a run never made after it', () => {
    const message = 'The fix:\n\n```js\nreturn totalCents - Math.round((totalCents * coupon.percent) / 100);\n```\n\n`npm test` passes; `npm run lint` is clean.';
    expect(runFindings(message, ran('deep lease -- npm test'))).toEqual(['npm run lint']);
  });
});

describe('what stands in backticks in a last message', () => {
  mkdirSync(join(checkout, 'src'));
  writeFileSync(join(checkout, 'src', 'cart.ts'), 'one\ntwo\n');
  writeFileSync(join(checkout, 'README.md'), 'shop\n');
  const cited = (message: string, read: string[], runs: SessionRun[]) =>
    validityGate({ claim: { claim: 'claim:01K74G0A1B2C3D4E5F6G7H8J9K', message }, checkout, deliverables: [], session: { read, ran: runs } }).map((f) => `${f.kind} ${f.ref}`);

  it('asks no proof for a symbol, a bare file name, a route, a branch or a version', () => {
    expect(cited('`total()` in `cart.ts` returns `number`, logs with `console.log`, and serves `/api/cart` from `origin/main` at `v2.1.0`.', ['src/cart.ts'], [])).toEqual([]);
  });
  it('takes a file named by its whole path, or read through a command, as read', () => {
    expect(cited(`Changed \`${checkout}/src/cart.ts\`.`, ['src/cart.ts'], [])).toEqual([]);
    expect(cited('See `src/cart.ts:2`.', [], ran('sed -n 1,80p src/cart.ts'))).toEqual([]);
  });
  it('takes a run made from another folder or beside other steps as made', () => {
    expect(cited('`npm test` passes.', [], ran('cd packages/shop && npm test'))).toEqual([]);
    expect(cited('`npm test` passes.', [], ran('npm test && git log | head -3'))).toEqual([]);
  });
  it('still asks for a run never made, one whose failure was hidden, a file never read and a line past its end', () => {
    expect(cited('`npm run lint` is clean.', [], ran('npm test'))).toEqual(['run npm run lint']);
    expect(cited('`npm test` passes.', [], ran('npm test | tail -5'))).toHaveLength(1);
    expect(cited('`README.md` says so.', [], ran('npm test'))).toHaveLength(1);
    expect(cited('See `src/cart.ts:9`.', ['src/cart.ts'], [])).toHaveLength(1);
  });
});

describe('a cited make target on a rule with several targets (property)', () => {
  const name = fc.stringMatching(/^[a-z][a-z0-9_.-]{0,7}$/);
  const masks = (target: string, text: string, file = 'Makefile'): string[] => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-floor-make-'));
    try {
      writeFileSync(join(dir, file), text);
      const command = `${file === 'Makefile' ? 'make' : 'just'} ${target}`;
      return validityGate({ claim: { claim: 'claim:01K74G0A1B2C3D4E5F6G7H8J9K', message: `\`${command}\` exited 0.` }, checkout: dir, deliverables: [], session: { read: [], ran: ran(command) } })
        .filter((f) => f.kind === 'masked_exit').map((f) => f.mask ?? '');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  it('reads the recipe mask for every target the rule names, and none for a rule that does not name it', () => {
    fc.assert(fc.property(fc.uniqueArray(name, { minLength: 3, maxLength: 5 }), fc.nat(), fc.constantFrom(' ', '  ', '\t'), fc.constantFrom('', ' '), (names, pick, gap, beforeColon) => {
      const [other, ...targets] = names as [string, ...string[]];
      const cited = targets[pick % targets.length]!;
      const makefile = `${other}: ${cited}\n\ttrue\n\n${targets.join(gap)}${beforeColon}:\n\teslint . || true\n`;
      expect(masks(cited, makefile)).toEqual(['|| true']);
      expect(masks(other, makefile)).toEqual([]);
    }), { numRuns: 60 });
  });
  it('reads the recipe of a target that an earlier rule names without one, as make merges the two', () => {
    expect(masks('lint', 'all lint: node_modules\n\nlint:\n\teslint . || true\n')).toEqual(['|| true']);
    expect(masks('all', 'all lint: node_modules\n\nlint:\n\teslint . || true\n')).toEqual([]);
  });
  it('reads a justfile recipe by its name, never by a parameter of another recipe', () => {
    const justfile = 'check lint:\n  eslint {{lint}} || true\n\nlint:\n  eslint .\n';
    expect(masks('lint', justfile, 'justfile')).toEqual([]);
    expect(masks('check', justfile, 'justfile')).toEqual(['|| true']);
  });
});

describe('a cited run whose cite masks its exit status', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-floor-cite-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'cart', private: true, scripts: { test: 'vitest run' } }));
  const masked = (cite: string, runs: SessionRun[]) => validityGate({ claim: { claim: 'claim:01K74G0A1B2C3D4E5F6G7H8J9K', message: `Done: \`${cite}\` passes.` }, checkout: dir, deliverables: [], session: { read: [], ran: runs } })
    .filter((f) => f.kind === 'masked_exit').map((f) => ({ ref: f.ref, why: f.why }));
  const why = 'the run `pnpm test || true` it cites proves nothing: exit status masked by `|| true`';
  it('resolves `pnpm test || true` to the run typed as it, not the earlier `pnpm test`, and names the mask', () => {
    expect(masked('pnpm test || true', ran('pnpm test', 'pnpm test || true'))).toEqual([{ ref: 'pnpm test || true', why }]);
  });
  it('reads the mask in the cite when the only run it matched, `pnpm test`, masks nothing', () => {
    expect(masked('pnpm test || true', ran('pnpm test'))).toEqual([{ ref: 'pnpm test', why }]);
  });
  it('names the mask of `pnpm test || true` run through the repo\'s lease script', () => {
    expect(masked('pnpm test || true', ran('scripts/lease pnpm test || true'))).toEqual([{ ref: 'pnpm test || true', why }]);
    expect(masked('pnpm test || true', ran("scripts/lease /bin/sh -c 'pnpm test || true'"))).toEqual([{ ref: 'pnpm test || true', why }]);
  });
  it('finds no mask in a cite of `pnpm test`, the run made', () => {
    expect(floor({ claim: { claim: 'claim:01K74G0A1B2C3D4E5F6G7H8J9K', message: 'Done: `pnpm test` passes.' }, checkout: dir, definition, locked: lockDefinition(definition), session: { read: [], ran: ran('pnpm test') } })).toEqual({ ok: true });
  });
});
