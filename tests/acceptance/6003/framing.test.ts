import { describe, expect, it } from 'vitest';
import { FRAMED, KEEPER, replayOf, sceneFramed, type Obj } from './game.ts';
import { AC, BALL_PATH, KEEPER_PATH, PLANT, Replica, SESSION, TIMEOUT, gameWith, none, once, replica, runShow, show, type Replayed } from './helpers.ts';
import { FRAMES, SEVEN_SECONDS, near, replayFailures, replaysIn } from './judges.ts';

const framed = once(() => gameWith(replayOf({ keep: ['ball', 'keeper'] })));
const CHECKED = [...Array.from({ length: 32 }, (_, k) => 15 * k), FRAMES - 1];

async function drawnBy(shell: Replica, what: string): Promise<Replayed[]> {
  const { rows } = await shell.replay(framed(), { to: 720 }, what);
  const [shown] = replaysIn(rows);
  none(replayFailures(rows, shown, { frames: FRAMES }), `${what}, row by row`);
  const drawn = CHECKED.map((i) => shown!.rows[i]!.replayed!);
  expect(new Set(drawn.map(({ pose }) => show([pose.position, pose.target, pose.fov]))).size, `${what} holds one framed pose`).toBe(1);
  none(drawn.flatMap(({ t, values }) => (near(values[KEEPER_PATH], KEEPER.pos) ? [] : [`at level time ${t} the keeper is at ${show(values[KEEPER_PATH])} m`])), `${what} draws the keeper where it stands`);
  return drawn;
}

function framingOf(drawn: readonly Replayed[], what: string): Obj {
  const { position, target, fov } = drawn[0]!.pose;
  const document = sceneFramed({ position, target, fov }, drawn.map((d) => ({ t: d.t, at: d.values[BALL_PATH]! })), SESSION);
  const check = { kind: 'camera.framing', keep: ['ball', 'keeper'], at_times: drawn.map(({ t }) => t) };
  const [verdict] = runShow({
    docs: { [FRAMED.doc]: { panel: 'main', document } }, claims: { [FRAMED.claim]: { session: SESSION.id, deliverables: [FRAMED.doc], requirements: [{ id: FRAMED.requirement, check }] } },
    calls: [{ call: 'verdict', claim: FRAMED.claim }],
  }, what);
  const row = (verdict?.['requirements'] as Obj[] | undefined)?.find((r) => r['id'] === FRAMED.requirement);
  expect(['PASS', 'FAIL'], `camera.framing judges ${what}: ${show(verdict)}`).toContain(row?.['result']);
  return row!;
}

describe('a replay framed from its kept items', () => {
  it(`${AC[5]} with keep: [ball, keeper] camera.framing passes on the replay's own camera over level times 7.0 s to 11.0 s`, async () => {
    const row = framingOf(await drawnBy(await replica(), 'the framed replay'), 'the framed replay');
    expect([row['result'], row['issues']], 'camera.framing on the ball and the keeper').toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[5]} a planted replay framed from the poses at the held step leaves the ball's early flight outside the safe frame and fails camera.framing, naming the ball and the level time`, async () => {
    const row = framingOf(await drawnBy(await Replica.start(PLANT.framed_at_held_step), 'the planted replay'), 'the planted replay');
    const cuts = (row['issues'] as Obj[]).filter((i) => i['check'] === 'camera.framing' && (i['ids'] as string[]).includes('ball')).map((i) => [i['severity'], i['actual']?.['cut'], i['actual']?.['t']]);
    expect([row['result'], cuts], `camera.framing cuts the ball, and only the ball, at level time 7.0 s: ${show(row)}`).toEqual(['FAIL', [['error', ['ball'], SEVEN_SECONDS]]]);
  }, TIMEOUT);
});
