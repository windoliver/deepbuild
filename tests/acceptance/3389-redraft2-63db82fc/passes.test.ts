import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { after, asked, cleanup, deepAsk, defaulted, drawn, gatewayOf, promptUnread, readable, requirement, stopHub, untilBatch, world, type Ev, type World } from './helpers.ts';

const LONG = 240_000;
let w: World;
let proposal = '';

beforeAll(async () => { w = await world(); }, LONG);
afterAll(async () => {
  if (w) await stopHub(w.hub);
  await cleanup();
}, LONG);

describe('#3389.63db82fc every state and row is the one a whole pass gives', () => {
  it('#3389.63db82fc an ask batched with no session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'the batch showing the asks', () => untilBatch(w), (e) => e.kind === 'ask.batched' && JSON.stringify(e.data.asks).includes(w.asks.later))).toBe('');
  }, LONG);

  it('#3389.63db82fc an ask put off with Later leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'Later on an ask', () => w.app.call('ask.later', { ask: w.asks.later }), (e) => e.kind === 'ask.later' && e.subject === w.asks.later)).toBe('');
  }, LONG);

  it('#3389.63db82fc an ask superseded by a newer one in its thread leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'an ask superseded', () => asked(w, deepAsk('Where should the cart items live, SQLite or plain files?')), (e) => e.kind === 'ask.superseded' && e.subject === w.asks.superseded)).toBe('');
  }, LONG);

  it('#3389.63db82fc an ask answered with no session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'an ask answered', () => w.hub.cli.call('ask.answer', { ask: w.asks.later, option: 'files' }), (e) => e.kind === 'ask.answered' && e.subject === w.asks.later)).toBe('');
  }, LONG);

  it("#3389.63db82fc an answer's delivery timed out leaves the states and rows a fresh hub gives", async () => {
    try {
      expect(await after(w, "an answer's delivery timing out", () => promptUnread(w, 'Go on with the cart page.'), (e) => e.kind === 'delivery.outcome' && e.data.outcome === 'timed_out' && JSON.stringify(e.data).includes(w.asks.later.slice('ask:'.length)))).toBe('');
    } finally {
      readable(w);
    }
  }, LONG);

  it('#3389.63db82fc a verdict made under another session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, "a verdict on another session's claim", () => w.hub.cli.call('test.verdict', { session: w.a.id, claim: w.claims.verdict, outcome: 'PASS', requirements: [requirement('PASS')], ran: [] }), (e) => e.kind === 'verdict.made' && e.data.claim === w.claims.verdict && e.data.outcome === 'PASS')).toBe('');
  }, LONG);

  it('#3389.63db82fc a verdict gone stale with no session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'a verdict gone stale on a new revision of the document it read', () => drawn(w), (e) => e.kind === 'verdict.stale' && e.subject === w.stale)).toBe('');
  }, LONG);

  it('#3389.63db82fc a claim sent back under another session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, "another session's claim sent back", () => w.hub.cli.call('test.verdict', { session: w.a.id, claim: w.claims.sentBack, outcome: 'FAIL', round: 1, requirements: [requirement('FAIL')], ran: [] }), (e) => e.kind === 'claim.sent_back' && e.data.claim === w.claims.sentBack)).toBe('');
  }, LONG);

  it('#3389.63db82fc an open item opened with no session leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'an open item opened', async () => (await gatewayOf(w)).call('deep_open_item', { task: w.task, text: 'The cart has no field for a gift note yet.' }), (e) => e.kind === 'open_item.opened' && e.data.task_ref === w.task)).toBe('');
  }, LONG);

  it('#3389.63db82fc an open item closed by your answer leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'an open item closed by your waiver', () => w.hub.cli.call('ask.answer', { ask: w.asks.waiver, option: 'waive' }), (e) => e.kind === 'open_item.closed' && e.data.item === w.item)).toBe('');
  }, LONG);

  it('#3389.63db82fc an ask of no session raised leaves the states and rows a fresh hub gives', async () => {
    const change = 'Run the cart lane only when the cart folder changes.';
    expect(await after(w, 'an ask of no session raised', async () => (await gatewayOf(w)).call('deep_propose', { repo: null, target: 'rule', change, evidence: null }), (e) => {
      if (e.kind !== 'ask.created' || e.session || !String(e.data.question).includes(change)) return false;
      proposal = `ask:${e.id}`;
      return true;
    })).toBe('');
  }, LONG);

  it('#3389.63db82fc an ask of no session closed leaves the states and rows a fresh hub gives', async () => {
    expect(proposal, 'the ask of no session was raised').not.toBe('');
    expect(await after(w, 'an ask of no session closed', () => w.hub.cli.call('ask.answer', { ask: proposal, option: 'keep' }), (e) => e.kind === 'ask.answered' && e.subject === proposal)).toBe('');
  }, LONG);

  it('#3389.63db82fc deep off leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'deep off', () => w.hub.cli.call('gates.off', {}), (e: Ev) => e.kind === 'holds.watch' && e.data.cause === 'off' && e.data.on === true)).toBe('');
  }, LONG);

  it('#3389.63db82fc deep on leaves the states and rows a fresh hub gives', async () => {
    expect(await after(w, 'deep on', () => w.hub.cli.call('gates.on', {}), (e: Ev) => e.kind === 'holds.watch' && e.data.cause === 'off' && e.data.on === false)).toBe('');
  }, LONG);

  it('#3389.63db82fc an answer undone leaves the states and rows a fresh hub gives', async () => {
    await defaulted(w, w.asks.undone);
    expect(await after(w, 'an answer undone', () => w.hub.cli.call('ask.undo', { ask: w.asks.undone }), (e) => e.kind === 'default.undone' && e.subject === w.asks.undone)).toBe('');
  }, LONG);
});
