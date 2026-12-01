import { billingMode } from './record.js';
import type { Cost } from './types.js';
import { countTexts } from './usage.js';

type Channel = 'plan' | 'API key' | 'Bedrock' | 'Vertex' | 'not recorded';
interface Tokens { input: number; output: number; cache_write: number; cache_read: number }
interface Message { at: number; model: string; tokens: number }
export interface UsageSession {
  session: string;
  agent: string;
  account: string | null;
  start: { route: Record<string, boolean>; billing: Record<string, boolean> } | null;
  transcripts: readonly string[];
}
export interface WindowReading { account: string; window: 'five_hour' | 'seven_day'; used_percent: number; resets_at: number; at: number }
interface Counted { tokens: Tokens; turns: { turn: string; tokens: Tokens | 'not captured' }[]; cost: Cost; messages: Message[] }

const FIVE_HOURS = 5 * 3_600_000;
const NOT_CAPTURED = 'not captured';
const zero = (): Tokens => ({ input: 0, output: 0, cache_write: 0, cache_read: 0 });
const plus = (a: Tokens, b: Tokens): Tokens => ({ input: a.input + b.input, output: a.output + b.output, cache_write: a.cache_write + b.cache_write, cache_read: a.cache_read + b.cache_read });
const minus = (a: Tokens, b: Tokens): Tokens => ({ input: a.input - b.input, output: a.output - b.output, cache_write: a.cache_write - b.cache_write, cache_read: a.cache_read - b.cache_read });
const sum = (t: Tokens): number => t.input + t.output + t.cache_write + t.cache_read;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const grouped = (n: number): string => n.toLocaleString('en-US');
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const dollars = (usd: number): string => `$${usd.toFixed(usd < 1 ? 4 : 2)}`;
const percentText = (n: number): string => String(n >= 1 ? Math.round(n) : Number(n.toPrecision(2)));

function codexCounts(usage: unknown): Tokens | undefined {
  if (!isObj(usage) || typeof usage.input_tokens !== 'number') return undefined;
  const cached = whole(usage.cached_input_tokens);
  return { input: whole(usage.input_tokens) - cached, output: whole(usage.output_tokens), cache_write: whole(usage.cache_write_input_tokens), cache_read: cached };
}

function countCodex(rollouts: readonly string[]): Counted {
  const turns = new Map<string, { tokens: Tokens; spent: boolean; torn: boolean }>();
  const messages: Message[] = [];
  let total = zero();
  let before: Tokens | undefined;
  let current: { tokens: Tokens; spent: boolean; torn: boolean } | undefined;
  let model = 'unknown';
  for (const rollout of rollouts) {
    before = undefined;
    for (const text of rollout.split('\n')) {
      if (!text.trim()) continue;
      let e: unknown;
      try { e = JSON.parse(text); } catch { if (current) current.torn = true; continue; }
      if (!isObj(e) || !isObj(e.payload)) continue;
      const { payload } = e;
      if (e.type === 'turn_context' && typeof payload.turn_id === 'string') {
        if (typeof payload.model === 'string' && payload.model) model = payload.model;
        current = turns.get(payload.turn_id) ?? { tokens: zero(), spent: false, torn: false };
        turns.set(payload.turn_id, current);
      }
      if (e.type !== 'event_msg' || payload.type !== 'token_count' || !isObj(payload.info)) continue;
      const running = codexCounts(payload.info.total_token_usage);
      const last = codexCounts(payload.info.last_token_usage);
      if (!running) continue;
      const grown = before ? minus(running, before) : last;
      before = running;
      if (!grown || sum(grown) <= 0) continue;
      total = plus(total, grown);
      messages.push({ at: typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : NaN, model, tokens: sum(grown) });
      if (current) { current.tokens = plus(current.tokens, grown); current.spent = true; }
    }
  }
  return { tokens: total, turns: [...turns].map(([turn, t]) => ({ turn, tokens: t.spent && !t.torn ? t.tokens : NOT_CAPTURED })), cost: { basis: 'unpriced' }, messages };
}

function countClaude(texts: readonly string[]): Counted {
  const { totals, turns, cost, messages } = countTexts(texts);
  if (!texts.length) return { tokens: zero(), turns: [{ turn: 'transcript', tokens: NOT_CAPTURED }], cost, messages };
  return { tokens: { input: totals.input, output: totals.output, cache_write: totals.cache_write, cache_read: totals.cache_read }, turns: turns.map((t) => ({ turn: t.turn, tokens: t.usage ?? NOT_CAPTURED })), cost, messages };
}

function channelOf(s: UsageSession): { on_plan: boolean; channel: Channel } {
  if (!s.start) return { on_plan: false, channel: 'not recorded' };
  const { route, billing } = s.start;
  const on_plan = !Object.values(route).some(Boolean);
  if (route.CLAUDE_CODE_USE_BEDROCK) return { on_plan, channel: 'Bedrock' };
  if (route.CLAUDE_CODE_USE_VERTEX) return { on_plan, channel: 'Vertex' };
  if (!on_plan) return { on_plan, channel: 'not recorded' };
  const mode = billingMode({ id: s.session, kind: 'session.start', ts: 0, session: s.session, data: { agent: s.agent, billing } });
  return { on_plan, channel: mode === 'api_key' ? 'API key' : mode === 'plan' ? 'plan' : 'not recorded' };
}

