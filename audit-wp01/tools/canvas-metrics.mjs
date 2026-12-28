/**
 * 2D 板书画布内像素指标：直接读 canvas 像素（非截图），统计 ink 包围盒与空白占比。
 * 产出 data/canvas-metrics.json，用于定位「主体过小 / 空白过大 / 画布尺寸异常」。
 * 用法: node audit-wp01/tools/canvas-metrics.mjs [--scenes=a,b] [--worker=0/2]
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/workspace/physical-modelvis-pcthajmo';
const OUT = path.join(ROOT, 'audit-wp01');
const ARGS = process.argv.slice(2);
const arg = (n, d = null) => {
    const hit = ARGS.find(a => a.startsWith(`--${n}=`));
    return hit ? hit.slice(n.length + 3) : d;
};
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
const ONLY = (arg('scenes', '') || '').split(',').filter(Boolean);
const [wIdx, wTotal] = (arg('worker', '0/1') + '/1').split('/').slice(0, 2).map(Number);
let scenes = catalog.scenes;
if (ONLY.length) scenes = scenes.filter(s => ONLY.includes(s.id));
scenes = scenes.filter((_, i) => i % wTotal === wIdx);

const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4321/', { waitUntil: 'networkidle' });

async function openScene(scene) {
    const input = page.locator('.directory-search-box input');
    if (!(await input.count())) {
        await page.locator('.directory-drawer-trigger').click();
        await page.waitForTimeout(300);
    }
    await page.locator('.directory-search-box input').fill(scene.name);
    await page.waitForTimeout(220);
    const btn = page.locator('.directory-scene').filter({ hasText: scene.name });
    const n = await btn.count();
    for (let i = 0; i < n; i++) {
        const t = ((await btn.nth(i).textContent()) ?? '').trim().replace(/精讲\s*$/, '').trim();
        if (t === scene.name) { await btn.nth(i).click(); break; }
    }
    await page.locator('.directory-search-box input').fill('');
    await page.waitForFunction(nm => document.querySelector('.stage-heading h2')?.textContent?.trim() === nm, scene.name, { timeout: 15000 });
    await page.waitForSelector('.stage-viewport canvas', { timeout: 20000 });
    await page.waitForTimeout(900);
}

const out = [];
for (const scene of scenes) {
    try {
        await openScene(scene);
        const btn2d = page.locator('.segmented-switch button', { hasText: '2D 板书' });
        if (await btn2d.count()) await btn2d.first().click();
        await page.waitForTimeout(800);
        const m = await page.evaluate(() => {
            const stage = document.querySelector('.stage-viewport');
            const sr = stage.getBoundingClientRect();
            const c = stage.querySelector('canvas');
            if (!c) return { error: 'no canvas' };
            const cr = c.getBoundingClientRect();
            const ctx = c.getContext('2d', { willReadFrequently: true });
            let bbox = null, ink = 0, total = 0;
            try {
                const d = ctx.getImageData(0, 0, c.width, c.height).data;
                const bg = [d[0], d[1], d[2]];
                let minX = c.width, minY = c.height, maxX = -1, maxY = -1;
                for (let y = 0; y < c.height; y++) {
                    for (let x = 0; x < c.width; x++) {
                        const i = (y * c.width + x) * 4;
                        total++;
                        const diff = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
                        // 与四角背景差异 > 40 视为墨迹（文字/线条/图形）
                        if (diff > 40) {
                            ink++;
                            if (x < minX) minX = x; if (y < minY) minY = y;
                            if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                        }
                    }
                }
                if (maxX >= 0) bbox = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, wRatio: +((maxX - minX + 1) / c.width).toFixed(3), hRatio: +((maxY - minY + 1) / c.height).toFixed(3), areaRatio: +(((maxX - minX + 1) * (maxY - minY + 1)) / (c.width * c.height)).toFixed(3) };
            } catch (e) {
                bbox = { error: String(e).slice(0, 60) };
            }
            return {
                stage: { w: Math.round(sr.width), h: Math.round(sr.height) },
                canvasCss: { w: Math.round(cr.width), h: Math.round(cr.height), x: Math.round(cr.x), y: Math.round(cr.y) },
                bitmap: { w: c.width, h: c.height },
                overflowX: Math.round(cr.width) > Math.round(sr.width) + 1,
                heightFillRatio: +((cr.height / sr.height) || 0).toFixed(3),
                inkRatio: +(ink / Math.max(1, total)).toFixed(4),
                bbox
            };
        });
        out.push({ sceneId: scene.id, name: scene.name, ...m });
        console.log(scene.id, JSON.stringify({ ink: m.inkRatio, bbox: m.bbox?.areaRatio, h: m.canvasCss?.h, stageH: m.stage?.h, of: m.overflowX }));
    } catch (e) {
        out.push({ sceneId: scene.id, name: scene.name, error: String(e).slice(0, 120) });
        console.log(scene.id, 'ERR', String(e).slice(0, 80));
    }
}
const file = path.join(OUT, `data/canvas-metrics.${wIdx}.json`);
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log('written', file, out.length);
await browser.close();
