// Offline single-file build: plays a full 10-year game against bots with no server.
// Run: npm run build:solo && node tests/e2e/solo.mjs
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS || '';
const errors = [];
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.setDefaultTimeout(12000);
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const t0 = Date.now();
try {
  await page.goto('file://' + resolve('dist/solo/index.html'));
  await page.waitForSelector('text=Играть с ботами офлайн');
  if (await page.locator('text=Создать комнату').count()) throw new Error('online UI visible in solo build');
  await page.click('text=Кыргызча');
  await page.waitForSelector('text=Боттор менен офлайн ойноо');
  await shot(page, 'solo-home-ky');
  await page.click('text=Русский');
  await page.fill('#name', 'Тест');
  await page.click('text=Играть с ботами офлайн');
  await page.click('button:has-text("10")');
  await page.click('text=Начать игру');
  await page.waitForSelector('text=Кем вы начинаете?');
  await page.locator('.char').nth(0).click();
  await page.locator('.char').nth(4).click();
  await page.click('text=Начать жизнь');
  for (let y = 1; y <= 10; y++) {
    await page.waitForFunction(v => Number(document.querySelector('.topbar .yr')?.textContent?.match(/\d+/)?.[0]) === v, y);
    const close = page.locator('.sheet button:has-text("Понятно")');
    try { await close.waitFor({ timeout: 1000 }); if (y === 2) await shot(page, 'solo-result'); await close.click(); } catch { /* none */ }
    // answer every event with its first available option
    for (let i = 0; i < 6; i++) {
      const opt = page.locator('.event .opt:not([disabled])').first();
      if (!(await opt.count())) break;
      await opt.click();
      await page.waitForTimeout(50);
    }
    if (y === 3) {
      await page.click('.tab:has-text("Деньги")');
      await page.fill('#dep', '10000');
      await page.click('button:has-text("На депозит")');
      await page.click('.tab:has-text("Год")');
    }
    await page.click('.readybtn');
    const confirm = page.locator('.sheet button.btn.gold:has-text("Готов")');
    await page.waitForFunction(() => document.querySelector('.readybtn')?.getAttribute('aria-pressed') === 'true' || !!document.querySelector('.sheet') || !document.querySelector('.readybtn'));
    if (await confirm.count()) await confirm.click();
    if (y === 5) { await page.reload(); await page.waitForSelector('.tabbar'); }
  }
  await page.waitForSelector('text=Итоги жизни', { timeout: 30000 });
  await page.waitForSelector('text=Ваш разбор');
  await shot(page, 'solo-final');
  if (errors.length) { console.error('[solo] errors', errors); process.exitCode = 1; }
  else console.log(`[solo] PASS in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (e) {
  console.error('[solo] FAIL', e.message.split('\n')[0], errors);
  await shot(page, 'solo-fail');
  process.exitCode = 1;
} finally { await browser.close(); }
