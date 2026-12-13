import { blocked, brief, isObject, list } from '../3529/common.mjs';
import { bakeOfBothItems } from '../3529/items.mjs';
import { assetName, compileCount, logicPacks } from '../3529/logic.mjs';

export { ISSUE, PACK_FOLDERS_THE_ISSUE_READ, compileCount, compiledAgainProblems, countsByPack, firstProgramNamed, logicPacks, openLogic, shippedPacks } from '../3529/logic.mjs';

async function replyAndCompiles(logic, line, what) {
  const before = await compileCount(logic);
  const reply = await logic.send(line, what);
  const after = await compileCount(logic);
  if (before.count === null || after.count === null) throw blocked(`${logic.name} stopped answering compiles around ${what}: ${brief(after.reply)}`);
  return { reply, made: after.count - before.count };
}

function packDeclaring(shipped, lp, iface) {
  if (isObject(lp.pack.interfaces[iface])) return lp;
  const declaring = shipped.filter((other) => isObject(other.pack.interfaces[iface]));
  if (declaring.length !== 1) throw blocked(`${lp.folder} runs fixtures of ${iface}, which ${declaring.length ? `${declaring.length} shipped packs declare (${declaring.map(({ folder }) => folder).join(', ')})` : 'no shipped pack declares'}, so there is no one pack to look its fixtures up in`);
  return declaring[0];
}

function fixtureJson(holder, sha) {
  const held = holder.assets[sha];
  if (held === undefined) throw blocked(`${holder.folder} carries no asset ${sha} for a fixture it names`);
  return JSON.parse(Buffer.from(held, 'base64').toString('utf8'));
}

const programOf = (holder, fixture) => fixtureJson(holder, fixture).item?.params?.program ?? `the program of ${fixture}`;

