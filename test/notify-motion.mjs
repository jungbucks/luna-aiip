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
    await page.addInitScript(()=>{
      window.tones=[];
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(...args){
        window.tones.push([Math.round(this.frequency.value),this.context.state]);
        return start.apply(this,args);
      };
    });
    await page.goto('http://localhost/index.html');
    await page.click('#btnNew');
    await page.click('.sel-card[data-idol="sol"]');
    await page.waitForSelector('#introCard');
    assert.equal(await page.locator('.intro-emoji svg').count(), 1);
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
    assert.equal(await page.locator('#badgeRow svg').count(), 6);
    for (const selector of ['.stat-nums', '.stat-pill']) {
      assert.equal(await page.locator(selector + ' svg').count(), 3);
    }
    assert.ok(await page.locator('.statbar').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.deepEqual(await page.evaluate(()=>window.tones),[[784,'running'],[1047,'running']]);

    await page.evaluate(async()=>{
      const feed=await import('./js/ui/ourlog.js');
      feed.offer({ep:1,badges:['full'],stats:{fame:20}}, {onDone(){}});
    });
    assert.deepEqual(await page.evaluate(()=>window.tones.slice(2)),[[659,'running'],[831,'running'],[988,'running']]);
    await page.click('#olSkip');
    await page.click('#notifBanner');
    await page.waitForFunction(()=>window.tones.length>5, null, {timeout:5000});
    assert.equal(await page.evaluate(()=>window.tones[5][0]),880);
    await page.click('#msgBack');
    await page.evaluate(async()=>{(await import('./js/ui/settings.js')).openSettings();});
    const before=await page.evaluate(()=>window.tones.length);
    await page.click('#testSound');
    assert.equal(await page.evaluate(()=>window.tones.length),before+2);
    await page.click('#setSound');
    await page.evaluate(async()=>{(await import('./js/ui/phone.js')).chime('ourlog');});
    assert.equal(await page.evaluate(()=>window.tones.length),before+2);
    await page.reload();
    assert.equal(await page.evaluate(async()=>(await import('./js/ui/phone.js')).soundEnabled()),false);
    const peaks=await page.evaluate(async()=>{
      const result=[];
      for (const kind of ['messenger','ourlog','bubble']) {
        // Render independently of the headless browser's audio device.
        const ctx=new OfflineAudioContext(1,44100,44100);
        const original=window.AudioContext;
        try {
          window.AudioContext=function(){return new Proxy(ctx,{
            get(target,key){
              if(key==='state') return 'running';
              const value=target[key];
              return typeof value==='function'?value.bind(target):value;
            }
          })};
          const phone=await import('./js/ui/phone.js?render='+kind);
          phone.setSound(true);
          phone.chime(kind);
          const buffer=await ctx.startRendering();
          result.push(Math.max(...buffer.getChannelData(0)));
          phone.setSound(false);
        } finally {window.AudioContext=original}
      }
      return result;
    });
    assert.ok(peaks[0]>.18 && peaks[1]>.18 && peaks[2]>.09 && peaks.every(p=>p<.5));
    console.log(width, 'PASS', gap,peaks);
    await page.close();
  }
} finally {
  await browser.close();
}
