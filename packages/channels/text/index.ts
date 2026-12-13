// The text channel (#65, #1582): Twilio's Messages API, its Account SID as `user` and its auth token, which the hub
// adds (ctx.fetch). It only transports: POST /2010-04-01/Accounts/<user>/Messages.json texts `to` from `from` the
// item's link and nothing else, acknowledged by the message's sid. A text takes no answers. Each channel is a package
// of its own, installed alone.
type Reply = { status: number; body: any };
type Ctx = { settings: Record<string, unknown>; fetch(request: { method: 'GET' | 'POST'; path: string; form?: Record<string, string> }): Promise<Reply> };

export default function (deep: any): void {
  void deep.registerChannel('text', {
    slot: 'channel@1', revision: 1, kind: 'text', provider: 'twilio',
    async deliver(item: { link: string }, ctx: Ctx) {
      let reply: Reply;
      try {
        const path = `/2010-04-01/Accounts/${encodeURIComponent(String(ctx.settings.user ?? ''))}/Messages.json`;
        reply = await ctx.fetch({ method: 'POST', path, form: { To: String(ctx.settings.to ?? ''), From: String(ctx.settings.from ?? ''), Body: item.link } });
      } catch {
        return { outcome: 'timed_out' };
      }
      const sid = reply.body?.sid;
      return (reply.status === 200 || reply.status === 201) && typeof sid === 'string' && sid ? { outcome: 'delivered', ack: sid } : { outcome: 'stalled' };
    },
    async receive() {
      return { answers: [], seen: [], conflict: null };
    },
  });
}
