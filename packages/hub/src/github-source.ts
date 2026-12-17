import { forgeFetch } from '@deepbuild/github';
import type { Fetch, Graphql } from './issue-source.js';

export { readIssue, recordedFetch } from './issue-source.js';

export function liveFetch(api: string, token: string | undefined, signal?: AbortSignal): Fetch {
  return async (path, page) => {
    try {
      const res = await forgeFetch(api, `${path}?per_page=100&page=${page}`, { token, signal: signal ?? AbortSignal.timeout(20_000) });
      const out: Record<string, string> = {};
      res.headers.forEach((v, k) => { out[k.toLowerCase()] = v; });
      return { status: res.status, headers: out, body: await res.json().catch(() => undefined) };
    } catch {
      return { status: 599, headers: {}, body: undefined };
    }
  };
}
export function liveGraphql(api: string, token: string | undefined): Graphql {
  return async (query, variables) => {
    try {
      const res = await forgeFetch(api, '/graphql', { method: 'POST', token, body: { query, variables }, signal: AbortSignal.timeout(20_000) });
      return { status: res.status, headers: {}, body: await res.json().catch(() => undefined) };
    } catch {
      return { status: 599, headers: {}, body: undefined };
    }
  };
}
