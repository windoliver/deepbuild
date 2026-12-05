import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { job, openHub, outputsOf, receiptOf, statusOf, stored, toolsOf, type Hub } from '../3569/helpers.ts';
import { readGraph, type Graph } from './graph.ts';
import { KIND, show, type JsonObject } from './helpers.ts';

export interface NavHub { hub: Hub; tool: string }
export async function navHub(): Promise<NavHub> {
  const hub = await openHub();
  expect(typeof hub === 'string' ? hub : '', 'a hub with packages/jobs/asset-tools installed').toBe('');
  const tools = await toolsOf((hub as Hub).w, KIND);
  expect(typeof tools === 'string' ? tools : '', `deep_job lists the job kind ${KIND}`).toBe('');
  const listed = tools as { tool?: string }[];
  expect(listed.length, `deep_job lists one tool for ${KIND}: ${show(listed)}`).toBe(1);
  return { hub: hub as Hub, tool: String(listed[0]!.tool) };
}

export interface JobRun { key: string; cache: string; sha: string; graph: Graph; receipt: JsonObject }
let files = 0;
export async function runJob(h: NavHub, params: JsonObject, from: JsonObject): Promise<JobRun> {
  const path = join(h.hub.w.tmp, `from-${++files}.json`);
  writeFileSync(path, JSON.stringify(from));
  const o = await job(h.hub.w, { op: 'run', kind: KIND, tool: h.tool, params: JSON.stringify(params), inputs: [{ name: 'from', path }] });
  expect(statusOf(o), `deep_job runs ${KIND}: ${o.text.slice(0, 1500)}`).toBe('done');
  const sha = outputsOf(o)['graph'] ?? '';
  const bytes = stored(h.hub, sha);
  expect(bytes, `the hub's evidence store holds the output graph ${sha}`).not.toBeNull();
  const receipt = receiptOf(o) as JsonObject;
  return { key: String(receipt['key']), cache: String(receipt['cache']), sha, graph: readGraph(bytes!), receipt };
}
