import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FILMS, H264_AAC, LABEL, SHELL_DOC, TIMEOUT, deliveryFailures, failsNaming, faultLines, film, none, presentFromShell, presentedClean, putEvidence,
  runShow, shellScenario, stock, useBuilds, useTemp, type Film, type JsonObject,
} from './helpers.ts';

const { bin } = useBuilds();
const temp = useTemp();

const EXPORT_PLANT = 'video_writer_drops_frame';

function exported(f: Film, what: string, planted?: string): { reply: JsonObject; out: string } {
  const evidence = temp(); const dir = temp();
  stock(evidence, f, putEvidence);
  const out = join(dir, `${f.name}.mp4`);
  const [shown, reply] = runShow(bin('deep-show full'), shellScenario(evidence, [
    presentFromShell(SHELL_DOC.a, f.document),
    { call: 'export', doc: SHELL_DOC.a, out, ...H264_AAC },
  ], planted ? { planted } : {}), what);
  presentedClean(shown!, `${what}: deep show`);
  return { reply: reply!, out };
}

describe(`${AC[2]} each film exports to H.264 with AAC past film.blank, frames.finite, export.color and export.fidelity, and its planted twin fails naming its fault`, () => {
  for (const name of FILMS) {
    it(`${AC[2]} ${LABEL[name]} exports whole to H.264 with AAC, delivered past film.blank, frames.finite, export.color and export.fidelity`, () => {
      const f = film(name);
      const { reply, out } = exported(f, `${f.label}: the export`);
      none(deliveryFailures(f, reply, out), `${f.label}: the delivery`);
    }, TIMEOUT);

    it(`${AC[2]} ${LABEL[name]} exported under the planted writer ${EXPORT_PLANT} is not delivered, export.fidelity naming frame 2`, () => {
      const f = film(name);
      const { reply } = exported(f, `${f.label}: the planted export`, EXPORT_PLANT);
      expect(reply['outcome'], `${f.label}: the planted writer's export is not delivered: ${faultLines(reply).join(' | ')}`).not.toBe('exported');
      failsNaming(faultLines(reply), /^export\.fidelity frames=\[(?:\d+,)*2(?:,\d+)*\]/, `${f.label}: the planted writer (${EXPORT_PLANT})`);
    }, TIMEOUT);
  }
});
