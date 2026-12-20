// End-to-end: two players on different devices play a full online game.
// Run: npm run build && npm run e2e   (uses the preinstalled Playwright + Chromium)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PORT = 8800 + Math.floor(Math.random() * 100);
const URL = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || '';
const data = mkdtempSync(join(tmpdir(), 'yrys-e2e-'));
const server = spawn(process.execPath, ['dist/server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', d => { serverLog += d; });
server.stderr.on('data', d => { serverLog += d; });

const errors = [];
const assert = (c, msg) => { if (!c) throw new Error('ASSERT: ' + msg); };
const step = (s) => console.log(`[e2e] ${s}`);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name + '.png') }); };

async function waitHealthy() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(URL + 'healthz'); if (r.ok) return; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start:\n' + serverLog);
}

async function newPlayer(browser, device, label) {
  const ctx = await browser.newContext({ ...devices[device], deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });
  return { ctx, page, label };
}

const yearOf = async (page) => Number((await page.locator('.topbar .yr').innerText()).match(/\d+/)?.[0] ?? 0);

async function closeSheet(page) {
  const close = page.locator('.sheet button:has-text("Понятно")');
  try { await close.waitFor({ timeout: 1500 }); await close.click(); } catch { /* no result sheet this turn */ }
}

async function finishTurn(page) {
  await closeSheet(page);
  const ready = page.locator('.readybtn');
  if ((await ready.getAttribute('aria-pressed')) === 'true') return;
  await ready.click();
  const confirm = page.locator('.sheet button.btn.gold:has-text("Готов")');
  await page.waitForFunction(() => document.querySelector('.readybtn')?.getAttribute('aria-pressed') === 'true' || !!document.querySelector('.sheet') || !document.querySelector('.readybtn'));
  if (await confirm.count()) await confirm.click();
}

