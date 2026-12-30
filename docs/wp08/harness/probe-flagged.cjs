#!/usr/bin/env node
/**
 * WP08 复核探针（只读）：针对全量审计里 12 个被标记的场景，逐场景串行复跑
 *  - 播放/暂停、重置、2D 板书切换的实际可点击性（区分「产品缺陷」与「并发采集竞争」）
 *  - 数据抽屉图表实际渲染形态（SVG / Canvas），解释 svg=0 的口径来源
 * 每个场景独立 context，同一时刻只有一个浏览器，避免审计三 worker 的 CPU 竞争。
 *
 * 用法: node probe-flagged.cjs
 */
/* global document, window, getComputedStyle */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4321/';
const OUT = process.env.PROBE_OUT ?? '/tmp/wp08-audit/probe';
const T = Number(process.env.PROBE_CLICK_TIMEOUT ?? 8000);
const IDS = (process.env.PROBE_IDS ?? [
    'magnetic-field',
    'perpetuum-mobile',
    'newton-tube',
    'hall-effect',
    'adiabatic-compression',
    'bohr',
    'brownian-motion',
    'diffusion',
    'electron-diffraction',
    'melting-curve',
    'oil-film',
    'photoelectric'
].join(',')).split(',');

const catalog = JSON.parse(fs.readFileSync('/tmp/wp08-audit/data/catalog.json', 'utf8'));
const nameOf = id => catalog.scenes.find(s => s.id === id)?.name ?? id;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function openScene(page, id) {
    const name = nameOf(id);
    await page.locator('.directory-search-box input').fill(name);
    await sleep(250);
    const btns = page.locator('.directory-scene').filter({ hasText: name });
    const n = await btns.count();
    for (let i = 0; i < n; i++) {
        const raw = ((await btns.nth(i).textContent()) ?? '').trim().replace(/精讲\s*$/, '').trim();
        if (raw === name) {
            await btns.nth(i).click();
            return true;
        }
    }
    if (n > 0) {
        await btns.first().click();
        return true;
    }
    return false;
}

async function clickProbe(page, locator, label, out) {
    const info = { label, ok: false };
    try {
        const cnt = await locator.count();
        info.count = cnt;
        if (!cnt) {
            info.reason = 'not-found';
            return info;
        }
        info.enabled = await locator.first().isEnabled();
        if (!info.enabled) {
            info.reason = 'disabled';
            return info;
        }
        await locator.first().click({ timeout: T });
        info.ok = true;
    } catch (e) {
        info.reason = String(e.message).split('\n')[0].slice(0, 160);
        try {
            info.diag = await locator.first().evaluate(el => {
                const r = el.getBoundingClientRect();
                const cx = Math.round(r.x + r.width / 2);
                const cy = Math.round(r.y + r.height / 2);
                const hit = document.elementFromPoint(cx, cy);
                const cs = hit ? getComputedStyle(hit) : null;
                return {
                    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
                    visible: r.width > 0 && r.height > 0,
                    hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className).slice(0, 60)}` : null,
                    hitPointerEvents: cs?.pointerEvents ?? null,
                    docHidden: document.hidden,
                    now: Math.round(performance.now())
                };
            });
        } catch {
            /* ignore */
        }
    }
    void out;
    return info;
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({
        args: ['--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage']
    });
    const report = {};
    for (const id of IDS) {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        page.setDefaultTimeout(25000);
        const errs = [];
        page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
        const rec = { id, name: nameOf(id) };
        try {
            await page.goto(BASE, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('.directory-scene', { timeout: 40000 });
            await sleep(900);
            rec.opened = await openScene(page, id);
            await page.waitForSelector('.stage-viewport canvas', { timeout: 30000 });
            await sleep(1500);

            rec.buttons = await page.evaluate(() =>
                [...document.querySelectorAll('.playback-buttons button')].map(b => ({
                    title: b.title,
                    disabled: b.disabled,
                    cls: String(b.className)
                }))
            );

            const play = page.locator('.playback-buttons button[title="播放"], .playback-buttons button[title="暂停"]').first();
            const tBefore = await page.evaluate(() => {
                const el = [...document.querySelectorAll('.playback-controls span, .playback-controls .time')].find(e =>
                    /\d+\.\d+\s*s/.test(e.textContent || '')
                );
                return el?.textContent?.trim() ?? '';
            });
            rec.play = await clickProbe(page, play, 'play/pause', rec);
            await sleep(1400);
            const tAfter = await page.evaluate(() => {
                const el = [...document.querySelectorAll('.playback-controls span, .playback-controls .time')].find(e =>
                    /\d+\.\d+\s*s/.test(e.textContent || '')
                );
                return el?.textContent?.trim() ?? '';
            });
            rec.time = { before: tBefore, after: tAfter };
            await page.screenshot({ path: path.join(OUT, `${id}__play.jpg`) });

            rec.reset = await clickProbe(page, page.locator('.playback-buttons button[title="重置"]'), 'reset', rec);

            const twod = page.locator('.segmented-switch button').filter({ hasText: '2D 板书' }).first();
            rec.switch2d = await clickProbe(page, twod, '2d', rec);
            await sleep(900);
            rec.canvasAfter2d = await page.locator('.stage-viewport canvas').count();

            const dataBtn = page.locator('.stage-actions button', { hasText: '数据/图像' });
            if (await dataBtn.count()) {
                await dataBtn.first().click();
                await sleep(1600);
                rec.drawer = await page.evaluate(() => {
                    const d = document.querySelector('.classroom-data-drawer');
                    if (!d) return null;
                    const panel = d.querySelector('.graph-panel') ?? d;
                    const canvases = [...panel.querySelectorAll('canvas')];
                    const pixels = canvases.map(c => {
                        try {
                            const ctx2 = c.getContext('2d');
                            if (!ctx2) return null;
                            const { width: w, height: h } = c;
                            const data = ctx2.getImageData(0, 0, Math.min(w, 600), Math.min(h, 400)).data;
                            const seen = new Set();
                            for (let i = 0; i < data.length; i += 4 * 97)
                                seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
                            return { w, h, uniqueSampled: seen.size };
                        } catch {
                            return null;
                        }
                    });
                    return {
                        svg: panel.querySelectorAll('svg').length,
                        path: panel.querySelectorAll('path').length,
                        canvas: canvases.length,
                        canvasInk: pixels,
                        text: d.textContent.replace(/\s+/g, ' ').trim().slice(0, 320)
                    };
                });
                await page.screenshot({ path: path.join(OUT, `${id}__drawer.jpg`) });
            }
        } catch (e) {
            rec.fatal = String(e).split('\n')[0].slice(0, 200);
            await page.screenshot({ path: path.join(OUT, `${id}__error.jpg`) }).catch(() => {});
        }
        rec.pageErrors = errs;
        report[id] = rec;
        console.log(
            `[probe] ${id} open=${rec.opened} play=${rec.play?.ok ? 'OK' : rec.play?.reason} reset=${
                rec.reset?.ok ? 'OK' : rec.reset?.reason
            } 2d=${rec.switch2d?.ok ? 'OK' : rec.switch2d?.reason} drawer=${
                rec.drawer ? `svg=${rec.drawer.svg} canvas=${rec.drawer.canvas}` : 'n/a'
            } errs=${errs.length}${rec.fatal ? ' FATAL=' + rec.fatal : ''}`
        );
        await ctx.close();
    }
    await browser.close();
    fs.writeFileSync(path.join(OUT, 'probe-report.json'), JSON.stringify(report, null, 1));
    console.log('[probe] →', path.join(OUT, 'probe-report.json'));
})();
