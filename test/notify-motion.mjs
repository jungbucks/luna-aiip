// 일반 애니메이션에서 알림이 점수 카드를 가리는 프레임이 없는지 확인한다.
// PLAYWRIGHT_MODULE에 Playwright 경로를 지정할 수 있다. 실제 저장소는 열지 않는다.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [width, height] of [[375, 812], [1366, 768]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.origin !== 'http://localhost' || !file.startsWith(root) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto('http://localhost/index.html');
    await page.click('#btnNew');
    await page.click('.sel-card[data-idol="sol"]');
    await page.waitForSelector('#introCard');
    const gap = await page.evaluate(async () => {
      const el = id => document.getElementById(id);
      for (let i = 0; i < 6 && el('introCard').offsetWidth; i++) el('introCard').click();
      await document.fonts.ready;
      const banner = el('notifBanner');
      const card = document.querySelector('#homeScreen .home-widget');
      for (let i = 0; i < 12 && !banner.classList.contains('in'); i++) el('storyNext').click();
      if (!banner.classList.contains('in') || !banner.offsetWidth || !card.offsetWidth) throw Error('알림을 열지 못함');
      const gaps = [];
      const until = performance.now() + 600;
      do {
        gaps.push(banner.getBoundingClientRect().top - card.getBoundingClientRect().bottom);
        await new Promise(requestAnimationFrame);
      } while (performance.now() < until);
      return Math.min(...gaps);
    });
    assert.ok(gap >= -1, width + 'px: ' + gap);
    console.log(width, 'PASS', gap);
    await page.close();
  }
} finally {
  await browser.close();
}
