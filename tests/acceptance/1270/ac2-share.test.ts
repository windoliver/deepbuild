import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, FULL, SHARE, SHARED, SHARE_LINK, STILL_MS, TIMEOUT, allowClipboard, clickOn, clipboardText, done, exportMap, fragmentFailures, none, openMap, panAndZoom,
  refuseClipboard, pageHas, seen, sleep, useBrowsers, useFileTemp, useShow, type Played,
} from './helpers.ts';

const builds = useShow([FULL]);
const fileTemp = useFileTemp();
const browsers = useBrowsers();
let bundle = '';
const map = (): string => (bundle ||= exportMap(builds(FULL), fileTemp(), join(fileTemp(), 'bundle'), { places: false }, 'the map'));

async function sharedAfterPanAndZoom(page: Played): Promise<void> {
  await panAndZoom(page.tab);
  await sleep(STILL_MS);
  await clickOn(page.tab, SHARE);
  await sleep(500);
}

describe(`${AC[2]} Share copies the link that opens at the view, and shows it selected where the clipboard is refused`, () => {
  it(`${AC[2]} Share puts the address with its #view= on the clipboard and says so`, async () => {
    const page = await openMap(browsers, map());
    await allowClipboard(page);
    await sharedAfterPanAndZoom(page);
    const now = await seen(page.tab, 'the map after Share');
    const copied = await clipboardText(page.tab);
    const f = fragmentFailures(now, 'after Share');
    if (copied !== now.href) f.push(`the clipboard holds ${JSON.stringify(copied)}, the page's link is ${now.href}`);
    if (!(await pageHas(page.tab, SHARED))) f.push(`no status line ${SHARED} says the link was copied`);
    await done(page);
    none(f, 'Share and the clipboard');
  }, TIMEOUT);

  it(`${AC[2]} with the clipboard refused, Share shows the same link in a field, focused and selected whole`, async () => {
    const page = await openMap(browsers, map());
    await refuseClipboard(page);
    await sharedAfterPanAndZoom(page);
    const now = await seen(page.tab, 'the map after Share with the clipboard refused');
    const field = await page.tab.evaluate<{ value: string; focused: boolean; start: number | null; end: number | null } | null>(`(() => {
      const e = document.querySelector(${JSON.stringify(SHARE_LINK)});
      return e && { value: e.value, focused: document.activeElement === e, start: e.selectionStart, end: e.selectionEnd }; })()`);
    const f = fragmentFailures(now, 'after Share with the clipboard refused');
    if (!field) f.push(`no field ${SHARE_LINK} shows the link`);
    else {
      if (field.value !== now.href) f.push(`the field holds ${JSON.stringify(field.value)}, the page's link is ${now.href}`);
      if (!field.focused) f.push('the field holding the link is not focused');
      if (field.start !== 0 || field.end !== field.value.length) f.push(`the field's selection runs ${field.start} to ${field.end}, not 0 to ${field.value.length}`);
    }
    await done(page);
    none(f, 'Share with the clipboard refused');
  }, TIMEOUT);
});
