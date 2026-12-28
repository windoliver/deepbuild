import { registry, type Schema } from '@deepbuild/contracts';
import { message } from './host-shared.js';

export function schemaBreak(name: string, schema: unknown, value: unknown): string | undefined {
  try {
    const held = registry([{ name, schema: schema as Schema }]).validate(name, value);
    return held.ok ? undefined : `${held.issues[0]!.path || '/'} (${held.issues[0]!.code})`;
  } catch (e) {
    return `/ (its schema can't be read: ${message(e)})`;
  }
}