async function main() {
  await waitHealthy();
  step('server survives malformed requests');
  assert((await fetch(URL + '%E0%A4%A')).status === 400, 'malformed URL -> 400');
  assert((await fetch(URL + '..%2f..%2fpackage.json')).headers.get('content-type')?.startsWith('text/html'), 'no path traversal');
  await waitHealthy();
  const browser = await chromium.launch();
  const A = await newPlayer(browser, 'Pixel 7', 'A');
  const B = await newPlayer(browser, 'iPhone 13', 'B');

  step('A creates a room');
  await A.page.goto(URL);
  await A.page.fill('#name', 'Асель');
  await A.page.click('text=Создать комнату');
  await A.page.waitForSelector('text=Пригласите друзей');
  const link = await A.page.locator('input[readonly]').inputValue();
  const code = link.split('#join-')[1];
  assert(/^[A-Z2-9]{5}$/.test(code), 'room code ' + code);
  await A.page.click('button:has-text("10")');

  step(`B joins by invite link ${code}`);
  await B.page.goto(URL + '#join-' + code);
  await B.page.fill('#name', 'Бакыт');
  await expectValue(B.page, '#code', code);
  await B.page.click('text=Войти по коду');
  await B.page.waitForSelector('text=Ждём, пока хозяин');
  await A.page.waitForSelector('.item:has-text("Бакыт")');

  step('A adds a bot and starts');
  await A.page.click('text=Добавить бота');
  await A.page.waitForSelector('.item:has-text("бот")');
  await shot(A.page, 'e2e-lobby');
  await A.page.click('text=Начать игру');

  for (const P of [A, B]) {
    await P.page.waitForSelector('text=Кем вы начинаете?');
    await P.page.locator('.char').nth(1).click();
    await P.page.locator('.char').nth(3).click();
    await P.page.click('text=Начать жизнь');
  }
  await A.page.waitForSelector('.tabbar');
  await B.page.waitForSelector('.tabbar');
  assert(await yearOf(A.page) === 1, 'year 1');

  let year = 1;
  while (true) {
    if (year > 1) { await closeSheet(A.page); await closeSheet(B.page); }
    if (year === 2) {
      step('chat + deal');
      await A.page.click('.tab:has-text("Люди")');
      await A.page.fill('input[placeholder="Сообщение…"]', 'Салам! Дам 1000 сом в подарок');
      await A.page.click('button:has-text("Отправить")');
      await B.page.click('.tab:has-text("Люди")');
      await B.page.waitForSelector('.msg:has-text("Салам!")');
      await A.page.locator('.item:has-text("Бакыт") button:has-text("Предложить сделку")').click();
      await A.page.click('.seg button:has-text("Подарок")');
      await A.page.fill('#gcash', '1000');
      await A.page.click('text=Отправить предложение');
      await B.page.waitForSelector('.item:has-text("От Асель") button:has-text("Принять")');
      await shot(B.page, 'e2e-deal');
      await B.page.locator('.item:has-text("От Асель") button:has-text("Принять")').click();
      await A.page.waitForSelector('.item:has-text("Для Бакыт") .pill:has-text("принята")');
      await A.page.click('.tab:has-text("Год")');
      await B.page.click('.tab:has-text("Год")');
    }
    if (year === 3) {
      step('B reloads the page mid-game (resume by token)');
      await B.page.reload();
      await B.page.waitForSelector('.tabbar');
      assert(await yearOf(B.page) === 3, 'B resumed at year 3');
    }
    if (year === 4) {
      step('B loses network for 3 s (reconnect)');
      await B.ctx.setOffline(true);
      await new Promise(r => setTimeout(r, 3000));
      await B.ctx.setOffline(false);
      await B.page.waitForSelector('.topbar .chips:not(:has-text("переподключаемся"))', { timeout: 15000 });
    }
    if (year === 5) { await shot(A.page, 'e2e-year5-A'); await shot(B.page, 'e2e-year5-B'); }
    await finishTurn(A.page);
    await finishTurn(B.page);
    if (year === 10) break;
    await A.page.waitForFunction(y => Number(document.querySelector('.topbar .yr')?.textContent?.match(/\d+/)?.[0]) === y, year + 1, { timeout: 15000 });
    await B.page.waitForFunction(y => Number(document.querySelector('.topbar .yr')?.textContent?.match(/\d+/)?.[0]) === y, year + 1, { timeout: 15000 });
    year++;
    step(`year ${year}`);
  }

  step('final screen');
  await A.page.waitForSelector('text=Итоги жизни', { timeout: 30000 });
  await B.page.waitForSelector('text=Итоги жизни', { timeout: 30000 });
  assert(await A.page.locator('.rank').count() === 3, '3 players ranked');
  assert(await A.page.locator('text=Ваш разбор').count() === 1, 'report shown');
  assert(await A.page.locator('svg.chart polyline').count() === 3, 'net worth chart has 3 lines');
  await shot(A.page, 'e2e-final');

  step('history on home screen');
  await A.page.click('text=Новая игра');
  await A.page.waitForSelector('text=Ваши партии');
  await A.page.waitForSelector('.item:has-text("Бакыт") button:has-text("Итоги")');

  step('language switch');
  await A.page.click('text=Кыргызча');
  await A.page.waitForSelector('text=Бөлмө түзүү');
  await shot(A.page, 'e2e-home-ky');

  await browser.close();
}

async function expectValue(page, sel, v) {
  await page.waitForFunction(([s, val]) => document.querySelector(s)?.value === val, [sel, v]);
}

const t0 = Date.now();
try {
  await main();
  if (errors.length) { console.error('[e2e] page errors:\n' + errors.join('\n')); process.exitCode = 1; }
  else console.log(`[e2e] PASS in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} catch (e) {
  console.error('[e2e] FAIL', e.message, '\nerrors:', errors, '\nserver log tail:\n', serverLog.slice(-2000));
  process.exitCode = 1;
} finally {
  server.kill();
  rmSync(data, { recursive: true, force: true });
}
