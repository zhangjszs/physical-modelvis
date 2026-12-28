/**
 * WP01 全量实验真实浏览器审计 — 采集器
 *
 * 只读审计: 只驱动界面 (搜索目录 / 切模式 / 播放 / 调参 / 开数据抽屉 / 切主题),
 * 不修改业务源码, 不写入 localStorage 以外任何站点状态。
 *
 * 用法:
 *   node audit-wp01/tools/audit.mjs --worker=0/2
 *   node audit-wp01/tools/audit.mjs --scenes=projectile,spring --force
 *
 * 产出: audit-wp01/data/scenes/<sceneId>.json + audit-wp01/shots/<sceneId>/*.jpg
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/workspace/physical-modelvis-pcthajmo';
const OUT = path.join(ROOT, 'audit-wp01');
const BASE = process.env.AUDIT_BASE ?? 'http://127.0.0.1:4321/';
const VIEWPORTS = [
    { w: 320, h: 640, label: '320x640' },
    { w: 390, h: 844, label: '390x844' },
    { w: 768, h: 1024, label: '768x1024' },
    { w: 1366, h: 768, label: '1366x768' },
    { w: 1440, h: 900, label: '1440x900' },
    { w: 1920, h: 1080, label: '1920x1080' }
];
const ARGS = process.argv.slice(2);
const arg = (name, dflt = null) => {
    const hit = ARGS.find(a => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const FORCE = ARGS.includes('--force');
const [wIdx, wTotal] = (arg('worker', '0/1') + '/1').split('/').slice(0, 2).map(Number);
const ONLY = (arg('scenes', '') || '').split(',').filter(Boolean);
const LIMIT = Number(arg('limit', '0'));

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'audit-wp01/data/catalog.json'), 'utf8'));
let scenes = catalog.scenes;
if (ONLY.length) scenes = scenes.filter(s => ONLY.includes(s.id));
scenes = scenes.filter((_, i) => i % wTotal === wIdx);
if (LIMIT) scenes = scenes.slice(0, LIMIT);

const SHOTS = path.join(OUT, 'shots');
const DATA = path.join(OUT, 'data/scenes');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const log = (...a) => console.log(`[w${wIdx}]`, ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- 图像分析页 (浏览器内解码截图, 做像素级统计) ---------------- */
async function createAnalyzer(browser) {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.goto('about:blank');
    return {
        async stats(buf, crop, maskRects) {
            const dataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
            return page.evaluate(
                async ({ dataUrl, crop, maskRects }) => {
                    const img = new Image();
                    img.src = dataUrl;
                    await img.decode();
                    const sx = Math.max(0, Math.round(crop?.x ?? 0));
                    const sy = Math.max(0, Math.round(crop?.y ?? 0));
                    const sw = Math.min(img.width - sx, Math.round(crop?.width ?? img.width));
                    const sh = Math.min(img.height - sy, Math.round(crop?.height ?? img.height));
                    if (sw <= 0 || sh <= 0) return null;
                    const c = document.createElement('canvas');
                    c.width = sw;
                    c.height = sh;
                    const ctx = c.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
                    const d = ctx.getImageData(0, 0, sw, sh).data;
                    // HUD 遮罩 (视口坐标 -> 裁剪内坐标), 统计物理内容时排除
                    const mask = new Uint8Array(sw * sh);
                    let masked = 0;
                    for (const r of maskRects ?? []) {
                        const x0 = Math.max(0, Math.round(r.x - sx));
                        const y0 = Math.max(0, Math.round(r.y - sy));
                        const x1 = Math.min(sw, Math.round(r.x + (r.w ?? r.width) - sx));
                        const y1 = Math.min(sh, Math.round(r.y + (r.h ?? r.height) - sy));
                        for (let y = y0; y < y1; y++) {
                            for (let x = x0; x < x1; x++) {
                                if (!mask[y * sw + x]) {
                                    mask[y * sw + x] = 1;
                                    masked++;
                                }
                            }
                        }
                    }
                    const total = sw * sh - masked;
                    const lum = new Uint8Array(sw * sh);
                    const hist = new Map();
                    let sum = 0,
                        sum2 = 0,
                        dark = 0,
                        white = 0,
                        sat = 0;
                    for (let p = 0; p < sw * sh; p++) {
                        if (mask[p]) continue;
                        const i = p * 4;
                        const r = d[i],
                            g = d[i + 1],
                            b = d[i + 2];
                        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                        lum[p] = l;
                        sum += l;
                        sum2 += l * l;
                        if (l < 12) dark++;
                        if (l > 245) white++;
                        if (Math.max(r, g, b) - Math.min(r, g, b) > 32) sat++;
                        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
                        hist.set(key, (hist.get(key) ?? 0) + 1);
                    }
                    const n = Math.max(1, total);
                    const mean = sum / n;
                    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
                    let bgKey = 0,
                        bgCount = -1;
                    for (const [k, v] of hist) {
                        if (v > bgCount) {
                            bgCount = v;
                            bgKey = k;
                        }
                    }
                    const bg = { r: ((bgKey >> 8) & 15) * 17, g: ((bgKey >> 4) & 15) * 17, b: (bgKey & 15) * 17 };
                    let nonBg = 0,
                        ink = 0,
                        edge = 0;
                    let minX = sw,
                        minY = sh,
                        maxX = -1,
                        maxY = -1;
                    for (let y = 0; y < sh; y++) {
                        for (let x = 0; x < sw; x++) {
                            const p = y * sw + x;
                            if (mask[p]) continue;
                            const i = p * 4;
                            const dr = Math.abs(d[i] - bg.r),
                                dg = Math.abs(d[i + 1] - bg.g),
                                db = Math.abs(d[i + 2] - bg.b);
                            const diff = Math.max(dr, dg, db);
                            if (diff > 16) nonBg++;
                            if (diff > 40) {
                                ink++;
                                if (x < minX) minX = x;
                                if (y < minY) minY = y;
                                if (x > maxX) maxX = x;
                                if (y > maxY) maxY = y;
                            }
                            if (x > 0 && !mask[p - 1] && Math.abs(lum[p] - lum[p - 1]) > 24) edge++;
                            else if (y > 0 && !mask[p - sw] && Math.abs(lum[p] - lum[p - sw]) > 24) edge++;
                        }
                    }
                    const bbox =
                        maxX >= 0
                            ? {
                                  x: minX,
                                  y: minY,
                                  width: maxX - minX + 1,
                                  height: maxY - minY + 1,
                                  areaRatio: +(((maxX - minX + 1) * (maxY - minY + 1)) / n).toFixed(3)
                              }
                            : null;
                    return {
                        w: sw,
                        h: sh,
                        maskedRatio: +((masked / (sw * sh)) || 0).toFixed(3),
                        meanLum: +mean.toFixed(1),
                        stdLum: +std.toFixed(1),
                        uniqueColors: hist.size,
                        bg,
                        bgShare: +(bgCount / n).toFixed(3),
                        nonBgRatio: +(nonBg / n).toFixed(4),
                        inkRatio: +(ink / n).toFixed(4),
                        saturatedRatio: +(sat / n).toFixed(4),
                        darkRatio: +(dark / n).toFixed(3),
                        whiteRatio: +(white / n).toFixed(3),
                        edgeRatio: +(edge / n).toFixed(4),
                        bbox
                    };
                },
                { dataUrl, crop, maskRects }
            );
        },
        async diff(bufA, bufB) {
            const a = `data:image/jpeg;base64,${bufA.toString('base64')}`;
            const b = `data:image/jpeg;base64,${bufB.toString('base64')}`;
            return page.evaluate(
                async ({ a, b }) => {
                    const load = async src => {
                        const img = new Image();
                        img.src = src;
                        await img.decode();
                        const c = document.createElement('canvas');
                        c.width = img.width;
                        c.height = img.height;
                        const ctx = c.getContext('2d', { willReadFrequently: true });
                        ctx.drawImage(img, 0, 0);
                        return ctx.getImageData(0, 0, c.width, c.height);
                    };
                    const A = await load(a);
                    const B = await load(b);
                    const w = Math.min(A.width, B.width);
                    const h = Math.min(A.height, B.height);
                    let changed = 0,
                        strong = 0;
                    const total = w * h;
                    for (let y = 0; y < h; y++) {
                        for (let x = 0; x < w; x++) {
                            const i = (y * A.width + x) * 4;
                            const j = (y * B.width + x) * 4;
                            const d =
                                Math.abs(A.data[i] - B.data[j]) +
                                Math.abs(A.data[i + 1] - B.data[j + 1]) +
                                Math.abs(A.data[i + 2] - B.data[j + 2]);
                            if (d > 24) changed++;
                            if (d > 90) strong++;
                        }
                    }
                    return { changedRatio: +(changed / total).toFixed(4), strongRatio: +(strong / total).toFixed(4) };
                },
                { a, b }
            );
        },
        close: () => page.close()
    };
}

