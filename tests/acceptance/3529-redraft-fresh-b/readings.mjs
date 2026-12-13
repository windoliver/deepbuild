import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AC, ISSUE_PROGRAMS, blocked, brief, isObject, list, must } from '../3529/common.mjs';
import { compileCountOf, openCore } from '../3529/core.mjs';
import { bakeOfBothItems } from '../3529/items.mjs';
import { compileCount, logicPacks, openLogic } from '../3529/logic.mjs';

export function logicPacksIssueFirst() {
  const packs = logicPacks();
  return [...packs.filter((lp) => lp.readByIssue), ...packs.filter((lp) => !lp.readByIssue)];
}

function packDeclaring(packs, lp, iface) {
  const owner = [lp, ...packs].find((other) => isObject(other.pack.interfaces[iface]));
  if (!owner) throw blocked(`${lp.folder} runs fixtures of ${iface}, which no shipped pack with libraries or interfaces declares`);
  return owner;
}

function fixtureJson(owner, sha, why) {
  const held = owner.assets[sha];
  if (held === undefined) throw blocked(`${owner.folder}, ${why}, carries no asset ${sha} for a fixture the check names`);
  return JSON.parse(Buffer.from(held, 'base64').toString('utf8'));
}

const programIn = (owner, fixture, why) => fixtureJson(owner, fixture, why).item?.params?.program ?? `the program of ${fixture}`;

function programAndLibraryOfEachPiece(packs, lp, reply) {
  if (reply.ok !== true || !Array.isArray(reply.libraries) || !Array.isArray(reply.interfaces)) throw blocked(`the check of ${lp.folder} lists no libraries and interfaces: ${brief(reply)}`);
  const pieces = [];
  for (const row of reply.interfaces) {
    const declared = lp.pack.interfaces[row.label ?? row.name];
    if (!isObject(declared)) throw blocked(`the check of ${lp.folder} lists an interface its pack.json doesn't declare: ${brief(row, 200)}`);
    for (const judged of list(row.judged)) {
      const failed = list(declared.fixtures).indexOf(judged.fails);
      if (failed < 0) throw blocked(`the check of ${lp.folder} doesn't say which of ${row.name}'s fixtures its planted library ${judged.planted} failed (${brief(judged.fails)}), so the fixtures it ran can't be counted`);
      for (const fixture of declared.fixtures.slice(0, failed + 1)) pieces.push(`${programIn(lp, fixture, 'the pack checked')} on ${judged.planted}`);
    }
    for (const twin of list(row.kit)) pieces.push(`${programIn(lp, twin.example, 'the pack checked')} on ${twin.planted}`);
  }
  for (const library of reply.libraries) {
    const asset = lp.pack.libs[library.name]?.asset ?? library.hash;
    for (const implemented of list(library.interfaces)) {
      const owner = packDeclaring(packs, lp, implemented.interface);
      for (const record of list(implemented.fixtures)) if (record.ran === true) pieces.push(`${programIn(owner, record.fixture, `which declares ${implemented.interface}`)} on ${asset}`);
    }
    for (const record of list(library.fixtures)) {
      if (record.ran !== true) continue;
      const fixture = fixtureJson(lp, record.fixture, 'the pack checked');
      pieces.push(`${fixture.item?.params?.program ?? `the program of ${record.fixture}`} on ${list(fixture.item?.params?.links).map((link) => link.asset).join(' and ')}`);
    }
  }
  return pieces;
}