const count = (s: UsageSession): Counted => (s.agent === 'codex' && s.transcripts.length ? countCodex(s.transcripts) : countClaude(s.transcripts));
const countsToward = (s: { on_plan: boolean; channel: Channel }): boolean => s.on_plan && s.channel === 'plan';
const tokenText = (t: Tokens): string => `${grouped(t.input)} in · ${grouped(t.output)} out · ${grouped(t.cache_write)} cache write · ${grouped(t.cache_read)} cache read`;

export function taskUsage(task: string, sessions: readonly UsageSession[], options: { rates?: Record<string, number> } = {}) {
  const money = new Map<Channel, { usd: number; priced: boolean; unpriced: boolean; at_least: boolean }>();
  let tokens = zero();
  let notCaptured = 0;
  let windowShare: number | null = 0;
  let shareShort = false;
  const rows = sessions.map((s) => {
    const counted = count(s);
    const { on_plan, channel } = channelOf(s);
    const missing = counted.turns.filter((t) => t.tokens === NOT_CAPTURED).length;
    tokens = plus(tokens, counted.tokens);
    notCaptured += missing;
    if (countsToward({ on_plan, channel })) {
      if (missing) shareShort = true;
      for (const m of counted.messages) {
        const rate = options.rates?.[m.model];
        windowShare = windowShare === null || !rate ? null : windowShare + m.tokens / rate;
      }
    }
    const spent = money.get(channel) ?? { usd: 0, priced: false, unpriced: false, at_least: false };
    const usd = 'usd' in counted.cost ? counted.cost.usd : null;
    const priced = usd !== null;
    money.set(channel, { usd: spent.usd + (usd ?? 0), priced: spent.priced || priced, unpriced: spent.unpriced || !priced, at_least: spent.at_least || missing > 0 || (counted.cost.basis === 'estimated' && counted.cost.at_least === true) });
    const line = [s.session, channel, `${tokenText(counted.tokens)}, exact`, ...(on_plan ? [] : ['not on a plan']), ...(missing ? [`${plural(missing, 'turn')} ${NOT_CAPTURED}`] : [])].join(' · ');
    return { session: s.session, on_plan, channel, tokens: { ...counted.tokens, exact: true as const }, not_captured: missing, turns: counted.turns, line };
  });
  const share = windowShare === null || !options.rates ? null : { window: 'five_hour' as const, percent: windowShare, estimate: true as const, text: `${shareShort ? 'at least ' : ''}about ${percentText(windowShare)}% of the 5-hour window, an estimate` };
  const moneyLines = [...money].map(([channel, m]) => {
    const basis = channel === 'API key' ? 'charged' as const : 'estimate' as const;
    const amount = `${m.at_least || m.unpriced ? 'at least ' : ''}${dollars(m.usd)}`;
    const priced = basis === 'charged' ? `${amount} charged, at list prices` : `${amount} at API prices, an estimate`;
    const said = `${m.priced ? priced : 'not priced'}${m.priced && m.unpriced ? ', some of it not priced' : ''}${channel === 'plan' ? ', not a charge' : ''}`;
    return { channel, basis, usd: m.priced ? m.usd : null, text: `${channel}: ${said}` };
  });
  const total = `${tokenText(tokens)}, exact${notCaptured ? `; ${plural(notCaptured, 'turn')} ${NOT_CAPTURED}` : ''}`;
  return { task, tokens: { ...tokens, exact: true as const }, not_captured: notCaptured, sessions: rows, share, money: moneyLines, lines: [total, ...moneyLines.map((m) => m.text)] };
}

export function accountWindows(account: string, sessions: readonly UsageSession[], readings: readonly WindowReading[]) {
  const messages = sessions.filter((s) => s.account === account && countsToward(channelOf(s))).flatMap((s) => count(s).messages.map((m) => ({ ...m, session: s.session })));
  const five = readings.filter((r) => r.account === account && r.window === 'five_hour').sort((a, b) => a.at - b.at);
  const latest = five.at(-1);
  const inWindow = latest ? messages.filter((m) => m.at >= latest.resets_at - FIVE_HOURS && m.at < latest.resets_at) : [];
  const learned = new Map<string, { tokens: number; rise: number }>();
  for (let i = 1; i < five.length; i++) {
    const [from, to] = [five[i - 1]!, five[i]!];
    const rise = to.used_percent - from.used_percent;
    if (from.resets_at !== to.resets_at || rise <= 0) continue;
    const between = messages.filter((m) => m.at > from.at && m.at <= to.at);
    const models = new Set(between.map((m) => m.model));
    if (models.size !== 1) continue;
    const [model] = models;
    const seen = learned.get(model!) ?? { tokens: 0, rise: 0 };
    learned.set(model!, { tokens: seen.tokens + between.reduce((n, m) => n + m.tokens, 0), rise: seen.rise + rise });
  }
  return {
    account,
    five_hour: latest ? { tokens: inWindow.reduce((n, m) => n + m.tokens, 0), sessions: [...new Set(inWindow.map((m) => m.session))] } : null,
    rates: Object.fromEntries([...learned].map(([model, l]) => [model, l.tokens / l.rise])),
  };
}
