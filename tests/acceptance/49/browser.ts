import { chromium, type Browser, type Page } from 'playwright';

export interface Opened { page: Page; requests: string[]; close(): Promise<void> }
export async function openOffline(file: string): Promise<Opened> {
  const browser: Browser = await chromium.launch();
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const requests: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    requests.push(url);
    return url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:') ? route.continue() : route.abort('internetdisconnected');
  });
  context.on('request', (request) => { if (!requests.includes(request.url())) requests.push(request.url()); });
  const page = await context.newPage();
  await page.goto(`file://${file}`, { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 2 || v.error), null, { timeout: 15_000 }).catch(() => undefined);
  return { page, requests, close: () => browser.close() };
}

export interface Shown { images: { src: string; loaded: boolean; bytes: string | null; original: string | null }[]; videos: { src: string; readyState: number; error: number | null; bytes: string | null }[]; text: string }
export function shownIn(page: Page): Promise<Shown> {
  return page.evaluate(async () => {
    const bytesOf = async (src: string): Promise<string | null> => {
      try {
        const buffer = new Uint8Array(await (await fetch(src)).arrayBuffer());
        let s = '';
        for (let i = 0; i < buffer.length; i += 0x8000) s += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
        return btoa(s);
      } catch { return null; }
    };
    const images = await Promise.all([...document.querySelectorAll('img')].map(async (img) => ({ src: img.currentSrc || img.src, loaded: img.complete && img.naturalWidth > 0, bytes: await bytesOf(img.currentSrc || img.src), original: img.getAttribute('data-original') })));
    const videos = await Promise.all([...document.querySelectorAll('video')].map(async (v) => {
      const src = v.currentSrc || v.src || v.querySelector('source')?.src || '';
      return { src, readyState: v.readyState, error: v.error?.code ?? null, bytes: src ? await bytesOf(src) : null };
    }));
    return { images, videos, text: document.body.innerText };
  });
}
