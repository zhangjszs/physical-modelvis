/** 复查用 Playwright 辅助: 打开场景、读控件、画布文本埋点。 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const EVIDENCE = process.env.EVIDENCE_DIR || '/workspace/physical-modelvis-8wowb7yy/review-stage1';

const INSTRUMENT = () => {
    const ids = new WeakMap();
    let next = 1;
    window.__pb = { texts: [], frames: [], errors: [] };
    const original = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        try {
            const canvas = this.canvas;
            if (!ids.has(canvas)) ids.set(canvas, next++);
            window.__pb.texts.push({
                at: performance.now(),
                id: ids.get(canvas),
                size: `${canvas.width}x${canvas.height}`,
                text: String(text)
            });
            if (window.__pb.texts.length > 20000) window.__pb.texts.splice(0, 10000);
        } catch {
            /* noop */
        }
        return original.call(this, text, ...args);
    };
    window.__pbStart = () => {
        const tick = () => {
            const slider = document.querySelector('.playback-controls input[type=range]');
            const labels = [...document.querySelectorAll('.playback-controls .time-label')].map(el =>
                el.textContent.trim()
            );
            const chartLabels = [...document.querySelectorAll('.graph-panel .time-label')]
                .map(el => Number.parseFloat(el.textContent))
                .filter(v => Number.isFinite(v));
            const readout = document.querySelector('.rig-stage-readout, .pendulum-stage-readout-panel');
            const playBtn = document.querySelector('.playback-controls button[title="播放"], .playback-controls button[title="暂停"]');
            window.__pb.frames.push({
                at: performance.now(),
                slider: slider ? Number(slider.value) : null,
                max: slider ? Number(slider.max) : null,
                disabled: slider ? slider.disabled : null,
                labels,
                chart: chartLabels.length ? chartLabels[0] : null,
                readout: readout ? readout.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) : null,
                playing: playBtn ? playBtn.getAttribute('title') === '暂停' : null,
                note: [...document.querySelectorAll('.playback-controls .static-board-note')].map(e =>
                    e.textContent.trim()
                ),
                visible: document.visibilityState
            });
            if (window.__pb.frames.length > 12000) window.__pb.frames.splice(0, 6000);
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
    window.__pbCanvasTexts = (sinceMs = 0) =>
        window.__pb.texts.filter(t => t.at >= sinceMs).map(t => `${t.id}|${t.size}|${t.text}`);
    // visibilityState 可控 (headless 下无法真正切后台)
    window.__vis = 'visible';
    Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => window.__vis
    });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__vis === 'hidden' });
};

async function launch() {
    return chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
    });
}

async function newPage(browser, viewport = { width: 1440, height: 900 }) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => {
        if (m.type() === 'error' && !/fonts\.googleapis|favicon|ERR_NAME_NOT_RESOLVED/.test(m.text()))
            errors.push(m.text().slice(0, 300));
    });
    await page.addInitScript(INSTRUMENT);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene').first().waitFor({ state: 'attached', timeout: 60000 });
    return { page, errors };
}

async function openScene(page, name) {
    const input = page.locator('.directory-search-box input');
    if (!(await input.count())) {
        await page.locator('.directory-drawer-trigger').click();
        await page.waitForTimeout(300);
    }
    await input.fill(name);
    await page.waitForTimeout(220);
    const items = page.locator('.directory-scene');
    const n = await items.count();
    let clicked = false;
    for (let i = 0; i < n; i++) {
        const raw = (await items.nth(i).textContent())?.trim() ?? '';
        if (raw.replace(/精讲\s*$/, '').trim() === name) {
            await items.nth(i).click();
            clicked = true;
            break;
        }
    }
    if (!clicked) throw new Error(`目录找不到场景: ${name}`);
    await input.fill('');
    await page.waitForTimeout(150);
    await page.waitForFunction(
        expected => document.querySelector('.stage-heading h2')?.textContent?.trim() === expected,
        name,
        { timeout: 30000 }
    );
    await page.locator('.stage-viewport canvas').first().waitFor({ timeout: 30000 });
    await page.evaluate(() => {
        if (!window.__pbStarted) {
            window.__pbStarted = true;
            window.__pbStart();
        }
    });
    await page.waitForTimeout(650);
}

async function setMode(page, mode) {
    const target = mode === '3d' ? '🧊 3D 器材' : '📐 2D 板书';
    const btn = page.locator('.segmented-switch button', { hasText: target });
    if (!(await btn.count())) return false;
    const active = await page.evaluate(t =>
        [...document.querySelectorAll('.segmented-switch button')].some(
            b => b.textContent.includes(t) && b.className.includes('btn-primary')
        ), mode === '3d' ? '3D' : '2D'
    );
    if (!active) {
        await btn.first().click();
        await page.waitForTimeout(mode === '3d' ? 1600 : 700);
    }
    return true;
}

async function controls(page) {
    return page.evaluate(() => {
        const slider = document.querySelector('.playback-controls input[type=range]');
        const labels = [...document.querySelectorAll('.playback-controls .time-label')].map(e => e.textContent.trim());
        const notes = [...document.querySelectorAll('.playback-controls .static-board-note')].map(e => ({
            text: e.textContent.trim(),
            title: e.getAttribute('title'),
            aria: e.getAttribute('aria-label')
        }));
        return {
            slider: slider ? Number(slider.value) : null,
            max: slider ? Number(slider.max) : null,
            disabled: slider ? slider.disabled : null,
            ariaText: slider ? slider.getAttribute('aria-valuetext') : null,
            labels,
            notes,
            buttons: [...document.querySelectorAll('.playback-buttons button')].map(b => ({
                title: b.getAttribute('title'),
                disabled: b.disabled
            }))
        };
    });
}

async function seek(page, t) {
    await page.evaluate(v => {
        const el = document.querySelector('.playback-controls input[type=range]');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, String(v));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    }, t);
    await page.waitForTimeout(280);
}

async function setParam(page, label, value, { commit = true } = {}) {
    await page.evaluate(
        ({ label, value, commit }) => {
            const item = [...document.querySelectorAll('.param-item')].find(i =>
                i.querySelector('.param-label')?.textContent?.trim().includes(label)
            );
            if (!item) throw new Error('param not found: ' + label);
            const input = item.querySelector('.param-input');
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(input, String(value));
            if (commit) {
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            }
        },
        { label, value, commit }
    );
}

function ensureDir(p) {
    fs.mkdirSync(p, { recursive: true });
    return p;
}

async function shot(page, rel, opts = {}) {
    const file = path.join(EVIDENCE, rel);
    ensureDir(path.dirname(file));
    await page.screenshot({ type: 'png', ...opts, path: file });
    return file;
}

async function stageShot(page, rel) {
    const file = path.join(EVIDENCE, rel);
    ensureDir(path.dirname(file));
    const el = page.locator('.stage-viewport').first();
    await el.screenshot({ path: file });
    return file;
}

async function canvasTexts(page) {
    return page.evaluate(() => {
        const now = performance.now();
        return window.__pb.texts.filter(t => now - t.at < 120).map(t => t.text);
    });
}

module.exports = {
    BASE,
    EVIDENCE,
    launch,
    newPage,
    openScene,
    setMode,
    controls,
    seek,
    setParam,
    shot,
    stageShot,
    canvasTexts,
    ensureDir,
    sleep: ms => new Promise(r => setTimeout(r, ms))
};