function programAndLibraryOfEachPiece(lp, reply, shipped) {
  if (reply.ok !== true || !Array.isArray(reply.libraries) || !Array.isArray(reply.interfaces)) throw blocked(`the check of ${lp.folder} lists no libraries and interfaces: ${brief(reply)}`);
  const pieces = [];
  for (const row of reply.interfaces) {
    const declared = lp.pack.interfaces[row.label ?? row.name];
    if (!isObject(declared)) throw blocked(`the check of ${lp.folder} lists an interface its pack.json doesn't declare: ${brief(row, 200)}`);
    for (const judged of list(row.judged)) {
      const failed = list(declared.fixtures).indexOf(judged.fails);
      if (failed < 0) throw blocked(`the check of ${lp.folder} doesn't say which of ${row.name}'s fixtures its planted library ${judged.planted} failed (${brief(judged.fails)}), so the fixtures it ran can't be counted`);
      for (const fixture of declared.fixtures.slice(0, failed + 1)) pieces.push(`${programOf(lp, fixture)} on ${judged.planted}`);
    }
    for (const twin of list(row.kit)) pieces.push(`${programOf(lp, twin.example)} on ${twin.planted}`);
  }
  for (const library of reply.libraries) {
    const asset = lp.pack.libs[library.name]?.asset ?? library.hash;
    for (const implemented of list(library.interfaces)) {
      const holder = packDeclaring(shipped, lp, implemented.interface);
      for (const record of list(implemented.fixtures)) if (record.ran === true) pieces.push(`${programOf(holder, record.fixture)} on ${asset}`);
    }
    for (const record of list(library.fixtures)) {
      if (record.ran !== true) continue;
      const links = list(fixtureJson(lp, record.fixture).item?.params?.links).map((link) => link.asset).join(' and ');
      pieces.push(`${programOf(lp, record.fixture)} on ${links}`);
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
  const fixture = fixtureJson(lp, sha);
  const items = { ...(isObject(fixture.items) ? fixture.items : {}), fixture: fixture.item ?? null };
  return { call: 'bake', piece: { seed: 0, packs: [lp.pack], items, assets: lp.assets }, track: fixture.track ?? [], steps: fixture.steps ?? 1 };
}

function bakeOfInterfaceFixture(lp, holder, iface, label, sha) {
  const fixture = fixtureJson(holder, sha);
  const assets = { ...holder.assets, ...lp.assets };
  const library = lp.pack.libs[label];
  const item = structuredClone(fixture.item ?? null);
  if (!isObject(library) || !isObject(item) || !isObject(item.params)) throw blocked(`${lp.folder}: ${iface}'s fixture ${assetName(holder, sha)} can't be made a piece on ${label}`);
  const held = typeof item.params.program === 'string' ? assets[item.params.program] : undefined;
  const program = held === undefined ? Buffer.alloc(0) : Buffer.from(held, 'base64');
  const under = {
    name: `${iface} under test`, version: '0', origin: 'installed',
    libs: { [label]: { asset: library.asset, exports: library.exports, fixtures: library.fixtures ?? [], needs: library.needs ?? [], implements: importedInterfaces(program) } },
  };
  item.params.links = [{ name: label, asset: library.asset }];
  const items = { ...(isObject(fixture.items) ? fixture.items : {}), fixture: item };
  const piece = { seed: 0, packs: [under, lp.pack], items, assets };
  if ('controls' in fixture) piece.controls = fixture.controls;
  return { call: 'bake', piece, track: fixture.track ?? [], steps: fixture.steps ?? 1 };
}

function libraryFixtureBakes(lp, shipped) {
  const runs = [];
  for (const [label, library] of Object.entries(lp.pack.libs)) {
    for (const iface of list(library.implements)) {
      const holder = packDeclaring(shipped, lp, iface);
      for (const fixture of list(holder.pack.interfaces[iface].fixtures)) runs.push({ on: label, holder, fixture, line: bakeOfInterfaceFixture(lp, holder, iface, label, fixture) });
    }
    for (const fixture of list(library.fixtures)) runs.push({ on: label, holder: lp, fixture, line: bakeOfOwnFixture(lp, fixture) });
  }
  return runs;
}

export async function compileReadings(logic, packs, { again = true } = {}) {
  const shipped = logicPacks();
  const checks = [];
  for (const lp of packs) {
    const { reply, made } = await replyAndCompiles(logic, { call: 'pack_check', pack: lp.pack, assets: lp.assets }, `the check of ${lp.folder}`);
    if (reply.ok !== true) throw blocked(`${logic.name} refuses the check of ${lp.folder}, so its compiles can't be counted: ${brief(reply, 400)}`);
    const pieces = programAndLibraryOfEachPiece(lp, reply, shipped);
    checks.push({ folder: lp.folder, readByIssue: lp.readByIssue, made, pieces: pieces.length, differentProgramAndLibraryPairs: new Set(pieces).size });
  }
  const seconds = [];
  let pair = null;
  if (again) {
    for (const lp of packs) {
      for (const run of libraryFixtureBakes(lp, shipped)) {
        const what = `${run.on}'s fixture ${assetName(run.holder, run.fixture)}`;
        const line = { ...run.line, arrays: [] };
        const [one, two] = [await replyAndCompiles(logic, line, `a bake of ${what}`), await replyAndCompiles(logic, line, `a second bake of ${what}`)];
        const item = one.reply.items?.fixture;
        if (one.reply.ok !== true || two.reply.ok !== true || typeof item?.hash !== 'string' || two.reply.items?.fixture?.hash !== item.hash) throw blocked(`${logic.name} doesn't bake ${what} of ${lp.folder} twice, as its pack's check baked it: ${brief(one.reply.ok === true ? two.reply : one.reply, 400)}`);
        seconds.push({ folder: lp.folder, what, hash: item.hash, from: lp.paths[item.program] ?? run.holder.paths[item.program] ?? `program ${item.program}`, first: one.made, made: two.made });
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
