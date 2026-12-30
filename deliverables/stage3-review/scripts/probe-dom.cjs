const { chromium } = require('playwright');
const BASE_URL = process.env.BASE_URL;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.app'); await p.waitForTimeout(800);
  const s = p.locator('.directory-search-input').first(); await s.fill('抛体'); await p.waitForTimeout(400);
  await p.evaluate(() => [...document.querySelectorAll('.directory-scene')].find(e => (e.textContent||'').includes('抛体') && e.getBoundingClientRect().width>0)?.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  await p.waitForTimeout(900);
  const dump = () => p.evaluate(() => ({
    mode: document.querySelector('.stage-viewport')?.dataset.renderMode ?? null,
    has3dStage: Boolean(document.querySelector('.projectile-3d-stage')),
    has3dCanvas: Boolean(document.querySelector('.projectile-3d-stage canvas')),
    hasWrapper: Boolean(document.querySelector('.stage-viewport .canvas-wrapper')),
    canvases: [...document.querySelectorAll('canvas')].map(c => `${c.width}x${c.height}`)
  }));
  console.log('3D 模式:', JSON.stringify(await dump()));
  await p.locator('.stage-actions .btn', { hasText: '2D 板书' }).first().click(); await p.waitForTimeout(900);
  console.log('2D 模式:', JSON.stringify(await dump()));
  await b.close();
})();
