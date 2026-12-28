import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  blocked, cleanup, firstLaunchHome, firstScreen, inconclusive, listOf, MINUTE, rootOf, setUpButtonOn, setUpHome, standInHub,
  type Node, type Screen,
} from '../5304/helpers.ts';
import { REPO } from '../41/app/helpers.ts';

export { blocked, cleanup, inconclusive, MINUTE, setUpButtonOn, type Screen };

export const ID = {
  olderHub: '#5446.2484c8ad',
  olderApp: '#5446.cbcdb8f6',
  stopped: '#5446.84ca15c7',
} as const;

export const PLANT = {
  olderHubRestartOnly: 'older-hub-restart-only',
  olderAppRestartHub: 'older-app-restart-hub',
  stoppedSaysUpdate: 'stopped-hub-says-update',
  beforeSetup: 'hub-notice-before-setup',
} as const;

export const STOPPED = { line: "The hub's login service isn't loaded.", fix: 'Restart the hub' } as const;

const UPDATE = /\b(?:update|upgrade)\b/i;
const RESTART = /\b(?:restart|relaunch|start\s+(?:it|the\s+hub)\s+again)\b/i;
const APP = /\bapp\b/i;
const HUB = /\bhub\b/i;
const HUB_AS_FIX = /\b(?:update|upgrade|restart|relaunch)\s+(?:the\s+|your\s+)?hub\b/i;

const flat = (n: Node): Node[] => [n, ...n.children.flatMap(flat)];
const said = (nodes: Node[]): string => JSON.stringify(nodes.map((n) => `${n.role} ${JSON.stringify(n.name)}`));

export function appContract(): string {
  const source = readFileSync(join(REPO, 'crates/deep-app/src/hub.rs'), 'utf8');
  const found = /pub const CONTRACT: &str = "(\d+)\.(\d+)";/.exec(source);
  return found ? `${found[1]}.${found[2]}` : blocked('crates/deep-app/src/hub.rs names no CONTRACT the app speaks');
}
export const newerContract = (): string => `${Number(appContract().split('.')[0]) + 1}.0`;

export interface Guidance { where: string; nodes: Node[]; buttons: Node[]; primary: Node | undefined }

export function guidanceOf(s: Screen): Guidance {
  const inList = flat(listOf(s)).slice(1);
  const heading = inList.find((n) => n.name === 'Needs you') ?? blocked(`${s.where} draws no Needs you heading in the sidebar: it reads ${said(inList)}`);
  const below = heading.bounds[1] + heading.bounds[3] - 1;
  const nodes = inList.filter((n) => n !== heading && n.bounds[1] >= below && n.name);
  const buttons = nodes.filter((n) => n.role === 'button');
  const primary = buttons[0] ?? nodes.find((n) => UPDATE.test(n.name!) || RESTART.test(n.name!));
  return { where: s.where, nodes, buttons, primary };
}

export function olderHubFailures(g: Guidance): string[] {
  const reads = said(g.nodes);
  if (!g.primary) return [`primary: the older-hub guidance offers no recovery step at all, on ${g.where}: it reads ${reads}`];
  const failures: string[] = [];
  const name = g.primary.name!;
  if (!UPDATE.test(name)) failures.push(`primary: the main action ${g.primary.role} "${name}" doesn't name the update, on ${g.where}: it reads ${reads}`);
  const text = g.nodes.map((n) => n.name).join('\n');
  const update = text.search(UPDATE);
  const restart = text.search(RESTART);
  if (restart >= 0 && (update < 0 || restart < update)) failures.push(`update first: the guidance names the restart before any update, on ${g.where}: it reads ${reads}`);
  const restartInPrimary = UPDATE.test(name) && RESTART.test(name.slice(name.search(UPDATE)));
  const restartAfter = g.nodes.slice(g.nodes.indexOf(g.primary) + 1).some((n) => RESTART.test(n.name!));
  if (!restartInPrimary && !restartAfter) failures.push(`restart step: nothing at or after the main action ${g.primary.role} "${name}" names the restart that follows the update, on ${g.where}: it reads ${reads}`);
  return failures;
}

export function olderAppFailures(g: Guidance): string[] {
  const reads = said(g.nodes);
  const failures: string[] = [];
  if (!g.nodes.some((n) => UPDATE.test(n.name!) && APP.test(n.name!) && !HUB_AS_FIX.test(n.name!))) failures.push(`app to update: nothing in the guidance names the app as what to update, on ${g.where}: it reads ${reads}`);
  for (const b of g.buttons) if (RESTART.test(b.name!) || HUB.test(b.name!)) failures.push(`names the hub: the button "${b.name}" offers the hub as the fix for an app that is too old, on ${g.where}`);
  for (const n of g.nodes) if (n.role !== 'button' && HUB_AS_FIX.test(n.name!)) failures.push(`names the hub: ${n.role} "${n.name}" names the hub as what to update or restart for an app that is too old, on ${g.where}`);
  return failures;
}

export function stoppedFailures(g: Guidance): string[] {
  const reads = said(g.nodes);
  const failures: string[] = [];
  if (!g.nodes.some((n) => n.name === STOPPED.line)) failures.push(`existing path: the stopped service's line "${STOPPED.line}" is gone, on ${g.where}: it reads ${reads}`);
  if (g.primary?.role !== 'button' || g.primary.name !== STOPPED.fix) failures.push(`existing path: the main action is ${g.primary ? `${g.primary.role} "${g.primary.name}"` : 'missing'}, not the "${STOPPED.fix}" button, on ${g.where}: it reads ${reads}`);
  for (const n of g.nodes) if (UPDATE.test(n.name!)) failures.push(`existing path: a compatible stopped service is told to update: ${n.role} "${n.name}", on ${g.where}`);
  return failures;
}

export function hubDownActionsOn(s: Screen): string[] {
  return s.nodes
    .filter((n) => /login service/i.test(n.name ?? '') || (n.role === 'button' && [RESTART, UPDATE, HUB].some((p) => p.test(n.name ?? ''))))
    .map((n) => `${n.role} "${n.name}"`);
}

export async function screenWithHub(hello: { contract?: string; features: string[] }, plant?: string): Promise<Screen> {
  const h = setUpHome();
  const hub = await standInHub(join(rootOf(h.home), 'hub.sock'), hello);
  try {
    return await firstScreen(h, plant);
  } finally {
    await hub.close();
  }
}

export const olderHubScreen = (plant?: string): Promise<Screen> => screenWithHub({ contract: '0.0', features: [] }, plant);
export const missingMethodsScreen = (plant?: string): Promise<Screen> => screenWithHub({ contract: appContract(), features: [] }, plant);
export const olderAppScreen = (plant?: string): Promise<Screen> => screenWithHub({ contract: newerContract(), features: [] }, plant);
export const stoppedScreen = (plant?: string): Promise<Screen> => firstScreen(setUpHome(), plant);
export const firstLaunchScreen = (plant?: string): Promise<Screen> => firstScreen(firstLaunchHome(), plant);
