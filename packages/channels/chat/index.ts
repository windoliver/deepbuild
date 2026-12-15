// The chat channel (#65, #1582): Slack's Web API with your bot's token, which the hub adds (ctx.fetch). It only
// transports: POST /api/chat.postMessage posts each item to the channel `to` names, acknowledged by the message's ts;
// GET /api/conversations.replies reads its thread, where a reply that is an option's number, id or label is your
// answer and its Slack user the account it links. Each channel is a package of its own, installed alone.
type Reply = { status: number; body: any };
type Option = { id: string; label: string };
type Item = { thread_key: string; summary: string; link: string; answerable: string; options: Option[]; refused: string | null };
type Ctx = { settings: Record<string, unknown>; fetch(request: { method: 'GET' | 'POST'; path: string; body?: unknown }): Promise<Reply> };
type Thread = { ts: string; options: Option[]; heard: Set<string> };
const threads = new Map<string, Thread>();
const KEPT = 200;
const QUIET_MS = 2000;
let readAt = 0;
let turn = 0;

function words(item: Item): string {
  const answer = item.answerable === 'answer' ? [item.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n'), 'Reply in this thread with a number.'] : [];
  return [item.summary, ...(item.refused ? [`Refused: ${item.refused}`] : []), ...answer, item.link].filter(Boolean).join('\n');
}
function optionOf(text: string, options: Option[]): Option | undefined {
  const said = text.trim().toLowerCase().replace(/[.!]+$/, '');
  const n = Number(said);
  if (Number.isInteger(n) && n >= 1 && n <= options.length) return options[n - 1];
  return options.find((o) => o.id.toLowerCase() === said || o.label.toLowerCase() === said);
}

export default function (deep: any): void {
  void deep.registerChannel('chat', {
    slot: 'channel@1', revision: 1, kind: 'chat', provider: 'slack',
    async deliver(item: Item, ctx: Ctx) {
      const thread = threads.get(item.thread_key);
      let reply: Reply;
      try {
        reply = await ctx.fetch({ method: 'POST', path: '/api/chat.postMessage', body: { channel: ctx.settings.to ?? null, text: words(item), ...(thread ? { thread_ts: thread.ts } : {}) } });
      } catch {
        return { outcome: 'timed_out' };
      }
      const ts = reply.status === 200 && reply.body?.ok === true ? reply.body.ts : undefined;
      if (typeof ts !== 'string' || !ts) return { outcome: 'stalled' };
      threads.delete(item.thread_key);
      threads.set(item.thread_key, { ts: thread?.ts ?? ts, options: item.answerable === 'answer' ? item.options : [], heard: thread?.heard ?? new Set([ts]) });
      for (const key of [...threads.keys()].slice(0, Math.max(0, threads.size - KEPT))) threads.delete(key);
      return { outcome: 'delivered', ack: ts };
    },
    async receive(ctx: Ctx) {
      const open = [...threads].filter(([, t]) => t.options.length);
      if (!open.length || Date.now() - readAt < QUIET_MS) return { answers: [], seen: [], conflict: null };
      readAt = Date.now();
      const [key, thread] = open[turn++ % open.length]!;
      const reply = await ctx.fetch({ method: 'GET', path: `/api/conversations.replies?channel=${encodeURIComponent(String(ctx.settings.to ?? ''))}&ts=${encodeURIComponent(thread.ts)}` });
      if (reply.status !== 200 || reply.body?.ok !== true) return { answers: [], seen: [], conflict: null };
      const answers: { thread_key: string; answer: string; account_link_id: string }[] = [];
      let seen = false;
      for (const m of Array.isArray(reply.body.messages) ? reply.body.messages : []) {
        if (typeof m?.ts !== 'string' || thread.heard.has(m.ts) || typeof m.user !== 'string' || m.bot_id) continue;
        thread.heard.add(m.ts);
        seen = true;
        const option = optionOf(String(m.text ?? ''), thread.options);
        if (option) answers.push({ thread_key: key, answer: option.id, account_link_id: m.user });
      }
      return { answers, seen: seen ? [key] : [], conflict: null };
    },
  });
}
