export interface Option { id: string; label: string }
export interface Item { thread_key: string; summary: string; link: string; answerable: string; options: Option[]; revision: number; refused: string | null; plan?: unknown }
export interface Taken { taken: boolean; reason?: string }
export interface AnswerInput { thread_key: string; option: string; revision: number }

interface Schema<T> {
  parse(value: unknown): T;
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: Error };
  parseAsync(value: unknown): Promise<T>;
}
function schema<T>(read: (value: unknown) => T): Schema<T> {
  return {
    parse: read,
    safeParse: (value) => {
      try { return { success: true, data: read(value) }; } catch (error) { return { success: false, error: error instanceof Error ? error : Error(String(error)) }; }
    },
    parseAsync: async (value) => read(value),
  };
}
function fields(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error(`${what} is an object`);
  return value as Record<string, unknown>;
}
const words = (value: unknown, what: string): string => {
  if (typeof value !== 'string') throw Error(`${what} is a string`);
  return value;
};

export function itemOf(value: unknown): Item {
  const item = fields(value, 'an item');
  if (!Array.isArray(item.options)) throw Error('an item\'s options are a list');
  if (!Number.isSafeInteger(item.revision)) throw Error('an item\'s revision is a whole number');
  return {
    thread_key: words(item.thread_key, 'an item\'s thread_key'), summary: words(item.summary, 'an item\'s summary'), link: words(item.link, 'an item\'s link'),
    answerable: words(item.answerable, 'an item\'s answerable'), revision: item.revision as number, refused: typeof item.refused === 'string' ? item.refused : null,
    options: item.options.map((o) => { const option = fields(o, 'an option'); return { id: words(option.id, 'an option\'s id'), label: words(option.label, 'an option\'s label') }; }),
    ...(item.plan !== undefined ? { plan: item.plan } : {}),
  };
}

export const ITEMS = {
  name: 'needs_you.items',
  input: schema(() => ({})),
  event: schema((value): { items: Item[] } => {
    const event = fields(value, 'an event');
    if (!Array.isArray(event.items)) throw Error('an event\'s items are a list');
    return { items: event.items.map(itemOf) };
  }),
};

export const ANSWER = {
  name: 'needs_you.answer',
  input: schema((value): AnswerInput => {
    const answer = fields(value, 'an answer');
    if (!Number.isSafeInteger(answer.revision)) throw Error('an answer names the revision it was shown');
    return { thread_key: words(answer.thread_key, 'an answer\'s thread_key'), option: words(answer.option, 'an answer\'s option'), revision: answer.revision as number };
  }),
  output: schema((value): Taken => {
    const taken = fields(value, 'a reply');
    return typeof taken.reason === 'string' ? { taken: taken.taken === true, reason: taken.reason } : { taken: taken.taken === true };
  }),
};