/* ---------------- 页面侧采集 ---------------- */
async function viewportMetrics(page) {
    return page.evaluate(() => {
        const vw = innerWidth;
        const vh = innerHeight;
        const visible = el => {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return (
                cs.display !== 'none' &&
                cs.visibility !== 'hidden' &&
                Number(cs.opacity) > 0.05 &&
                r.width > 0 &&
                r.height > 0
            );
        };
        /** 被滚动容器裁剪后的有效矩形; 裁剪后 <50% 视为「不可见」 */
        const effectiveRect = el => {
            const r = el.getBoundingClientRect();
            let x1 = r.x,
                y1 = r.y,
                x2 = r.x + r.width,
                y2 = r.y + r.height;
            for (let p = el.parentElement; p; p = p.parentElement) {
                const cs = getComputedStyle(p);
                const ox = cs.overflowX,
                    oy = cs.overflowY;
                if (ox === 'visible' && oy === 'visible') continue;
                const pr = p.getBoundingClientRect();
                if (ox !== 'visible') {
                    x1 = Math.max(x1, pr.x);
                    x2 = Math.min(x2, pr.x + pr.width);
                }
                if (oy !== 'visible') {
                    y1 = Math.max(y1, pr.y);
                    y2 = Math.min(y2, pr.y + pr.height);
                }
            }
            const w = Math.max(0, x2 - x1);
            const h = Math.max(0, y2 - y1);
            const ratio = r.width * r.height > 0 ? (w * h) / (r.width * r.height) : 0;
            return { x: x1, y: y1, w, h, ratio };
        };
        const rect = el => {
            const r = el.getBoundingClientRect();
            return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
        };
        const textEls = [...document.querySelectorAll('body *')].filter(
            el =>
                visible(el) &&
                [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0) &&
                el.tagName !== 'SCRIPT' &&
                el.tagName !== 'STYLE'
        );
        const items = [];
        for (const el of textEls) {
            const eff = effectiveRect(el);
            if (eff.ratio < 0.5 || eff.w < 2 || eff.h < 2) continue;
            const cs = getComputedStyle(el);
            items.push({
                el,
                cls: String(el.className || '').slice(0, 60),
                text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
                x: eff.x,
                y: eff.y,
                w: eff.w,
                h: eff.h,
                fs: parseFloat(cs.fontSize) || 0,
                clippedX: el.scrollWidth > el.clientWidth + 2 && cs.overflow !== 'visible',
                clippedY: el.scrollHeight > el.clientHeight + 2 && cs.overflow !== 'visible'
            });
        }
        const overlaps = [];
        for (let i = 0; i < items.length; i++) {
            for (let j = i + 1; j < items.length; j++) {
                const a = items[i],
                    b = items[j];
                const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
                const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
                if (x * y < 30) continue;
                if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
                // 同一滚动容器内的列表项不互判(容器裁剪已在上方处理)
                if (a.el.closest('.textbook-directory') && b.el.closest('.textbook-directory')) continue;
                overlaps.push({
                    a: a.text,
                    b: b.text,
                    area: Math.round(x * y),
                    ratio: +((x * y) / Math.min(a.w * a.h, b.w * b.h)).toFixed(2)
                });
            }
        }
        const clipped = items.filter(t => t.clippedX || t.clippedY).map(t => ({ text: t.text, cls: t.cls }));
        const offscreen = items
            .filter(t => t.x < -2 || t.y < -2 || t.x + t.w > vw + 2 || t.y + t.h > vh + 2)
            .filter(t => !t.el.closest('.textbook-directory'))
            .map(t => ({ text: t.text, cls: t.cls, x: Math.round(t.x), y: Math.round(t.y) }));
        const stage = document.querySelector('.stage-viewport');
        const stageRect = stage ? rect(stage) : null;
        const stageArea = stageRect ? stageRect.w * stageRect.h : 0;
        const hudSelectors = [
            '.measurement-toolbar',
            '.view-preset-bar',
            '.pendulum-stage-readout-panel',
            '.rig-stage-readout',
            '.rig-readout-dock',
            '.pendulum-readout-dock',
            '.stage-canvas-hint',
            '.stage-badge'
        ];
        const hud = [];
        const pushHud = (sel, el) => {
            if (!visible(el)) return;
            const r = rect(el);
            if (r.w * r.h > stageArea * 0.6) return; // 容器本身, 不算 HUD
            if (r.w > stageRect.w * 0.9) return;
            hud.push({ sel, ...r });
        };
        for (const sel of hudSelectors) {
            for (const el of document.querySelectorAll(sel)) pushHud(sel, el);
        }
        for (const el of document.querySelectorAll('.stage-viewport *')) {
            const cs = getComputedStyle(el);
            if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 16) continue;
            pushHud('abs:' + String(el.className || el.tagName).slice(0, 40), el);
        }
        let docOverflowX = false;
        const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
        if (sw > vw + 1) {
            docOverflowX = getComputedStyle(document.body).overflowX !== 'hidden' && sw > vw + 1;
        }
        return {
            vw,
            vh,
            scrollWidth: sw,
            docOverflowX,
            stageRect,
            textCount: items.length,
            overlaps: overlaps.sort((a, b) => b.area - a.area).slice(0, 8),
            overlapCount: overlaps.length,
            clipped,
            offscreen: offscreen.slice(0, 10),
            hud: hud.slice(0, 20)
        };
    });
}

