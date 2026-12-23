import { childEnv, DEEP_HOOK, run, Session, type Line, type Ran } from '../../../tests/acceptance/29/h-d.ts';

export class Direct extends Session {
  override async hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const ran = await run(DEEP_HOOK, ['claude-code', event], { cwd: this.cwd, input: JSON.stringify(body), timeoutMs, env: childEnv(this.w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: this.w.repo }) });
    this.hooks.push({ event, ran });
    return ran;
  }
}