function importedInterfaces(bytes) {
  const out = [];
  if (bytes.length < 8 || bytes.readUInt32LE(0) !== 0x6d736100) return out;
  let at = 8;
  const leb = () => {
    let n = 0, shift = 0, b;
    do { b = bytes[at++]; n += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
    return n;
  };
  const name = () => {
    const n = leb();
    at += n;
    return bytes.subarray(at - n, at).toString('utf8');
  };
  const limits = () => {
    const flags = leb();
    leb();
    if (flags & 1) leb();
  };
  while (at < bytes.length) {
    const id = bytes[at++];
    const end = leb() + at;
    if (id === 2) {
      for (let left = leb(); left > 0; left--) {
        const module = name();
        name();
        const kind = bytes[at++];
        if (kind === 0) {
          leb();
          if (module.startsWith('lib:') && module.includes('@') && !out.includes(module.slice(4))) out.push(module.slice(4));
        } else if (kind === 1) {
          at++;
          limits();
        } else if (kind === 2) limits();
        else if (kind === 3) at += 2;
        else if (kind === 4) {
          at++;
          leb();
        } else throw blocked(`a fixture's program imports something of kind ${kind}, which this suite can't read`);
      }
    }
    at = end;
  }
  return out;
}

function bakeOfOwnFixture(lp, sha) {
  const fixture = fixtureJson(lp, sha, 'the pack checked');
  const items = { ...(isObject(fixture.items) ? fixture.items : {}), fixture: fixture.item ?? null };
  return { call: 'bake', piece: { seed: 0, packs: [lp.pack], items, assets: lp.assets }, track: fixture.track ?? [], steps: fixture.steps ?? 1 };
}

function bakeOfInterfaceFixture(lp, owner, iface, label, sha) {
  const fixture = fixtureJson(owner, sha, `which declares ${iface}`);
  const library = lp.pack.libs[label];
  const item = structuredClone(fixture.item ?? null);
  if (!isObject(library) || !isObject(item) || !isObject(item.params)) throw blocked(`${lp.folder}: ${iface}'s fixture ${sha} of ${owner.folder} can't be made a piece on ${label}`);
  const assets = { ...owner.assets, ...lp.assets };
  const held = typeof item.params.program === 'string' ? assets[item.params.program] : undefined;
  const program = held === undefined ? Buffer.alloc(0) : Buffer.from(held, 'base64');
  const under = {
    name: `${iface} under test`, version: '0', origin: 'installed',
    libs: { [label]: { asset: library.asset, exports: library.exports, fixtures: library.fixtures ?? [], needs: library.needs ?? [], implements: importedInterfaces(program) } },
  };
  item.params.links = [{ name: label, asset: library.asset }];
  const items = { ...(isObject(fixture.items) ? fixture.items : {}), fixture: item };
  const piece = { seed: 0, packs: owner === lp ? [under, lp.pack] : [under, lp.pack, owner.pack], items, assets };
  if ('controls' in fixture) piece.controls = fixture.controls;
  return { call: 'bake', piece, track: fixture.track ?? [], steps: fixture.steps ?? 1 };
}

function libraryFixtureBakes(packs, lp) {
  const runs = [];
  for (const [label, library] of Object.entries(lp.pack.libs)) {
    for (const iface of list(library.implements)) {
      const owner = packDeclaring(packs, lp, iface);
      for (const fixture of list(owner.pack.interfaces[iface].fixtures)) runs.push({ on: label, fixture, from: owner, line: bakeOfInterfaceFixture(lp, owner, iface, label, fixture) });
    }
    for (const fixture of list(library.fixtures)) runs.push({ on: label, fixture, from: lp, line: bakeOfOwnFixture(lp, fixture) });
  }
  return runs;
}

async function replyAndCompiles(logic, line, what) {
  const before = await compileCount(logic);
  const reply = await logic.send(line, what);
  const after = await compileCount(logic);
  if (before.count === null || after.count === null) throw blocked(`${logic.name} stopped answering compiles around ${what}: ${brief(after.reply)}`);
  return { reply, made: after.count - before.count };
}

async function compileReadings(logic, packs, { again = true } = {}) {
  const checks = [];
  for (const lp of packs) {
    const { reply, made } = await replyAndCompiles(logic, { call: 'pack_check', pack: lp.pack, assets: lp.assets }, `the check of ${lp.folder}`);
    if (reply.ok !== true) throw blocked(`${logic.name} refuses the check of ${lp.folder}, so its compiles can't be counted: ${brief(reply, 400)}`);
    const pieces = programAndLibraryOfEachPiece(packs, lp, reply);
    checks.push({ folder: lp.folder, readByIssue: lp.readByIssue, made, pieces: pieces.length, differentProgramAndLibraryPairs: new Set(pieces).size });
  }
  const seconds = [];
  let pair = null;
  if (again) {
    for (const lp of packs) {
      for (const run of libraryFixtureBakes(packs, lp)) {
        const what = `${run.on}'s fixture ${run.fixture} (${run.from.paths[run.fixture] ?? `an asset of ${run.from.folder}`})`;
        const line = { ...run.line, arrays: [] };
        const [one, two] = [await replyAndCompiles(logic, line, `a bake of ${what}`), await replyAndCompiles(logic, line, `a second bake of ${what}`)];
        const item = one.reply.items?.fixture;
        if (one.reply.ok !== true || two.reply.ok !== true || typeof item?.hash !== 'string' || two.reply.items?.fixture?.hash !== item.hash) throw blocked(`${logic.name} doesn't bake ${what} of ${lp.folder} twice, as its pack's check baked it: ${brief(one.reply.ok === true ? two.reply : one.reply, 400)}`);
        seconds.push({ folder: lp.folder, what, hash: item.hash, from: run.from.paths[item.program] ?? lp.paths[item.program] ?? `program ${item.program}`, first: one.made, made: two.made });
      }
    }
    const line = bakeOfBothItems();
    const [first, second] = [await replyAndCompiles(logic, line, 'the bake of two items of one program'), await replyAndCompiles(logic, line, 'a second bake of two items of one program')];
    const hashes = ['a', 'b'].map((id) => first.reply.items?.[id]?.hash);
    if (first.reply.ok !== true || second.reply.ok !== true || typeof hashes[0] !== 'string' || hashes[0] !== hashes[1]) throw blocked(`${logic.name} doesn't bake this suite's piece of two items of one program as two items of the same bytes (their rewritten programs: ${brief(hashes)}): ${brief(first.reply, 400)}`);
    pair = { hash: hashes[0], made: [first.made, second.made] };
  }
  const sum = (of) => checks.reduce((total, check) => total + of(check), 0);
  return { checks, again: seconds, pair, made: sum((c) => c.made), madeOnPacksTheIssueRead: sum((c) => (c.readByIssue ? c.made : 0)), pieces: sum((c) => c.pieces) };
}

export async function readingsUnderPlantedRunners(planted, whatIsMissingWithoutThem, packs, options) {
  const logic = openLogic(planted);
  try {
    const about = await logic.send({ call: 'about' }, 'about');
    must(about.interface === 'logic@1', `AC1 ${AC[1]}: ${logic.name} doesn't run: ${brief(about, 300)}. ${whatIsMissingWithoutThem}`);
    const first = await compileCount(logic);
    must(first.count !== null, `AC1 ${AC[1]}: no test can read how many compiles ${logic.name} counted: its compiles call answered ${brief(first.reply, 300)}, not {"ok": true, "compiles": <whole number>}. ${whatIsMissingWithoutThem}`);
    return await compileReadings(logic, packs, options);
  } finally {
    await logic.close();
  }
}

export async function compilesAtFirstAnswer(packs) {
  const core = await openCore(packs.map(({ id, dir }) => ({ id, dir })));
  try {
    const first = await core.call({ call: 'packs' });
    const rows = Array.isArray(first.reply?.packs) ? first.reply.packs : null;
    if (first.ok !== true || !rows) throw blocked(`the core's first call, packs, gave no pack rows: ${brief(first)}`);
    const left = packs.filter(({ id, manifest }) => !rows.some((row) => row.pack === id && row.version === manifest.version && row.state === 'installed'));
    if (left.length) throw blocked(`a core given ${packs.length} shipped packs didn't install ${left.map(({ folder }) => folder).join(', ')}: ${brief(rows.filter((row) => left.some(({ id }) => id === row.pack)), 600)}`);
    const answer = await core.call({ call: 'compiles' });
    const count = compileCountOf(answer);
    must(count !== null, `AC1 ${AC[1]}: a fresh canvas core with ${packs.length} shipped packs answered its first call, and its compiles call answered ${brief(answer, 300)}, not {"ok": true, "reply": {"compiles": <whole number>}}, so no test reads how many compiles it counted`);
    return count;
  } finally {
    await core.close();
  }
}

export function differentWasmAssets(packs) {
  const programs = new Set();
  for (const { dir, manifest } of packs) {
    for (const asset of list(manifest.assets)) {
      const bytes = readFileSync(join(dir, asset.path));
      if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x6d736100) programs.add(createHash('sha256').update(bytes).digest('hex'));
    }
  }
  return programs.size;
}

export function coreCountProblems({ all, rest, restPrograms, restFolders, read }) {
  const problems = [];
  if (rest > restPrograms) problems.push(`a fresh core with only the ${restFolders.length} shipped packs that carry no libraries or interfaces counted ${rest} compiles, more than the ${restPrograms} different WebAssembly programs those packs ship (${restFolders.join(', ')})`);
  const onChecks = all - rest;
  const onNewerPacks = read.made - read.madeOnPacksTheIssueRead;
  if (onChecks - onNewerPacks !== ISSUE_PROGRAMS) problems.push(`the core counted ${onChecks} compiles for the checks of the packs with libraries or interfaces (${all} with every shipped pack, less ${rest} without them); deep-logic of the same build, checking the packs the issue read first, counts ${onNewerPacks} more for the packs it didn't read, which leaves ${onChecks - onNewerPacks} where the checks of the packs the issue read compile ${ISSUE_PROGRAMS} different programs`);
  return problems;
}