async function stageText(page) {
    return page.evaluate(() => {
        const q = s => document.querySelector(s)?.textContent?.trim() ?? '';
        return {
            heading: q('.stage-heading h2'),
            kicker: q('.stage-kicker'),
            readoutDock: q('.rig-readout-dock'),
            stageReadout: [...document.querySelectorAll('.pendulum-stage-readout, .rig-stage-readout')]
                .map(e => e.textContent.trim())
                .join(' | ')
                .slice(0, 600),
            timeCurrent: document.querySelector('.playback-timeline .time-label')?.textContent?.trim() ?? '',
            timeTotal: [...document.querySelectorAll('.playback-timeline .time-label')].pop()?.textContent?.trim() ?? '',
            modeBadge: q('.stage-mode-badge'),
            errorBanner: [...document.querySelectorAll('.equipment-error')]
                .filter(e => getComputedStyle(e).display !== 'none')
                .map(e => e.textContent.trim())
                .join(' | '),
            loading: [...document.querySelectorAll('.equipment-loading')]
                .filter(e => getComputedStyle(e).display !== 'none')
                .map(e => e.textContent.trim())
                .join(' | ')
        };
    });
}

/** 打开目录搜索 → 精确点名字 */
async function openScene(page, scene) {
    const input = page.locator('.directory-search-box input');
    if (!(await input.count())) {
        // 窄视口下目录收进抽屉
        await page.locator('.directory-drawer-trigger').click();
        await page.waitForTimeout(300);
    }
    await page.locator('.directory-search-box input').fill(scene.name);
    await page.waitForTimeout(220);
    const btn = page.locator('.directory-scene').filter({ hasText: scene.name });
    const n = await btn.count();
    let clicked = false;
    for (let i = 0; i < n; i++) {
        const raw = (await btn.nth(i).textContent())?.trim() ?? '';
        const t = raw.replace(/精讲\s*$/, '').trim();
        if (t === scene.name) {
            await btn.nth(i).click();
            clicked = true;
            break;
        }
    }
    if (!clicked) {
        if (n === 0) {
            // 名称搜索不到时退回 id 搜索
            await page.locator('.directory-search-box input').fill(scene.id);
            await page.waitForTimeout(220);
            const b2 = page.locator('.directory-scene').filter({ hasText: scene.name });
            if (await b2.count()) {
                await b2.first().click();
                clicked = true;
            }
        } else {
            await btn.first().click();
            clicked = true;
        }
    }
    if (!clicked) throw new Error('目录中找不到场景: ' + scene.name);
    // 清空搜索: 搜索结果浮层会盖住章节列表, 污染后续截图与重叠检测
    await page.locator('.directory-search-box input').fill('');
    await page.waitForTimeout(180);
    // 清空搜索, 避免影响后续
    await page.waitForFunction(
        name => document.querySelector('.stage-heading h2')?.textContent?.trim() === name,
        scene.name,
        { timeout: 15000 }
    );
    await page.waitForSelector('.stage-viewport canvas', { timeout: 20000 });
}

async function waitStageSettled(page, { threeD }) {
    // 3D rig / 2D 画布首帧
    const deadline = Date.now() + 18000;
    while (Date.now() < deadline) {
        const st = await page.evaluate(() => ({
            loading: [...document.querySelectorAll('.equipment-loading')].filter(
                e => getComputedStyle(e).display !== 'none'
            ).length,
            canvas: document.querySelectorAll('.stage-viewport canvas').length
        }));
        if (st.loading === 0 && st.canvas > 0) break;
        await sleep(250);
    }
    await sleep(threeD ? 900 : 500);
    // 等两帧稳定
    await page.evaluate(
        () =>
            new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))
    );
}

async function setMode(page, mode) {
    const target = mode === '3d' ? '🧊 3D 器材' : '📐 2D 板书';
    const btn = page.locator('.segmented-switch button', { hasText: target });
    if (!(await btn.count())) return false;
    const active = await page.evaluate(sel => {
        const b = [...document.querySelectorAll('.segmented-switch button')].find(x =>
            x.textContent.includes(sel)
        );
        return b ? b.className.includes('btn-primary') : false;
    }, mode === '3d' ? '3D' : '2D');
    if (!active) {
        await btn.first().click();
        await page.waitForTimeout(mode === '3d' ? 1400 : 700);
    }
    return true;
}

async function shoot(page, file, opts = {}) {
    const buf = await page.screenshot({ type: 'jpeg', quality: 82, ...opts });
    fs.writeFileSync(file, buf);
    return buf;
}

async function setSlider(page, selector, value) {
    return page.evaluate(
        ({ selector, value }) => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(el, String(value));
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return el.value;
        },
        { selector, value }
    );
}

async function readParams(page) {
    return page.evaluate(() =>
        [...document.querySelectorAll('.param-item')].map(item => ({
            label: item.querySelector('.param-label')?.textContent?.trim() ?? '',
            unit: item.querySelector('.param-unit')?.textContent?.trim() ?? '',
            min: item.querySelector('.param-slider')?.min ?? null,
            max: item.querySelector('.param-slider')?.max ?? null,
            step: item.querySelector('.param-slider')?.step ?? null,
            value: item.querySelector('.param-slider')?.value ?? null,
            desc: item.querySelector('.param-desc')?.textContent?.trim() ?? '',
            disabled: item.querySelector('.param-slider')?.disabled ?? false
        }))
    );
}

async function readTimes(page) {
    return page.evaluate(() => {
        const labels = [...document.querySelectorAll('.playback-timeline .time-label')].map(e =>
            e.textContent.trim()
        );
        const slider = document.querySelector('.timeline-slider');
        return {
            current: labels[0] ?? '',
            total: labels[labels.length - 1] ?? '',
            sliderValue: slider ? Number(slider.value) : null,
            sliderMax: slider ? Number(slider.max) : null,
            disabled: slider ? slider.disabled : null
        };
    });
}

