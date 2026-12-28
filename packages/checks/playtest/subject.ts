import type { Subject } from './types.ts';

const notLive = (what: string): string => `playtest.not_live: the subject is ${what}, not the piece played live`;

export function unplayable(subject: Subject): string | undefined {
  const { target, fallback, frames, files } = subject.export ?? {};
  if (target === 'web' && subject.page === undefined) return undefined;
  const fallbackPage = Array.isArray(files) && files.some((file) => file?.path === subject.page && file?.fallback === 'index');
  if (target === 'web' && fallback === 'tour_only' && fallbackPage) return notLive(`a tour_only fallback, the page ${subject.page} its web export opens without WebGPU`);
  if (target === 'video') return notLive(`a video of ${String(frames)} frames`);
  if (target === 'png' && frames === 1) return notLive('a still, one frame');
  return `refused before any run: the subject is an export a playtest neither plays nor names: ${target === 'web' ? `the page ${subject.page} of a web export` : `target ${String(target)}`}`;
}
