// Walks the real page through its states (the time control, the list of places, a place chosen, the
// tour's next step, About, an aircraft chosen) and photographs each. For looking the interface over
// after a change:   node tools/ui-shots.mjs <dir> [--mobile] ['?t=20.3&intro=0&air=sim&pr=1']
import { createServer } from 'vite';
import { createRequire } from 'node:module';

/** Playwright from wherever it is installed: this project, or the machine's own copy. */
function playwright() {
  const require = createRequire(import.meta.url);
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try {
      return require(id);
    } catch {
      // try the next place
    }
  }
  throw new Error('Playwright is not installed: npm i -D playwright && npx playwright install chromium');
}
const { chromium } = playwright();
const out = process.argv[2];
const mobile = process.argv.includes('--mobile');
const query = process.argv.find((a) => a.startsWith('?')) ?? '?t=20.3&intro=0&air=sim&pr=1';
const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 880 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(new URL('index.html' + query, base).href, { waitUntil: 'load' });
await page.evaluate(() => globalThis.__ready);
await page.waitForFunction(() => (globalThis.__frames?.() ?? 0) > 3, null, { timeout: 120_000 });
const tag = mobile ? 'm-' : '';
const snap = async (name, wait = 2500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${tag}${name}.jpg`, type: 'jpeg', quality: 86 }); console.log('shot', name); };
// (Clicks are made in the page itself: on a machine with no graphics card a frame takes so long that
// the browser's own "is it ready to be clicked" checks time out.)
const click = (selector) => page.evaluate((sel) => document.querySelector(sel)?.click(), selector);
const escape = () => page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
await snap('open', 4000);
await click('.time-chip'); await snap('time', 1500);
await click('.time-chip');
await click('button[title^="All the places"]'); await snap('places', 1500);
await click('.places-item[data-id="sphere"]'); await snap('sphere', 9000);
await click('.tour-btn.next'); await snap('next', 9000);
await escape();
await click('button[title^="About"]'); await snap('about', 1500);
await page.evaluate(() => document.querySelector('dialog')?.close());
// An aircraft: choose the first one the page knows of.
const picked = await page.evaluate(() => globalThis.__pickAircraft?.() ?? null);
console.log('aircraft picked', picked);
await snap('aircraft', 3000);
console.log(errors.length ? 'ERRORS:\n' + errors.slice(0, 12).join('\n') : 'no page errors');
await browser.close();
await server.close();
