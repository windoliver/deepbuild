import { expect } from 'vitest';
import { arr, isObject, obj, onMac, sha256, show, str, type JsonObject } from '../546/helpers.ts';

export const ID = '#953.7fa9a285';
export const IFACE = 'mods.lib@1';
export const DEADLINE_MS = 18 * 60_000;

export interface Mods {
  pack: JsonObject;
  id: string;
  assets: Record<string, string>;
  iface: JsonObject;
  fixtures: string[];
  planted: string[];
  ref: { name: string; asset: string };
}

const strings = (v: JsonObject[string] | undefined, what: string): string[] => arr(v ?? [], what).map((x, i) => str(x, `${what}[${i}]`));

export function firstParty(): Mods {
  const [reply] = onMac([{ call: 'first_party' }]);
  const packs = arr(reply!['packs'], 'first_party: packs').filter(isObject);
  const names = packs.map((p) => `${String(p['name'])}@${String(p['version'])}`);
  const assets: Record<string, string> = Object.fromEntries(
    Object.entries(obj(reply!['assets'] ?? {}, 'first_party: assets')).filter((e): e is [string, string] => typeof e[1] === 'string'),
  );
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject(p['interfaces'][IFACE]));
  expect(pack, `first_party lists a first-party pack that declares ${IFACE}; it lists ${names.join(', ') || 'no pack'}`).toBeDefined();
  const id = `${String(pack!['name'])}@${String(pack!['version'])}`;
  const iface = obj((pack!['interfaces'] as JsonObject)[IFACE], `${id}: interfaces.${IFACE}`);
  const libs = obj(pack!['libs'] ?? {}, `${id}: libs`);
  const refs = Object.entries(libs).filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && e['implements'].includes(IFACE));
  expect(refs.map(([n]) => n), `${id} carries exactly one library that implements ${IFACE}, its reference library`).toHaveLength(1);
  const [name, entry] = refs[0]!;
  const asset = str((entry as JsonObject)['asset'], `${id}: libs.${name}.asset`);
  const bytes = assets[asset];
  expect(bytes !== undefined && sha256(Buffer.from(bytes, 'base64')) === asset, `first_party's assets hold ${name}'s object ${asset}: ${show(Object.keys(assets).length)} assets`).toBe(true);
  return { pack: pack!, id, assets, iface, fixtures: strings(iface['fixtures'], `${IFACE}.fixtures`), planted: strings(iface['planted'], `${IFACE}.planted`), ref: { name, asset } };
}

export function decoded(m: Mods, asset: string, what: string): JsonObject {
  const b64 = m.assets[asset];
  expect(b64, `first_party's assets hold ${what} (${asset})`).toBeDefined();
  return obj(JSON.parse(Buffer.from(b64!, 'base64').toString('utf8')), what);
}
