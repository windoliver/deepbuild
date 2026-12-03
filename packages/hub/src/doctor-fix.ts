import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readFacts } from '@deepbuild/adapters';
import { isRecord as isObj, type DoctorItem } from '@deepbuild/contracts';
import { keepOriginal, noteWritten, saveRecord, setupRecord, strictObject, target } from './agent-files.js';
import { claudeJson, claudeSettings, installed, readJson, restore, writeJson } from './claude-settings.js';
import { hubAddress, installedRoot, onPath, rootOf } from './paths.js';
import { startHub } from './service.js';
import { recordLoginPath } from './setup.js';

interface Fix { item: string; fixed: boolean; action: string }
interface Read { item: string; code: DoctorItem['code']; level: string }

function strictlyRead(file: string): { value: Record<string, unknown> } | { refused: string } {
  const real = target(file);
  if (!existsSync(real)) return { value: {} };
  const text = readFileSync(real, 'utf8');
  const read = strictObject(text);
  if ('refused' in read) return read;
  try {
    JSON.parse(text);
  } catch (error) {
    return { refused: `isn't JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  return read;
}

function loginPath(root: string): unknown {
  const config = readJson(join(root, 'config.json'));
  return isObj(config?.runner) ? config.runner.login_path : undefined;
}

export async function repair(items: readonly Read[], cli: string, cwd: string): Promise<Fix[]> {
  const root = installedRoot();
  const record = installed(root);
  const fixes: Fix[] = [];
  const failing = (item: string, code: DoctorItem['code']) => items.some((i) => i.item === item && i.code === code && i.level !== 'ok');
  const attempt = async (item: string, fix: () => Promise<Omit<Fix, 'item'>> | Omit<Fix, 'item'>) => {
    try {
      fixes.push({ item, ...(await fix()) });
    } catch (error) {
      fixes.push({ item, fixed: false, action: `the repair stopped: ${error instanceof Error ? error.message : String(error)}` });
    }
  };
  const noSetup = { fixed: false, action: 'setup\'s record here holds nothing of DeepBuild\'s to put back; run `deep setup`' };
  const rewrite = (file: string, what: string, write: (value: Record<string, unknown>) => void) => {
    const read = strictlyRead(file);
    if ('refused' in read) return { fixed: false, action: `${file} ${read.refused}, so it was left byte-for-byte as it was; fix it, then run \`deep doctor --fix\` again` };
    const kept = setupRecord(root);
    keepOriginal(root, kept, file);
    write(read.value);
    noteWritten(kept, file);
    saveRecord(root, kept);
    return { fixed: true, action: `put DeepBuild's ${what} back in ${file}, beside yours` };
  };

  if (failing('claude.hooks', 'hooks_missing')) await attempt('claude.hooks', () => (record ? rewrite(claudeSettings(), 'hook entries', () => restore(record)) : noSetup));
  if (failing('claude.mcp', 'mcp_unregistered')) {
    await attempt('claude.mcp', () => (record?.servers ? rewrite(claudeJson(), 'MCP servers', (user) => writeJson(claudeJson(), { ...user, mcpServers: { ...(isObj(user.mcpServers) ? user.mcpServers : {}), ...record.servers } })) : noSetup));
  }
  const claude = onPath(readFacts<{ process: { binary: string } }>('claude-code.facts.json').process.binary);
  if (claude && failing('claude.jobs_binary', 'binary_missing')) {
    await attempt('claude.jobs_binary', () => {
      const before = loginPath(root);
      recordLoginPath(root, [dirname(claude)]);
      return loginPath(root) !== before
        ? { fixed: true, action: `recorded your login shell's PATH again in ${join(root, 'config.json')}, with ${dirname(claude)}, where your sessions' claude is` }
        : { fixed: false, action: `${join(root, 'config.json')} already records your login shell's PATH with ${dirname(claude)}` };
    });
  }
  if (failing('hub.socket', 'hub_unreachable')) {
    await attempt('hub.socket', async () => {
      if (!record) return noSetup;
      const socket = hubAddress(cwd).path;
      if (socket !== rootOf(root).socket) return { fixed: false, action: `this folder's sessions use the hub at unix:${socket}, not the one setup installed, and --fix starts only that one` };
      const started = await startHub({ cli, quiet: true });
      return started === 0 ? { fixed: true, action: 'started the hub through its login service' } : { fixed: false, action: 'the hub didn\'t start through its login service; `deep hub status` and its log say why' };
    });
  }
  return fixes;
}
