// The email channel (#65, #1582): Resend's API with your API key, which the hub adds (ctx.fetch). It only transports:
// POST /emails sends each item from `from` to `to`, acknowledged by the email's id. Email takes no answers: what it
// carries is where to answer. Each channel is a package of its own, installed alone.
type Reply = { status: number; body: any };
type Item = { thread_key: string; summary: string; link: string; answerable: string; options: { id: string; label: string }[]; refused: string | null };
type Ctx = { settings: Record<string, unknown>; fetch(request: { method: 'GET' | 'POST'; path: string; body?: unknown }): Promise<Reply> };

const subjectOf = (item: Item): string => (item.summary ? `DeepBuild: ${item.summary}` : 'DeepBuild needs you').slice(0, 200);
const textOf = (item: Item): string => [item.summary, ...(item.refused ? [`Refused: ${item.refused}`] : []), item.link].filter(Boolean).join('\n\n');

export default function (deep: any): void {
  void deep.registerChannel('email', {
    slot: 'channel@1', revision: 1, kind: 'email', provider: 'resend',
    async deliver(item: Item, ctx: Ctx) {
      let reply: Reply;
      try {
        reply = await ctx.fetch({ method: 'POST', path: '/emails', body: { from: ctx.settings.from ?? null, to: ctx.settings.to ?? null, subject: subjectOf(item), text: textOf(item) } });
      } catch {
        return { outcome: 'timed_out' };
      }
      const id = reply.body?.id;
      return reply.status === 200 && typeof id === 'string' && id ? { outcome: 'delivered', ack: id } : { outcome: 'stalled' };
    },
    async receive() {
      return { answers: [], seen: [], conflict: null };
    },
  });
}
