import { describe, expect, it } from 'vitest';
import {
  AC, ALPHA, CAPTION, DOC, FULL, LOUDNESS, TIMEOUT, TONE_LUFS, approvals, blockedUnless, broadcastUs, coded, errors, fieldOf, isObject, mixLoudness, mixedTo, packOf,
  packState, packsRun, present, refusalFailures, registryOf, requirementOf, rowOf, show, sourceOf, toneAsset, unsourced, useShow, useTemp,
  type JsonObject, type Pack, type Refusal,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const REQ = 'req-loudness';
const PACKS: JsonObject = { call: 'packs' };
const REGISTRIES: JsonObject = { call: 'registries' };
const near = (v: unknown, want: number, band: number): boolean => typeof v === 'number' && Math.abs(v - want) <= band;
const claimOn = (doc: string, entry?: string): JsonObject =>
  ({ session: ALPHA, deliverables: [doc], requirements: entry ? [{ id: REQ, check: { kind: 'mix.loudness', entry } }] : [] });
const verdictOf = (claim: string): JsonObject => ({ call: 'verdict', claim });

function filmsAt(evidence: string, pack: Pack): { quiet: JsonObject; loud: JsonObject } {
  const tone = toneAsset(evidence);
  const [quiet, loud] = [mixedTo(tone, -24, pack), mixedTo(tone, TONE_LUFS, pack)];
  const [low, high] = [mixLoudness(shows.bin(FULL), evidence, quiet, 'the film mixed to −24 LUFS'), mixLoudness(shows.bin(FULL), evidence, loud, 'the film at −20 LUFS')];
  blockedUnless(near(low, -24, 0.1) && near(high, -20, 0.1), `the fixture films' mixes read −24 and −20 LUFS by media_mix and the loudness bake, within 0.1 LU: they read ${low} and ${high}`);
  return { quiet, loud };
}

const SHIPPED: Record<string, JsonObject> = {
  r128: { integrated: { target: -23, tolerance: 0.2 }, true_peak: { max: -1 }, max_s: { max: -18, up_to: 120 } },
  streaming: { integrated: { target: -14, tolerance: 1 }, true_peak: { max: -1, above: { integrated: -14, max: -2 } } },
  podcast: { integrated: { target: -16, tolerance: 1 }, true_peak: { max: -1 } },
};

describe(`${AC[1]} loudness and caption profiles are rows of data that packs fill, each value with its source`, () => {
  it(`${AC[1]} ${LOUDNESS} and ${CAPTION} are registries the media module declares for modules, first-party packs and packs, binding author; r128, streaming, podcast and netflix-en-adult are their first-party rows, each target and each rule beside one with a page and the date it was read`, () => {
    const [reply] = packsRun(shows.bin(FULL), temp(), {}, [REGISTRIES], 'the registries');
    for (const name of [LOUDNESS, CAPTION]) {
      const r = registryOf(reply!, name);
      const fill = Array.isArray(r['fill']) ? [...r['fill']].map(String).sort() : [];
      expect({ owner: r['owner'], fill, resolve: r['resolve'], binds: r['binds'] }, `${name} is declared by the media module as {fill: [module, first_party_pack, pack], resolve: check, binds: author}`)
        .toEqual({ owner: 'media', fill: ['first_party_pack', 'module', 'pack'], resolve: 'check', binds: 'author' });
    }
    const loudness = registryOf(reply!, LOUDNESS);
    for (const [name, targets] of Object.entries(SHIPPED)) {
      const row = rowOf(loudness, name);
      expect(row['origin'], `the shipped row ${name} is first-party: ${show(row)}`).toBe('first_party');
      expect(isObject(row['value']) ? row['value']['targets'] : undefined, `${name}'s targets are the shipped ones: ${show(row['value'])}`).toEqual(targets);
      expect(unsourced(row['value']), `every target of ${name}, and every rule beside one, has a source naming it with its page and the date it was read: ${show(row['value'])}`).toEqual([]);
    }
    const adult = rowOf(registryOf(reply!, CAPTION), 'netflix-en-adult');
    const value = isObject(adult['value']) ? adult['value'] : {};
    const targets = isObject(value['targets']) ? value['targets'] : {};
    expect(adult['origin'], `the shipped row netflix-en-adult is first-party: ${show(adult)}`).toBe('first_party');
    expect(targets, `netflix-en-adult holds 42 characters a line, 2 lines, 20 characters a second, at most 7 s and 2-frame gaps: ${show(value)}`)
      .toMatchObject({ max_chars: 42, max_lines: 2, max_cps: 20, max_dur: 7, gap_frames: 2 });
    expect(near(targets['min_dur'], 5 / 6, 0.001), `netflix-en-adult's min_dur is 5/6 s: ${show(targets['min_dur'])}`).toBe(true);
    expect(Array.isArray(value['locales']) && value['locales'].includes('en'), `netflix-en-adult names its locales, en among them: ${show(value['locales'])}`).toBe(true);
    expect(unsourced(value, []), `every limit of netflix-en-adult has a source naming it with its page and the date it was read: ${show(value)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a pack's row broadcast_us {integrated: −24 ± 2 LU, true_peak: ≤ −2 dBTP}, a source for each value, holds the film mixed to −24 LUFS and fails the one at −20, naming integrated alone with its reading; a claim on that film whose definition doesn't name the row is not held to it`, () => {
    const evidence = temp();
    const pack = packOf(temp(), 'test', 'delivery', { [LOUDNESS]: [broadcastUs('delivery')] });
    const { quiet, loud } = filmsAt(evidence, pack);
    const claims = { 'claim-quiet': claimOn(DOC.a, 'delivery.broadcast_us'), 'claim-loud': claimOn(DOC.b, 'delivery.broadcast_us'), 'claim-unnamed': claimOn(DOC.b) };
    const [packs, listed, shownQuiet, shownLoud, held, failed, unnamed] = packsRun(shows.bin(FULL), evidence, { packs: [pack], claims },
      [PACKS, REGISTRIES, present(DOC.a, quiet), present(DOC.b, loud), verdictOf('claim-quiet'), verdictOf('claim-loud'), verdictOf('claim-unnamed')], 'the two films under the pack\'s row');
    expect(packState(packs!, pack), `${pack.at} installs: its row passes the kit at pack check`).toMatchObject({ state: 'installed' });
    expect(rowOf(registryOf(listed!, LOUDNESS), 'delivery.broadcast_us')['origin'], 'the row a pack fills is listed with origin pack').toBe('pack');
    expect([shownQuiet!['outcome'], shownLoud!['outcome']], `both films are presented: ${show(shownQuiet, 600)} ${show(shownLoud, 600)}`).toEqual(['presented', 'presented']);

    const holds = requirementOf(held!, REQ);
    expect([holds['result'], errors(holds, 'mix.loudness')], `the row holds the film mixed to −24 LUFS: ${show(holds)}`).toEqual(['PASS', []]);

    const fails = requirementOf(failed!, REQ);
    const outside = errors(fails, 'mix.loudness');
    expect([fails['result'], outside.map((i) => fieldOf(i, 'measure'))], `the row fails the film at −20 LUFS with one mix.loudness error, naming integrated: ${show(fails)}`).toEqual(['FAIL', ['integrated']]);
    expect(near(fieldOf(outside[0]!, 'reading'), -20, 0.1), `the error gives the film's own reading, −20 LUFS, read before any gain: ${show(outside[0])}`).toBe(true);
    expect([fieldOf(outside[0]!, 'target'), fieldOf(outside[0]!, 'tolerance')], `the error gives the row's target and tolerance: ${show(outside[0])}`).toEqual([-24, 2]);

    expect([coded(unnamed!, 'mix.loudness'), (Array.isArray(unnamed!['requirements']) ? unnamed!['requirements'] : []).filter((r) => isObject(r) && r['kind'] === 'mix.loudness')],
      `the claim that names no row gets no mix.loudness row or issue for the −20 film: ${show(unnamed, 1500)}`).toEqual([[], []]);
  }, TIMEOUT);

  it(`${AC[1]} a row with a target and no source is refused at pack check by the rule sourced, the error naming ${LOUDNESS}, the row and targets/true_peak and not the target it sources; so is a caption row's limit with no source; a source with no date and a target on a measure the registry doesn't hold are refused, naming the registry and the row`, () => {
    const root = temp();
    const sourced = packOf(root, 'test', 'delivery', { [LOUDNESS]: [broadcastUs('delivery')] });
    const row = (pack: string, change: JsonObject): JsonObject => ({ ...broadcastUs(pack), ...change });
    const limits = { max_chars: 42, max_lines: 2, max_cps: 17, min_dur: 5 / 6, max_dur: 7, gap_frames: 2 };
    const cases: { pack: Pack; want: Refusal }[] = [
      {
        pack: packOf(root, 'test', 'nosource', { [LOUDNESS]: [row('nosource', { sources: [sourceOf('integrated')] })] }),
        want: { registry: LOUDNESS, row: 'nosource.broadcast_us', names: ['targets/true_peak'], rule: 'sourced', spared: 'targets/integrated' },
      },
      {
        pack: packOf(root, 'test', 'kids', { [CAPTION]: [{ name: 'kids.en_kids', locales: ['en'], targets: limits, sources: Object.keys(limits).filter((k) => k !== 'max_cps').map(sourceOf) }] }),
        want: { registry: CAPTION, row: 'kids.en_kids', names: ['targets/max_cps'], rule: 'sourced', spared: 'targets/max_chars' },
      },
      {
        pack: packOf(root, 'test', 'nodate', { [LOUDNESS]: [row('nodate', { sources: [sourceOf('integrated'), { value: 'true_peak', page: sourceOf('true_peak')['page']! }] })] }),
        want: { registry: LOUDNESS, row: 'nodate.broadcast_us', names: [] },
      },
      {
        pack: packOf(root, 'test', 'measure', { [LOUDNESS]: [row('measure', { targets: { integrated: { target: -24, tolerance: 2 }, true_peak: { max: -2 }, dialogue: { max: -27 } }, sources: ['integrated', 'true_peak', 'dialogue'].map(sourceOf) })] }),
        want: { registry: LOUDNESS, row: 'measure.broadcast_us', names: ['dialogue'] },
      },
    ];
    const [packs] = packsRun(shows.bin(FULL), temp(), { packs: [sourced, ...cases.map((c) => c.pack)] }, [PACKS], 'the pack check of each row');
    expect(packState(packs!, sourced), `the control ${sourced.at}, a source for each value, installs`).toMatchObject({ state: 'installed' });
    for (const c of cases) expect(refusalFailures(packState(packs!, c.pack), c.pack, c.want), `the pack check of ${c.want.row}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the same row in a pack installed through the working agent's session is listed with origin agent, and the requirement only it covers stays INCONCLUSIVE, the film inside the row, with one approval ask naming the requirement, ${LOUDNESS} and the row`, () => {
    const evidence = temp();
    const pack = packOf(temp(), 'alpha', 'agentmix', { [LOUDNESS]: [broadcastUs('agentmix')] });
    const { quiet } = filmsAt(evidence, pack);
    const claims = { 'claim-own': claimOn(DOC.a, 'agentmix.broadcast_us') };
    const [installed, listed, shown, verdict] = packsRun(shows.bin(FULL), evidence, { claims },
      [{ call: 'install_pack', id: pack.id, dir: pack.dir, session: ALPHA }, REGISTRIES, present(DOC.a, quiet), verdictOf('claim-own')], 'the film under the working agent\'s own row');
    expect(installed!['outcome'], `the working agent's pack installs: ${show(installed)}`).toBe('installed');
    expect(rowOf(registryOf(listed!, LOUDNESS), 'agentmix.broadcast_us')['origin'], 'the row the working agent wrote is listed with origin agent').toBe('agent');
    expect(shown!['outcome'], `the film is presented: ${show(shown, 600)}`).toBe('presented');
    const own = requirementOf(verdict!, REQ);
    expect([own['result'], errors(own, 'mix.loudness')], `the requirement only the agent's own row covers is INCONCLUSIVE, with no reading outside the row: ${show(own)}`).toEqual(['INCONCLUSIVE', []]);
    expect(verdict!['result'], 'the claim never reads PASS on it').not.toBe('PASS');
    const asked = approvals(verdict!);
    expect(asked.length, `the verdict carries one approval ask: ${show(verdict!['asks'] ?? null)}`).toBe(1);
    expect([REQ, LOUDNESS, 'agentmix.broadcast_us'].filter((n) => !JSON.stringify(asked[0]).includes(n)), `the ask names the requirement, the registry and the row: ${show(asked[0])}`).toEqual([]);
  }, TIMEOUT);
});
