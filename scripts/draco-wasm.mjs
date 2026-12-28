import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = join(root, 'packages/jobs/engine');
const PACKAGE = {
  tarball: 'https://registry.npmjs.org/draco3d/-/draco3d-1.5.9.tgz',
  integrity: 'sha512-MqC0eAfW5gPATGY3GABIyFWpHwdDGAyewTdek5R/e+mhI9ZDUMKb2mTDkTMUW0+Vm7an+ThEMUop3+svS72Uug==',
  source: 'https://github.com/google/draco',
  tag: '1.5.9',
  commit: '554628821c3448319d7d4ae48db170b8c63e1aaf',
};
const LICENSE = { url: `https://raw.githubusercontent.com/google/draco/${PACKAGE.commit}/LICENSE`, sha256: 'd3709b0fb4b8a94bbb1d02b8a2e484f258b0d9c5c5a01f940391f3fe662cd1a4' };

const fetched = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

const work = mkdtempSync(join(tmpdir(), 'draco-wasm-'));
try {
  const tgz = await fetched(PACKAGE.tarball);
  const integrity = `sha512-${createHash('sha512').update(tgz).digest('base64')}`;
  if (integrity !== PACKAGE.integrity) throw Error(`${PACKAGE.tarball} is ${integrity}, not the pinned ${PACKAGE.integrity}`);
  const license = await fetched(LICENSE.url);
  const sha256 = createHash('sha256').update(license).digest('hex');
  if (sha256 !== LICENSE.sha256) throw Error(`${LICENSE.url} is ${sha256}, not the pinned ${LICENSE.sha256}`);
  writeFileSync(join(work, 'draco.tgz'), tgz);
  const untar = spawnSync('tar', ['-xzf', 'draco.tgz'], { cwd: work, encoding: 'utf8' });
  if (untar.status !== 0) throw Error(`tar failed: ${untar.stderr}`);
  const place = [['draco', 'encoder'], ['check', 'decoder']];
  for (const [dir, part] of place) {
    mkdirSync(join(engine, dir), { recursive: true });
    const files = [[`draco_${part}_nodejs.js`, `draco_${part}_nodejs.cjs`], [`draco_${part}.wasm`, `draco_${part}.wasm`]];
    for (const [from, to] of files) writeFileSync(join(engine, dir, to), readFileSync(join(work, 'package', from)));
    const notice = [
      `draco_${part}_nodejs.cjs and draco_${part}.wasm are draco_${part}_nodejs.js and draco_${part}.wasm of the npm package draco3d`,
      `1.5.9 (${PACKAGE.tarball}, ${PACKAGE.integrity}), Draco's ${part} built to WebAssembly from ${PACKAGE.source}`,
      `at the tag ${PACKAGE.tag} (commit ${PACKAGE.commit}), fetched unchanged by scripts/draco-wasm.mjs, the script named .cjs so`,
      'Node reads it as CommonJS. The package holds no license file, so the one below is the LICENSE file at that commit.',
      '',
      license.toString('utf8').trimEnd(),
      '',
    ].join('\n');
    writeFileSync(join(engine, dir, 'draco-NOTICE.txt'), notice);
    for (const [, to] of files) console.log(`${join(engine, dir, to)} ${statSync(join(engine, dir, to)).size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
