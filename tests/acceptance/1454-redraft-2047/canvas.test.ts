import { describe, it } from 'vitest';
import { CLAUDE, expectPresented, sessionId, showFigure } from '../806/figure.ts';
import { canvasFailures, figureWorld, t806, useCleanup } from '../1454/helpers.ts';
import { holds, launch, MINUTES, uncovered } from './helpers.ts';

useCleanup();

describe('#1454.913e347e a session\'s canvas in the real app', () => {
  it('#1454.913e347e a figure a live session draws with deep_show appears in the real app\'s window: its title, its caption and its three bars, in the color of the hub\'s own snapshot', async () => {
    const figures = await figureWorld();
    const shown = await showFigure(figures, CLAUDE, t806.t393.DOC.a);
    const sha = await expectPresented(figures, CLAUDE, shown.reply);
    const app = await launch(figures.home);
    try {
      const failures = await canvasFailures(app, figures.home, sha, sessionId(CLAUDE));
      await uncovered(app);
      holds('#1454.913e347e', failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);
});
