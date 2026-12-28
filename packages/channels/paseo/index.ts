// The paseo channel (#65, #1582): Needs you in paseo's phone and desktop apps, through DeepBuild's paseo plugin, which
// listens on this channel's api and draws a plan's steps (#1580). Paseo signs no answer yet, so this is no device: an
// answer carries the paseo daemon's server ID as its account link, and authority asks arrive view only. It only
// transports, its provider calls the hub's (ctx.fetch): POST /needs-you delivers an item, acknowledged by the plugin;
// GET /needs-you/answers reads what you answered or saw. Each channel is a package of its own, installed alone.
type Reply = { status: number; body: any };
type Ctx = { settings: Record<string, unknown>; fetch(request: { method: 'GET' | 'POST'; path: string; body?: unknown }): Promise<Reply> };
let cursor: string | undefined;

export default function (deep: any): void {
  void deep.registerChannel('paseo', {
    slot: 'channel@1', revision: 1, kind: 'chat', provider: 'paseo', steps: true,
    async deliver(item: unknown, ctx: Ctx) {
      let reply: Reply;
      try {
        reply = await ctx.fetch({ method: 'POST', path: '/needs-you', body: { item } });
      } catch {
        return { outcome: 'timed_out' };
      }
      const ack = reply.body?.ack;
      return reply.status === 200 && typeof ack === 'string' && ack ? { outcome: 'delivered', ack } : { outcome: 'stalled' };
    },
    async receive(ctx: Ctx) {
      const reply = await ctx.fetch({ method: 'GET', path: cursor === undefined ? '/needs-you/answers' : `/needs-you/answers?after=${encodeURIComponent(cursor)}` });
      if (reply.status !== 200) return { answers: [], seen: [], conflict: null };
      const body = reply.body ?? {};
      if (typeof body.cursor === 'string') cursor = body.cursor;
      const answers = (Array.isArray(body.answers) ? body.answers : []).map((a: any) => ({
        thread_key: String(a?.thread_key ?? ''), answer: String(a?.answer ?? ''),
        ...(typeof a?.account === 'string' ? { account_link_id: a.account } : {}),
      }));
      return { answers, seen: Array.isArray(body.seen) ? body.seen.map(String) : [], conflict: null };
    },
  });
}
