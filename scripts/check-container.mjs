import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:3001';

function findBrowser() {
  const localApp = process.env.LOCALAPPDATA;
  const paths = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    localApp && `${localApp}\\Google\\Chrome\\Application\\chrome.exe`,
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  const found = paths.find((p) => existsSync(p));
  if (!found) throw new Error('No installed Chrome/Edge found; set CHROME_PATH');
  return found;
}

async function waitForApi(path, check, tries = 30, delayMs = 1000) {
  let last = 'no response';
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(5000) });
      last = `HTTP ${res.status}`;
      if (res.ok) {
        if (check(await res.json())) return;
        last = 'unexpected JSON shape';
      } else await res.body?.cancel();
    } catch (err) {
      last = err?.name || 'fetch error';
    }
    if (i + 1 < tries) await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`GET ${path} failed after ${tries} attempts (${last})`);
}

async function clickNav(page, label) {
  await page.locator('nav button').filter({hasText: label}).first().click();
}

async function main() {
  await waitForApi('/api/ask', (d) => typeof d?.enabled === 'boolean');
  await waitForApi('/api/reports', (d) => Array.isArray(d?.reports));
  const bad = await fetch(`${BASE}/api/reports`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: '{}', signal: AbortSignal.timeout(5000),
  });
  await bad.body?.cancel();
  if (bad.status !== 400) throw new Error(`POST /api/reports {} expected 400, got ${bad.status}`);
  console.log('API checks passed');

  const browser = await chromium.launch({executablePath:findBrowser(),headless:true,args:["--disable-breakpad","--disable-crash-reporter","--disable-background-networking"]});
  const pageErrors = [];
  try {
    const context = await browser.newContext({ acceptDownloads: false });
    await context.route('**/*', (route) =>
      ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort('blockedbyclient'),
    );
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err?.name || 'PageError'));
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.getByText('智能查数').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByText('履约分析').first().waitFor({ state: 'visible', timeout: 15_000 });
    await clickNav(page, '智能查数');
    await page.locator('.desk .verified').first().waitFor({ state: 'visible', timeout: 35_000 });
    await clickNav(page, '履约分析');
    await page.locator('.ol-metrics', { hasText: '96,469' }).first().waitFor({ state: 'visible', timeout: 20_000 });
    if (pageErrors.length) throw new Error(`Browser pageerror: ${pageErrors.join(', ')}`);
    console.log('UI smoke checks passed');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Container check failed');
  process.exitCode = 1;
});
