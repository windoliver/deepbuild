import { describe, it } from 'vitest';
import { Chrome } from '../172/helpers.ts';
import { failsNaming, none } from '../945/helpers.ts';
import { AC, DROPS, ONE_SECOND, WON, dropPiece, exportBundle, playerProbes } from './helpers.ts';
import { playerWonFailures, type PlayerWon } from './judges.ts';

describe(`${AC[1]} game.won in the web player, one second into a drop onto a slab`, () => {
  it(`${AC[1]} planted twin: the judge fails a player whose game.won plays the empty world, or counts a contact the 60 m drop makes later, naming game.won and the drop`, () => {
    failsNaming(playerWonFailures([{ drop: '0.6 m', want: 1, player: 0 }, { drop: '60 m', want: 0, player: 0 }]), ['game.won', 'drop from 0.6 m', 'is 0'], 'a planted player whose logic values play a world in which nothing happened');
    failsNaming(playerWonFailures([{ drop: '0.6 m', want: 1, player: 1 }, { drop: '60 m', want: 0, player: 1 }]), ['game.won', 'drop from 60 m', 'is 1'], 'a planted player that reads the world at its end, after the 60 m drop lands');
    none(playerWonFailures([{ drop: '0.6 m', want: 1, player: 1 }, { drop: '60 m', want: 0, player: [0] }]), 'a planted player that reads the world at one second');
  });

  it(`${AC[1]} one second in, probe().values["game.won"] is 1 for a drop from 0.6 m and 0 for a drop from 60 m`, async () => {
    const chrome = await Chrome.open();
    const reads: PlayerWon[] = [];
    try {
      for (const d of DROPS) {
        const what = `the drop from ${d.drop} in the web player`;
        const [probe] = await playerProbes(chrome, exportBundle(dropPiece(d.height), null, what), [ONE_SECOND], what);
        reads.push({ drop: d.drop, want: d.won, player: probe!.values[WON] });
      }
    } finally { await chrome.close(); }
    none(playerWonFailures(reads), `${WON} one second into each drop, in the web player`);
  });
});
