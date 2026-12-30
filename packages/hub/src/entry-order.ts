import type { LiveTranscriptReader } from '@deepbuild/adapters';
import { AUTOMATIC_QUEUED, childPrompt, originJoined, type Obj } from './hub-shared.js';
import type { Session } from './session-types.js';
import type { HookMeta, Plant } from './wire.js';

export class EntryOrder {
  constructor(private readonly reader: () => LiveTranscriptReader, private readonly plant: () => Plant | undefined) {}

  async later(meta: HookMeta, session: Session | undefined, fresh = false): Promise<boolean> {
    const id = meta.fields?.prompt_id;
    if (meta.event !== 'UserPromptSubmit' || !id || !meta.transcript || childPrompt(meta) || !originJoined(meta.agent)) return false;
    if (this.plant() === 'unplaced-is-person') return false;
    const written = session?.prompts.has(id) || await this.line(meta.transcript, id) !== undefined;
    if (written && fresh && session) session.entriesBeforeHooks = true;
    return !written;
  }

  async replayed(meta: HookMeta, session: Session | undefined): Promise<void> {
    const id = meta.fields?.prompt_id;
    if (meta.event !== 'UserPromptSubmit' || !id || !meta.transcript || !meta.seq || !session || !originJoined(meta.agent)) return;
    const line = await this.line(meta.transcript, id);
    try {
      if (Date.parse(String((JSON.parse(line ?? '') as Obj).timestamp)) <= Number(BigInt(meta.seq) / 1_000_000n)) session.entriesBeforeHooks = true;
    } catch { return; }
  }

  async automatic(transcript: string): Promise<boolean> {
    const lines = (await this.reader().tail(transcript, 4 << 20).catch(() => '')).split('\n');
    const since = lines.slice(lines.findLastIndex((l) => l.includes('"promptId"')) + 1).flatMap((l) => { try { return [JSON.parse(l) as Obj]; } catch { return []; } });
    return since.some((e) => e.subtype === 'scheduled_task_fire' || (e.type === 'queue-operation' && e.operation === 'enqueue' && AUTOMATIC_QUEUED.test(String(e.content ?? ''))));
  }

  private async line(transcript: string, id: string): Promise<string | undefined> {
    const tail = await this.reader().tail(transcript, 4 << 20).catch(() => '');
    return tail.split('\n').find((l) => l.includes(id) && l.includes('"promptId"'));
  }
}