async function dataDrawerStats(page) {
    return page.evaluate(() => {
        const d = document.querySelector('.classroom-data-drawer');
        if (!d) return null;
        // 图表区只看 .graph-panel，避免把侧栏 StateInspector 的空态误判为图表为空
        const chart = d.querySelector('.graph-panel') ?? d;
        const svgs = [...chart.querySelectorAll('svg')];
        const polyPoints = [...chart.querySelectorAll('polyline')].map(p => p.getAttribute('points') || '');
        const rechartsLines = chart.querySelectorAll(
            '.recharts-line-curve, .recharts-area-area, .recharts-bar-rectangle'
        ).length;
        const text = d.textContent.replace(/\s+/g, ' ').trim();
        return {
            svgCount: svgs.length,
            pathCount: chart.querySelectorAll('path').length,
            polylineCount: polyPoints.length,
            polylineEmpty: polyPoints.filter(p => p.trim().length < 6).length,
            rechartsLines,
            chartHeadings: [...chart.querySelectorAll('h3, h4')].map(e => e.textContent.trim()).slice(0, 4),
            figcaptions: [...chart.querySelectorAll('figcaption')].map(e => e.textContent.trim()).slice(0, 4),
            empties: [...chart.querySelectorAll('.empty-state')].map(e => e.textContent.trim()),
            sideEmpties: [...d.querySelectorAll('.classroom-data-side .empty-state')].map(e =>
                e.textContent.trim()
            ),
            textLength: text.length,
            text: text.slice(0, 900),
            hasNaN: /NaN|Infinity|undefined/.test(text)
        };
    });
}

