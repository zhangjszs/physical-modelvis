#!/usr/bin/env node
/* WP08 只读诊断：为什么 verify-playback-consistency 在 2D 板书里没有抓到时间读数 */
/* global window, CanvasRenderingContext2D, performance, document */
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4321/';

const INSTRUMENT = () => {
    window.__texts = [];
    const orig = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
        const s = String(text);
        if (/t\s*=|\d\.\d+\s*s/.test(s)) window.__texts.push(s.slice(0, 60));
        if (window.__texts.length > 200) window.__texts.splice(0, 100);
        return orig.call(this, text, ...rest);
    };
};

(async () => {
    const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(INSTRUMENT);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    await page.locator('.directory-scene').evaluateAll(els => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === '抛体运动 (平抛+斜抛)');
        if (el) el.click();
    });
    await page.locator('.stage-heading h2').first().waitFor();
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click();
    await page.waitForTimeout(2500);
    const texts = await page.evaluate(() => window.__texts.slice(-25));
    console.log('匹配 /t =|s$/ 的 canvas fillText 文本：');
    for (const t of texts) console.log('  ', JSON.stringify(t));
    const exact = await page.evaluate(() =>
        window.__texts.filter(s => /^t = [\d.]+(\s*\/\s*[\d.]+)? s$/.test(s)).slice(-5)
    );
    console.log('旧正则能匹配的条数：', exact.length, JSON.stringify(exact));
    await browser.close();
})();
