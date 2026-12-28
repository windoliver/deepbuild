import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, makeHome, startHub, t26 } from '../806/helpers.ts';
import { AC1, CANVAS_TARGET, canvasTarget, doctorIn, notCheckedProblems, shown } from './helpers.ts';

afterAll(cleanup, 120_000);

describe(`AC1 ${AC1} In a checkout with neither \`deep-gpu\` nor \`deep-canvas-render\` built and a record that holds no \`doc.patched\`, \`deep doctor\` reads \`canvas.gpu\`, \`canvas.headless\` and \`canvas.verdict\` as \`not_checked\` at level \`skip\`, each with the build command as its fix. The merge base reads them failed`, () => {
  it(`AC1 ${AC1} with neither canvas binary built and no doc.patched in the hub's record, deep doctor --json reads canvas.gpu, canvas.headless and canvas.verdict as not_checked at level skip, each with the build command as its fix`, async () => {
    const { tmp, home } = makeHome();
    const hub = await startHub(home);
    const patched = (await t26.events(hub)).filter((e) => e.kind === 'doc.patched');
    if (patched.length) throw Error(`${AC1} BLOCKED: a hub just started in a fresh home must hold no doc.patched, and its record holds ${patched.length}`);
    const doctor = await doctorIn(home, tmp, { [CANVAS_TARGET]: canvasTarget(tmp, []) });
    expect(notCheckedProblems(AC1, doctor), `${AC1} the doctor's canvas items with nothing of the canvas built or drawn: ${shown(doctor)}`).toEqual([]);
  }, 900_000);
});