/* ---------------- 单场景审计 ---------------- */
async function auditScene(ctx, scene, analyzer) {
    const page = ctx.page;
    const dir = path.join(SHOTS, scene.id);
    fs.mkdirSync(dir, { recursive: true });
    const rec = {
        sceneId: scene.id,
        name: scene.name,
        model: scene.model,
        hasRig: scene.hasRig,
        capturedAt: new Date().toISOString(),
        captures: [],
        interactions: {},
        themes: [],
        console: [],
        pageErrors: [],
        failedRequests: [],
        issues: []
    };
    const issues = rec.issues;
    const addIssue = o => {
        issues.push({ sceneId: scene.id, ...o });
    };

    const onConsole = m => {
        if (m.type() === 'error' || m.type() === 'warning') {
            const t = m.text();
            if (/fonts\.googleapis|fonts\.gstatic|ERR_NAME_NOT_RESOLVED|favicon/.test(t)) return;
            rec.console.push({ type: m.type(), text: t.slice(0, 300) });
        }
    };
    const onPageError = e => rec.pageErrors.push(String(e).slice(0, 300));
    const onFailed = r => {
        const u = r.url();
        if (/fonts\.googleapis|fonts\.gstatic|favicon/.test(u)) return;
        rec.failedRequests.push({ url: u.slice(0, 160), status: r.failure()?.errorText ?? '' });
    };
    page.on('console', onConsole);
    page.on('pageerror', onPageError);
    page.on('requestfailed', onFailed);
    try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await openScene(page, scene);
        await waitStageSettled(page, { threeD: true });

        const text0 = await stageText(page);
        rec.initial = text0;
        if (text0.errorBanner) {
            addIssue({
                category: '3D 异常回退',
                severity: 'critical',
                mode: '3d',
                viewport: '1440x900',
                reproduction: `打开场景「${scene.name}」，默认 3D 器材模式`,
                expected: '3D 器材正常渲染',
                actual: `出现错误横幅：${text0.errorBanner}`,
                screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                evidence: { errorBanner: text0.errorBanner }
            });
        }

        /* ----- 1. 六档分辨率 × 两种渲染模式 截图 + DOM/像素指标 ----- */
        for (const mode of ['3d', '2d']) {
            const ok = await setMode(page, mode);
            if (!ok) {
                rec.modes = rec.modes ?? [];
                rec.modes.push({ mode, supported: false });
                continue;
            }
            await waitStageSettled(page, { threeD: mode === '3d' });
            for (const vp of VIEWPORTS) {
                await page.setViewportSize({ width: vp.w, height: vp.h });
                await sleep(vp.w <= 390 ? 650 : 450);
                await page.evaluate(
                    () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))
                );
                const file = path.join(dir, `${mode}_${vp.label}.jpg`);
                const buf = await shoot(page, file);
                const dom = await viewportMetrics(page);
                const st = await stageText(page);
                const stageStats =
                    dom.stageRect && dom.stageRect.w > 8
                        ? await analyzer.stats(
                              buf,
                              {
                                  x: dom.stageRect.x,
                                  y: dom.stageRect.y,
                                  width: dom.stageRect.w,
                                  height: dom.stageRect.h
                              },
                              dom.hud
                          )
                        : null;
                const cap = {
                    mode,
                    viewport: vp.label,
                    screenshot: `shots/${scene.id}/${mode}_${vp.label}.jpg`,
                    stageRect: dom.stageRect,
                    pixels: stageStats,
                    dom: {
                        docOverflowX: dom.docOverflowX,
                        scrollWidth: dom.scrollWidth,
                        clipCount: dom.clipped.length,
                        clipped: dom.clipped.slice(0, 6),
                        offscreenCount: dom.offscreen.length,
                        offscreen: dom.offscreen.slice(0, 8),
                        overlapCount: dom.overlapCount,
                        overlaps: dom.overlaps.slice(0, 6),
                        hud: dom.hud
                    },
                    text: st,
                    status: 'pass',
                    flags: []
                };
                // 自动判据
                const p = stageStats;
                if (st.errorBanner) {
                    cap.flags.push('error-banner');
                }
                if (st.loading && /加载/.test(st.loading)) cap.flags.push('loading-stuck');
                if (p) {
                    if (p.meanLum < 12) cap.flags.push('black-screen');
                    if (p.uniqueColors <= 6 && p.nonBgRatio < 0.02) cap.flags.push('blank-stage');
                    if (p.inkRatio < 0.0015) cap.flags.push('empty-stage');
                    if (mode === '3d' && p.saturatedRatio < 0.002) cap.flags.push('no-3d-equipment');
                }
                if (dom.stageRect) {
                    const visibleH = Math.max(
                        0,
                        Math.min(dom.stageRect.y + dom.stageRect.h, vp.h) - Math.max(dom.stageRect.y, 0)
                    );
                    cap.stageVisibleRatio = +(visibleH / Math.max(1, dom.stageRect.h)).toFixed(2);
                    if (vp.w <= 390 && cap.stageVisibleRatio < 0.6) cap.flags.push('stage-below-fold');
                }
                if (dom.overlapCount > 0) cap.flags.push('text-overlap');
                if (dom.docOverflowX) cap.flags.push('doc-overflow-x');
                if (dom.clipped.length) cap.flags.push('text-clipped');
                if (dom.offscreen.length) cap.flags.push('offscreen');
                cap.status = cap.flags.length ? 'flag' : 'pass';
                rec.captures.push(cap);
            }
        }

        /* ----- 2. 交互 (1440×900, 默认 3D) ----- */
        await page.setViewportSize({ width: 1440, height: 900 });
        await setMode(page, scene.hasRig ? '3d' : '2d');
        await sleep(600);
        const inter = rec.interactions;

        const t0 = await readTimes(page);
        inter.t0 = t0;
        const baseShot = await shoot(page, path.join(dir, 'interact_3d_t0.jpg'));
        const stageRect = await page.evaluate(() => {
            const r = document.querySelector('.stage-viewport')?.getBoundingClientRect();
            return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
        });
        const crop = stageRect;

        // 播放
        const staticNote = await page.locator('.static-board-note').count();
        const playDisabled = await page.evaluate(() => {
            const b = [...document.querySelectorAll('.playback-buttons button')].find(x => /播放/.test(x.title || ''));
            return b ? b.disabled : null;
        });
        const playBtn = page.locator('.playback-buttons button[title="播放"], .playback-buttons button[title="暂停"]').first();
        if (playDisabled) {
            inter.play = { disabled: true, staticNote };
            if (!staticNote) {
                addIssue({
                    category: '播放按钮不可用',
                    severity: 'critical',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」`,
                    expected: '仿真结果就绪后播放按钮可点击',
                    actual: '播放按钮处于 disabled 状态',
                    screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                    evidence: { time: t0 }
                });
            }
        } else if (await playBtn.count()) {
            await playBtn.click();
            await sleep(1300);
            const playingShot = await shoot(page, path.join(dir, 'interact_3d_playing.jpg'));
            const tPlaying = await readTimes(page);
            const diff = await analyzer.diff(baseShot, playingShot);
            await playBtn.click(); // 暂停
            await sleep(250);
            const tPaused1 = await readTimes(page);
            await sleep(700);
            const tPaused2 = await readTimes(page);
            inter.play = {
                start: t0,
                during: tPlaying,
                paused: tPaused1,
                pausedAfter700ms: tPaused2,
                diff,
                timeAdvanced: Number(tPlaying.current.replace('s', '')) - Number(t0.current.replace('s', ''))
            };
            if (!staticNote && !(inter.play.timeAdvanced > 0.02)) {
                addIssue({
                    category: '播放后没有实际变化',
                    severity: 'critical',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 点击播放，等待 1.3s`,
                    expected: '时间轴推进，物理画面随时间变化',
                    actual: `时间 ${t0.current} → ${tPlaying.current}，strobe 位移 ${(diff.changedRatio * 100).toFixed(2)}%`,
                    screenshot: `shots/${scene.id}/interact_3d_playing.jpg`,
                    evidence: { diff, t0, tPlaying }
                });
            } else if (diff.changedRatio < 0.004) {
                addIssue({
                    category: '播放后没有实际变化',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 点击播放 1.3s`,
                    expected: '舞台画面随时间推进出现可见变化',
                    actual: `时间推进到 ${tPlaying.current}，但舞台像素变化仅 ${(diff.changedRatio * 100).toFixed(2)}%（强变化 ${(diff.strongRatio * 100).toFixed(2)}%）`,
                    screenshot: `shots/${scene.id}/interact_3d_playing.jpg`,
                    evidence: { diff }
                });
            }
            if (Math.abs(Number(tPaused2.current.replace('s', '')) - Number(tPaused1.current.replace('s', ''))) > 0.03) {
                addIssue({
                    category: '暂停无效',
                    severity: 'critical',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 播放 1.3s → 暂停 → 等待 0.7s`,
                    expected: '暂停后时间冻结',
                    actual: `暂停 0.7s 内时间从 ${tPaused1.current} 变为 ${tPaused2.current}`,
                    screenshot: `shots/${scene.id}/interact_3d_playing.jpg`,
                    evidence: { tPaused1, tPaused2 }
                });
            }
        } else {
            addIssue({
                category: '无效按钮和控制器',
                severity: 'critical',
                mode: '3d',
                viewport: '1440x900',
                reproduction: `打开「${scene.name}」`,
                expected: '底部播放控制条存在播放按钮',
                actual: '找不到播放按钮',
                screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                evidence: {}
            });
        }

        // 重置
        const resetBtn = page.locator('.playback-buttons button[title="重置"]');
        await resetBtn.click();
        await sleep(350);
        const tReset = await readTimes(page);
        inter.reset = tReset;
        if (!(Number(tReset.current.replace('s', '')) < 0.05)) {
            addIssue({
                category: '重置无效',
                severity: 'major',
                mode: '3d',
                viewport: '1440x900',
                reproduction: `打开「${scene.name}」→ 播放 → 点击重置`,
                expected: '时间回到 0.00s',
                actual: `时间仍为 ${tReset.current}`,
                screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                evidence: { tReset }
            });
        }

        // 单步
        const stepBtn = page.locator('.playback-buttons button[title="前进一步"]');
        if ((await stepBtn.count()) && !(await page.evaluate(() => document.querySelector('.playback-buttons button[title="前进一步"]')?.disabled))) {
            const before = await readTimes(page);
            const beforeShot = await shoot(page, path.join(dir, 'interact_3d_step_before.jpg'));
            await stepBtn.click();
            await sleep(450);
            const after = await readTimes(page);
            const afterShot = await shoot(page, path.join(dir, 'interact_3d_step_after.jpg'));
            const diff = await analyzer.diff(beforeShot, afterShot);
            inter.step = { before, after, diff, advanced: (after.sliderValue ?? 0) - (before.sliderValue ?? 0) };
            if (!(inter.step.advanced > 1e-9)) {
                addIssue({
                    category: '单步无效',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 点击前进一步`,
                    expected: '时间前进一个步长',
                    actual: `时间轴值 ${before.sliderValue} → ${after.sliderValue}`,
                    screenshot: `shots/${scene.id}/interact_3d_step_after.jpg`,
                    evidence: inter.step
                });
            } else if (after.current === before.current && diff.changedRatio < 0.001) {
                addIssue({
                    category: '单步步长不可感知',
                    severity: 'minor',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 点击前进一步`,
                    expected: '单步后时间读数或画面出现可感知变化',
                    actual: `时间轴 ${before.sliderValue} → ${(+after.sliderValue).toFixed(4)}（步长 ${inter.step.advanced.toFixed(4)}s），两位小数读数仍为 ${after.current}，画面变化 ${(diff.changedRatio * 100).toFixed(2)}%`,
                    screenshot: `shots/${scene.id}/interact_3d_step_after.jpg`,
                    evidence: inter.step
                });
            }
            await page.locator('.playback-buttons button[title="重置"]').click();
            await sleep(300);
        }

        // 时间轴拖动
        const timeline = await readTimes(page);
        if (timeline.sliderMax && timeline.sliderMax > 0) {
            const target = +(timeline.sliderMax * 0.6).toFixed(3);
            await setSlider(page, '.timeline-slider', target);
            await sleep(500);
            const t60 = await readTimes(page);
            const midShot = await shoot(page, path.join(dir, 'interact_3d_t60.jpg'));
            const diff60 = await analyzer.diff(baseShot, midShot);
            inter.timeline = { target, read: t60, diff: diff60 };
            if (Math.abs(Number(t60.current.replace('s', '')) - target) > Math.max(0.15, target * 0.05)) {
                addIssue({
                    category: '时间轴拖动无效',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 拖动时间轴到 60%（${target}s）`,
                    expected: `当前时间读数约为 ${target}s，画面随之变化`,
                    actual: `读数 ${t60.current}，画面变化 ${(diff60.changedRatio * 100).toFixed(2)}%`,
                    screenshot: `shots/${scene.id}/interact_3d_t60.jpg`,
                    evidence: inter.timeline
                });
            } else if (diff60.changedRatio < 0.003) {
                addIssue({
                    category: '时间轴拖动后画面不变',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 拖动时间轴到 60%`,
                    expected: '画面随物理时间更新',
                    actual: `读数 ${t60.current}，画面像素变化仅 ${(diff60.changedRatio * 100).toFixed(2)}%`,
                    screenshot: `shots/${scene.id}/interact_3d_t60.jpg`,
                    evidence: inter.timeline
                });
            }
            await setSlider(page, '.timeline-slider', 0);
            await sleep(300);
        }

        // 2D 板书播放检查
        if (await setMode(page, '2d')) {
            await waitStageSettled(page, { threeD: false });
            await setSlider(page, '.timeline-slider', 0);
            await sleep(300);
            const b2 = await shoot(page, path.join(dir, 'interact_2d_t0.jpg'));
            const play2 = page.locator('.playback-buttons button[title="播放"]');
            if (await play2.count()) {
                await play2.click();
                await sleep(1200);
                const mid2 = await shoot(page, path.join(dir, 'interact_2d_playing.jpg'));
                const d2 = await analyzer.diff(b2, mid2);
                const t2 = await readTimes(page);
                inter.play2d = { before: t0, during: t2, diff: d2 };
                if (d2.changedRatio < 0.002) {
                    addIssue({
                        category: '2D 板书播放后无可见变化',
                        severity: 'major',
                        mode: '2d',
                        viewport: '1440x900',
                        reproduction: `打开「${scene.name}」→ 切 2D 板书 → 播放 1.2s`,
                        expected: '2D 板书随物理时间更新',
                        actual: `时间 ${t2.current}，板书像素变化 ${(d2.changedRatio * 100).toFixed(2)}%`,
                        screenshot: `shots/${scene.id}/interact_2d_playing.jpg`,
                        evidence: inter.play2d
                    });
                }
                const pause2 = page.locator('.playback-buttons button[title="暂停"]');
                if (await pause2.count()) await pause2.click();
            }
            await setMode(page, '3d');
            await waitStageSettled(page, { threeD: true });
        }

        // 参数面板
        const paramTab = page.locator('.inspector-tabs button', { hasText: '参数' });
        if (await paramTab.count()) {
            await paramTab.click();
            await page.waitForTimeout(500);
            const params = await readParams(page);
            inter.params = params;
            // 参数与配置一致性
            const declared = scene.params;
            const mismatched = [];
            for (const d of declared) {
                const dom = params.find(p => p.label === d.label);
                if (!dom) {
                    mismatched.push({ label: d.label, issue: '参数面板缺失' });
                    continue;
                }
                if (dom.unit !== (d.unit ?? '')) mismatched.push({ label: d.label, issue: `单位不一致 DOM=${dom.unit} 声明=${d.unit}` });
                if (Math.abs(Number(dom.value) - Number(d.default)) > 1e-9)
                    mismatched.push({ label: d.label, issue: `默认值不一致 DOM=${dom.value} 声明=${d.default}` });
                if (Number(dom.min) !== Number(d.min) || Number(dom.max) !== Number(d.max))
                    mismatched.push({ label: d.label, issue: `范围不一致 DOM=[${dom.min},${dom.max}] 声明=[${d.min},${d.max}]` });
            }
            const extra = params.filter(p => !declared.some(d => d.label === p.label));
            rec.paramCheck = { mismatched, extra, count: params.length };
            if (mismatched.length || extra.length) {
                addIssue({
                    category: '参数与配置不一致',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 右侧「⚙️ 参数调试」`,
                    expected: '参数名称/单位/默认值/范围与场景声明一致',
                    actual: JSON.stringify({ mismatched, extra }).slice(0, 500),
                    screenshot: `shots/${scene.id}/param_panel.jpg`,
                    evidence: { mismatched, extra }
                });
            }
            await shoot(page, path.join(dir, 'param_panel.jpg'));

            const first = params.find(p => !p.disabled && Number(p.max) > Number(p.min));
            if (first) {
                const min = Number(first.min),
                    max = Number(first.max);
                const target = +(min + (max - min) * 0.3).toFixed(4);
                await setSlider(page, '.param-slider', target);
                await sleep(1200);
                const paramShot = await shoot(page, path.join(dir, 'interact_3d_param.jpg'));
                const paramDiff = await analyzer.diff(baseShot, paramShot);
                const afterParam = await readTimes(page);
                const nowParams = await readParams(page);
                inter.paramChange = {
                    label: first.label,
                    from: first.value,
                    to: (nowParams.find(p => p.label === first.label) ?? {}).value,
                    diff: paramDiff,
                    totalBefore: timeline.total,
                    totalAfter: afterParam.total
                };
                if (paramDiff.changedRatio < 0.002 && afterParam.total === timeline.total) {
                    addIssue({
                        category: '参数修改无效果',
                        severity: 'critical',
                        mode: '3d',
                        viewport: '1440x900',
                        reproduction: `打开「${scene.name}」→ 参数调试 → 将「${first.label}」从 ${first.value} 改为 ${target}`,
                        expected: '物理画面或读数随参数变化',
                        actual: `舞台像素变化 ${(paramDiff.changedRatio * 100).toFixed(2)}%，总时长 ${timeline.total} → ${afterParam.total}`,
                        screenshot: `shots/${scene.id}/interact_3d_param.jpg`,
                        evidence: inter.paramChange
                    });
                }
                // 极值
                await setSlider(page, '.param-slider', min);
                await sleep(900);
                const minShot = await shoot(page, path.join(dir, 'param_min.jpg'));
                const minStats = await analyzer.stats(minShot, crop);
                await setSlider(page, '.param-slider', max);
                await sleep(900);
                const maxShot = await shoot(page, path.join(dir, 'param_max.jpg'));
                const maxStats = await analyzer.stats(maxShot, crop);
                inter.paramExtremes = { min, max, minStats, maxStats };
                if (minStats && (minStats.meanLum < 10 || minStats.inkRatio < 0.0015)) {
                    addIssue({
                        category: '极值参数下画面异常',
                        severity: 'critical',
                        mode: '3d',
                        viewport: '1440x900',
                        reproduction: `将「${first.label}」拖到最小值 ${min}`,
                        expected: '画面正常渲染，物理对象仍可见',
                        actual: `最小值下舞台 ink=${minStats.inkRatio}、亮度=${minStats.meanLum}`,
                        screenshot: `shots/${scene.id}/param_min.jpg`,
                        evidence: { minStats }
                    });
                }
                if (maxStats && (maxStats.meanLum < 10 || maxStats.inkRatio < 0.0015)) {
                    addIssue({
                        category: '极值参数下画面异常',
                        severity: 'critical',
                        mode: '3d',
                        viewport: '1440x900',
                        reproduction: `将「${first.label}」拖到最大值 ${max}`,
                        expected: '画面正常渲染，物理对象仍可见',
                        actual: `最大值下舞台 ink=${maxStats.inkRatio}、亮度=${maxStats.meanLum}`,
                        screenshot: `shots/${scene.id}/param_max.jpg`,
                        evidence: { maxStats }
                    });
                }
                // 恢复默认
                const resetParam = page.locator('.param-actions button', { hasText: '重置' });
                if (await resetParam.count()) await resetParam.first().click();
                else await setSlider(page, '.param-slider', first.value);
                await sleep(800);
            }
        } else {
            addIssue({
                category: '参数面板缺失',
                severity: 'major',
                mode: '3d',
                viewport: '1440x900',
                reproduction: `打开「${scene.name}」`,
                expected: '右侧检查器可切到参数调试',
                actual: '找不到参数页签',
                screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                evidence: {}
            });
        }

        /* ----- 3. 数据抽屉 ----- */
        const dataBtn = page.locator('.stage-actions button', { hasText: '数据/图像' });
        if (await dataBtn.count()) {
            await dataBtn.click();
            await sleep(1600);
            const stats = await dataDrawerStats(page);
            rec.dataDrawer = stats;
            await shoot(page, path.join(dir, 'data_drawer.jpg'));
            await page.setViewportSize({ width: 390, height: 844 });
            await sleep(700);
            const mobileShot = await shoot(page, path.join(dir, 'data_drawer_390x844.jpg'));
            rec.dataDrawerMobile = await viewportMetrics(page).then(dom => ({
                screenshot: `shots/${scene.id}/data_drawer_390x844.jpg`,
                docOverflowX: dom.docOverflowX,
                clipped: dom.clipped.slice(0, 6),
                overlaps: dom.overlaps.slice(0, 4),
                stage: dom.stageRect
            }));
            const mStats = await analyzer.stats(mobileShot);
            rec.dataDrawerMobile.pixels = mStats;
            await page.setViewportSize({ width: 1440, height: 900 });
            await sleep(400);
            if (!stats) {
                addIssue({
                    category: '数据抽屉未打开',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 点击「数据/图像」`,
                    expected: '抽屉展开并显示图表与实时状态',
                    actual: '找不到 .classroom-data-drawer',
                    screenshot: `shots/${scene.id}/data_drawer.jpg`,
                    evidence: {}
                });
            } else {
                if (stats.empties.length || stats.svgCount === 0 || (stats.pathCount + stats.polylineCount + stats.rechartsLines === 0)) {
                    addIssue({
                        category: '图表缺失/为空',
                        severity: 'major',
                        mode: '3d',
                        viewport: '1440x900',
                        reproduction: `打开「${scene.name}」→ 数据/图像`,
                        expected: '至少一条引擎数据曲线与坐标轴',
                        actual: `svg=${stats.svgCount} path=${stats.pathCount} polyline=${stats.polylineCount} empty=${JSON.stringify(stats.empties)}`,
                        screenshot: `shots/${scene.id}/data_drawer.jpg`,
                        evidence: stats
                    });
                }
                if (stats.hasNaN) {
                    addIssue({
                        category: '读数出现 NaN/Infinity/undefined',
                        severity: 'critical',
                        mode: '3d',
                        viewport: '1440x900',
                        reproduction: `打开「${scene.name}」→ 数据/图像`,
                        expected: '所有读数与图表为有限数值',
                        actual: stats.text.match(/.{0,40}(NaN|Infinity|undefined).{0,40}/)?.[0] ?? '',
                        screenshot: `shots/${scene.id}/data_drawer.jpg`,
                        evidence: { text: stats.text.slice(0, 400) }
                    });
                }
            }
            const closeDrawer = page.locator('.data-drawer-header button');
            if (await closeDrawer.count()) await closeDrawer.first().click();
            else await page.locator('.stage-actions button', { hasText: '收起数据' }).first().click();
            await sleep(500);
        } else {
            addIssue({
                category: '无效按钮和控制器',
                severity: 'major',
                mode: '3d',
                viewport: '1440x900',
                reproduction: `打开「${scene.name}」`,
                expected: '存在「数据/图像」按钮',
                actual: '找不到按钮',
                screenshot: `shots/${scene.id}/interact_3d_t0.jpg`,
                evidence: {}
            });
        }

        /* ----- 4. 公式推导抽屉 ----- */
        const formulaBtn = page.locator('.stage-actions button', { hasText: '公式推导' });
        if (await formulaBtn.count()) {
            await formulaBtn.click();
            await sleep(1100);
            const f = await page.evaluate(() => {
                const d = document.querySelector('.formula-drawer');
                if (!d) return null;
                const text = d.textContent.replace(/\s+/g, ' ').trim();
                return {
                    len: text.length,
                    text: text.slice(0, 500),
                    nan: /NaN|undefined|Infinity/.test(text),
                    mathNodes: d.querySelectorAll('.katex, mjx-container, math, .formula-line').length
                };
            });
            rec.formula = f;
            if (!f || f.len < 20) {
                addIssue({
                    category: '公式面板为空',
                    severity: 'major',
                    mode: '3d',
                    viewport: '1440x900',
                    reproduction: `打开「${scene.name}」→ 公式推导`,
                    expected: '抽屉展示该实验的公式与推导',
                    actual: f ? `文本长度 ${f.len}` : '找不到 .formula-drawer',
                    screenshot: '',
                    evidence: f
                });
            }
            await page.keyboard.press('Escape');
            await sleep(400);
        }

        /* ----- 5. 深/浅主题 (1440×900 + 390×844) ----- */
        for (const mode of ['3d', '2d']) {
            if (!(await setMode(page, mode))) continue;
            for (const vp of [
                { w: 1440, h: 900, label: '1440x900' },
                { w: 390, h: 844, label: '390x844' }
            ]) {
                await page.setViewportSize({ width: vp.w, height: vp.h });
                await sleep(500);
                const themeBtn = page.locator('.top-bar button', { hasText: '浅色' });
                if (await themeBtn.count()) {
                    await themeBtn.click();
                    await sleep(500);
                    const file = path.join(dir, `theme_light_${mode}_${vp.label}.jpg`);
                    const buf = await shoot(page, file);
                    const dom = await viewportMetrics(page);
                    const st = await stageText(page);
                    const stats = dom.stageRect
                        ? await analyzer.stats(
                              buf,
                              {
                                  x: dom.stageRect.x,
                                  y: dom.stageRect.y,
                                  width: dom.stageRect.w,
                                  height: dom.stageRect.h
                              },
                              dom.hud
                          )
                        : null;
                    rec.themes.push({
                        mode,
                        viewport: vp.label,
                        theme: 'light',
                        screenshot: `shots/${scene.id}/theme_light_${mode}_${vp.label}.jpg`,
                        pixels: stats,
                        dom: {
                            overlapCount: dom.overlapCount,
                            overlaps: dom.overlaps.slice(0, 4),
                            clipped: dom.clipped.slice(0, 4),
                            offscreen: dom.offscreen.slice(0, 4),
                            docOverflowX: dom.docOverflowX
                        },
                        text: st
                    });
                    if (stats && stats.inkRatio < 0.002) {
                        addIssue({
                            category: '浅色主题下画面异常',
                            severity: 'major',
                            mode,
                            viewport: vp.label,
                            reproduction: `打开「${scene.name}」→ 切换浅色主题 (${vp.label})`,
                            expected: '浅色主题下器材/板书与背景仍可分辨',
                            actual: `舞台亮度 ${stats.meanLum}、ink ${stats.inkRatio}`,
                            screenshot: `shots/${scene.id}/theme_light_${mode}_${vp.label}.jpg`,
                            evidence: stats
                        });
                    }
                    await page.locator('.top-bar button', { hasText: '深色' }).click();
                    await sleep(400);
                }
            }
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        await setMode(page, '3d');
    } catch (e) {
        rec.fatal = String(e).slice(0, 500);
        addIssue({
            category: '采集失败/页面异常',
            severity: 'critical',
            mode: 'n/a',
            viewport: '1440x900',
            reproduction: `打开「${scene.name}」`,
            expected: '场景可正常打开并交互',
            actual: String(e).slice(0, 300),
            screenshot: '',
            evidence: {}
        });
    } finally {
        page.off('console', onConsole);
        page.off('pageerror', onPageError);
        page.off('requestfailed', onFailed);
    }
    return rec;
}

