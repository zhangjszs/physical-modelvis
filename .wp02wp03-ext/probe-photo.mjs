import path from 'node:path';
import { chromium } from 'playwright';
const OUT = '/workspace/physical-modelvis-h8jlev41/.wp02wp03-ext/screens';
const b = await chromium.launch({ headless: true, executablePath: '/opt/google/chrome/chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
await p.locator('.directory-scene').evaluateAll(els => {
  els.find(e => e.querySelector('span')?.textContent.trim() === '光敏电阻 (R-L特性)')?.click();
});
await p.waitForTimeout(900);
await p.getByRole('button', { name: /2D 板书/ }).click();
await p.waitForTimeout(500);
console.log('labels', await p.locator('.playback-controls .time-label').allTextContents(), 'note', await p.locator('.playback-controls').innerText());
await p.screenshot({ path: path.join(OUT, 'e2-photoresistor-loglog.png') });
await b.close();
