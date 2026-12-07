import { excerpt, historyKey, type Restored } from './waits.js';
import type { Obj } from './hub-shared.js';

export async function waitsFromRecord(raw: (query: string) => Promise<unknown>): Promise<{ history: [string, number][]; sessions: Restored[] }> {
  const events = (await raw(`SELECT e.session_id AS session, e.kind, e.ts, e.data, s.agent, s.worktree FROM events e JOIN sessions s ON s.id = e.session_id
    WHERE e.kind IN ('user.ask', 'agent.stop', 'session.end', 'tool.before', 'tool.after', 'session.reading', 'call.overrun') AND e.log_pos > (SELECT COALESCE(MAX(log_pos), 0) - 20000 FROM events) ORDER BY e.log_pos`)) as { session: string; kind: string; ts: number; data: string | Obj; agent: string | null; worktree: string | null }[];
  const history: [string, number][] = [];
  const befores = new Map<string, { ts: number; key: string }>();
  const state = new Map<string, Restored>();
  for (const e of events) {
    const d = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as Obj;
    let r = state.get(e.session);
    if (!r) state.set(e.session, r = { session: e.session, agent: e.agent ?? 'agent', cwd: e.worktree ?? '', lastLine: e.ts, open: [] });
    const call = typeof d.call === 'string' ? d.call : undefined;
    switch (e.kind) {
      case 'user.ask':
        if (d.from === 'person' || !r.turnStart) { r.ask = excerpt(String(d.text ?? ''), 40) || 'your prompt'; r.turnStart = e.ts; }
        r.lastLine = e.ts;
        r.open = [];
        break;
      case 'agent.stop': if (typeof d.child !== 'string') { r.lastLine = e.ts; r.open = []; } break;
      case 'session.end': state.delete(e.session); break;
      case 'tool.before':
        if (call) {
          const kind = String(d.kind ?? 'unknown');
          const tool = String(d.tool ?? '');
          const command = typeof d.command === 'string' ? d.command : null;
          befores.set(`${e.session}|${call}`, { ts: e.ts, key: historyKey(kind, command, tool) });
          r.open.push({ call, kind, tool, command, started: e.ts, shown: e.ts });
        }
        break;
      case 'tool.after': {
        const before = call ? befores.get(`${e.session}|${call}`) : undefined;
        if (before && d.outcome === 'ok' && e.ts >= before.ts) history.push([before.key, e.ts - before.ts]);
        if (call) befores.delete(`${e.session}|${call}`);
        r.open = r.open.filter((o) => o.call !== call);
        break;
      }
      case 'call.overrun': for (const o of r.open) if (o.call === call) { o.overrun = e.ts; o.shown = e.ts; } break;
      case 'session.reading':
        r.lastLine = e.ts;
        for (const o of r.open) o.shown = e.ts;
        break;
      default:
    }
  }
  return { history, sessions: [...state.values()].filter((r) => r.turnStart !== undefined) };
}