/* ---------------- 3D 回退专项 ---------------- */
async function auditFallback(browser, scene) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const rec = { sceneId: scene.id, checked: true };
    try {
        // 拦截全部 rig bundle, 强制 rig 加载失败
        await page.route('**/assets/*Bundle-*.js', r => r.abort());
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.directory-scene', { timeout: 30000 });
        await sleep(800);
        await openScene(page, scene);
        await sleep(2500);
        const state = await page.evaluate(() => ({
            banner: [...document.querySelectorAll('.equipment-error')]
                .filter(e => getComputedStyle(e).display !== 'none')
                .map(e => e.textContent.trim())
                .join(' | '),
            canvas2d: document.querySelectorAll('.stage-viewport canvas').length,
            loading: [...document.querySelectorAll('.equipment-loading')]
                .filter(e => getComputedStyle(e).display !== 'none')
                .length,
            modeBadge: document.querySelector('.stage-mode-badge')?.textContent?.trim() ?? '',
            stageText: document.querySelector('.stage-viewport')?.textContent?.trim().slice(0, 200) ?? ''
        }));
        rec.state = state;
        const buf = await shoot(page, path.join(SHOTS, scene.id, 'fallback_3d.jpg'));
        rec.pixels = await analyzeFallbackPixels(browser, buf);
        if (!state.banner && state.modeBadge.includes('3D')) {
            rec.status = 'fail';
        } else if (state.banner && state.canvas2d > 0) {
            rec.status = 'pass';
        } else {
            rec.status = 'warn';
        }
    } catch (e) {
        rec.status = 'error';
        rec.error = String(e).slice(0, 300);
    } finally {
        await context.close();
    }
    return rec;
}

