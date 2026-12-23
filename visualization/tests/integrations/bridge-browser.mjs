import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';

const host = 'https://zhangjszs.github.io';
const app = 'https://physvis-bridge.test';
const pages = '/physical-modelvis/';
const rootDir = resolve('visualization/dist-root');
const pagesDir = resolve('visualization/dist');
const fixture = host + '/lab-os-bridge-fixture';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const hostHTML = `<!doctype html><meta charset="utf-8"><script>
window.readyCount=0;
window.addEventListener('message',e=>{
 if(e.origin==='${app}'&&e.source===document.querySelector('iframe')?.contentWindow&&e.data?.type==='APP_READY'&&e.data.version===1)window.readyCount++;
});
window.launch=()=>{const f=document.createElement('iframe');f.sandbox='allow-scripts allow-same-origin';f.allow="camera 'none'; microphone 'none'";f.referrerPolicy='no-referrer';f.src='${app}/?embed=os';document.body.append(f)};
window.send=(data)=>document.querySelector('iframe').contentWindow.postMessage(data,'${app}');
</script><body><script>launch()</script></body>`;
const browser = await chromium.launch({ headless: true });
try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const failed = [];
    const assets = new Set();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', res => {
        if (['script','stylesheet'].includes(res.request().resourceType())) {
            assets.add(res.url());
            if (!res.ok()) failed.push(res.url() + ' ' + res.status());
        }
    });
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.href === fixture) return route.fulfill({ contentType: 'text/html', body: hostHTML });
        const isPages = url.origin === host && url.pathname.startsWith(pages);
        if (!isPages && url.origin !== app) return route.abort();
        const dir = isPages ? pagesDir : rootDir;
        const relative = (isPages ? url.pathname.slice(pages.length) : url.pathname.slice(1)) || 'index.html';
        const path = resolve(dir, relative);
        if (!path.startsWith(dir + sep)) return route.fulfill({ status: 404 });
        try {
            const body = await readFile(path);
            const headers = !isPages && relative === 'index.html' ? { 'content-security-policy': 'frame-ancestors ' + host } : {};
            return route.fulfill({ body, contentType: mime[extname(path)] ?? 'application/octet-stream', headers });
        } catch {
            return route.fulfill({ status: 404, body: 'Missing static asset' });
        }
    });
    for (const url of [app + '/', host + pages]) {
        assets.clear();
        await page.goto(url);
        await page.getByRole('button', { name: /拍照解题/ }).waitFor();
        await page.locator('.app').waitFor();
        await page.waitForLoadState('networkidle');
        const paths = [...assets];
        assert(paths.some(x => x.endsWith('.js')), 'Missing script for ' + url);
        assert(paths.some(x => x.endsWith('.css')), 'Missing stylesheet for ' + url);
        assert(paths.every(x => x.startsWith(url)), 'Wrong base path: ' + paths.join(', '));
        assert.deepEqual(failed, []);
        console.log('Standalone static assets loaded:', url, paths.length);
    }
    await page.goto(fixture);
    await page.waitForFunction(() => window.readyCount >= 1, { timeout: 30000 });
    const child = page.frames().find(f => f.url().startsWith(app + '/?'));
    assert(child, 'Missing child frame');
    assert.equal(await child.getByRole('button', { name: /拍照解题/ }).count(), 0);
    await page.evaluate(() => window.send({ type:'OS_THEME_SYNC', version:1, theme:'light' }));
    await child.waitForFunction(() => document.documentElement.classList.contains('light'));
    await page.evaluate(() => window.send({ type:'OS_WINDOW_VISIBILITY', version:1, visible:false, focused:false }));
    await child.waitForFunction(() => document.documentElement.dataset.labOsVisible==='false' && document.documentElement.dataset.labOsFocused==='false');
    await page.evaluate(() => window.send({ type:'OS_WINDOW_VISIBILITY', version:1, visible:true, focused:true }));
    await child.waitForFunction(() => document.documentElement.dataset.labOsVisible==='true' && document.documentElement.dataset.labOsFocused==='true');
    await page.evaluate(() => window.send({ type:'OS_THEME_SYNC', version:1, theme:'dark' }));
    await child.waitForFunction(() => !document.documentElement.classList.contains('light'));
    // Synthetic pagehide on a real mounted app checks cleanup before actual iframe removal.
    await child.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    assert.equal(await child.locator('html').getAttribute('data-lab-os-visible'), null);
    await page.evaluate(() => window.send({ type:'OS_THEME_SYNC', version:1, theme:'light' }));
    await child.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
    assert.equal(await child.locator('html').evaluate(el => el.classList.contains('light')), false);
    const count = await page.evaluate(() => window.readyCount);
    await page.evaluate(() => { document.querySelector('iframe').remove(); window.launch(); });
    await page.waitForFunction(n => window.readyCount > n, count, { timeout: 30000 });
    assert.deepEqual(failed, []);
    assert.deepEqual(errors, []);
    console.log('Real Chromium: APP_READY, theme, visibility hints, OCR absent, pagehide cleanup and close/reopen passed (route-served HTTPS fixtures, no deployment).');
} finally {
    await browser.close();
}
