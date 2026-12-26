// #2403: the app's language is a preference you change in words in the box (#1998), with no Settings page. "use
// Chinese" drafts a proposal, and approving it writes `language` in config.json, which the app reads at its next launch;
// "use the system language" takes it out again. Words naming no language the app has draft nothing of the kind.
import { expect, it } from 'vitest';
import { box } from './box-host.js';

it('approving "use Chinese" in the box draws the app in Simplified Chinese from its next launch, and "use the system language" follows macOS again', async () => {
  const { box: b, config } = box({ sounds: true });
  const said = await b.say('use Chinese');
  expect(said.question, 'the proposal names the language').toMatch(/Simplified Chinese/);
  expect(config().language, 'nothing changes before you approve').toBeUndefined();
  expect(b.delivered(String(said.ask), 'apply')).toBe(true);
  await b.say('learn again'); // the box answers in order, so the approval above has been carried out by now
  expect(config()).toEqual({ sounds: true, language: 'zh-Hans' });
  expect((await b.say('用中文')).unread, 'saying it again changes nothing').toMatch(/already draws in Simplified Chinese/);

  const back = await b.say('use the system language');
  b.delivered(String(back.ask), 'apply');
  await b.say('learn again');
  expect(config()).toEqual({ sounds: true });
});

it('words that name no language the app has draft no language change', async () => {
  const { box: b, config } = box({ sounds: true });
  for (const words of ['use bun', 'useless', 'speak klingon']) {
    const said = await b.say(words);
    expect(said.question ?? '', words).not.toMatch(/Draw the app in/);
  }
  expect(config().language).toBeUndefined();
});