let fallbackAnalyzer = null;
async function analyzeFallbackPixels(browser, buf) {
    fallbackAnalyzer = fallbackAnalyzer ?? (await createAnalyzer(browser));
    return fallbackAnalyzer.stats(buf);
}

/* ---------------- 主流程 ---------------- */
(async () => {
    const browser = await chromium.launch({
        executablePath: '/opt/google/chrome/chrome',
        args: ['--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage']
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const analyzer = await createAnalyzer(browser);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.directory-scene', { timeout: 40000 });
    await sleep(1200);

    let i = 0;
    for (const scene of scenes) {
        i++;
        const file = path.join(DATA, `${scene.id}.json`);
        if (!FORCE && fs.existsSync(file)) {
            log(`skip ${i}/${scenes.length} ${scene.id} (已采集)`);
            continue;
        }
        const started = Date.now();
        const rec = await auditScene({ page }, scene, analyzer);
        // 回退专项 (每个场景一次, 独立 context)
        try {
            rec.fallback = await auditFallback(browser, scene);
        } catch (e) {
            rec.fallback = { status: 'error', error: String(e).slice(0, 200) };
        }
        fs.writeFileSync(file, JSON.stringify(rec, null, 1));
        log(
            `${i}/${scenes.length} ${scene.id} ${((Date.now() - started) / 1000).toFixed(1)}s issues=${rec.issues.length} fallback=${rec.fallback?.status}`
        );
        // 回到干净状态
        await page.goto(BASE, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForSelector('.directory-scene', { timeout: 20000 }).catch(() => {});
        await sleep(400);
    }
    await browser.close();
    log('done');
})();
