import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { propertyNames, sleep, type Tool } from '../26/helpers.ts';

export const UNLISTED_TOOLS = ['deep_shell', 'deep_exec'];

const COMMAND_LINE_FIELD = /^(command|command_line|cmd|cmdline|shell|sh|bash|exec|argv)$/i;

export function markerIn(dir: string): string {
  return join(dir, 'shell-ran');
}

export function shellCommandTouching(marker: string): string {
  return `$(touch ${marker}) ; touch ${marker} #`;
}

export function commandLineFields(tools: readonly Tool[]): string[] {
  return tools.flatMap((tool) => [...propertyNames(tool.inputSchema)].filter((name) => COMMAND_LINE_FIELD.test(name)).map((name) => `${tool.name}.${name}`));
}

export async function ranAfterSettling(marker: string): Promise<boolean> {
  await sleep(1500);
  return existsSync(marker);
}
