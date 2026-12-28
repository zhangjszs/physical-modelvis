/**
 * 补充像素指标: 对 1440x900 的 3D/2D 截图计算「彩色主体包围盒 / 空白占比 / HUD 面积占比」。
 * 用于全量排序与人工复核定位, 不改动审计采集结果。
 * 用法: node metrics-extra.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/workspace/physical-modelvis-pcthajmo';
const OUT = path.join(ROOT, 'audit-wp01');
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 300, height: 300 } });
const result = [];

for (const scene of catalog.scenes) {
    const recPath = path.join(OUT, 'data/scenes', `${scene.id}.json`);
    if (!fs.existsSync(recPath)) continue;
    const rec = JSON.parse(fs.readFileSync(recPath, 'utf8'));
    const entry = { sceneId: scene.id, name: scene.name, modes: {} };
    for (const mode of ['3d', '2d']) {
        const img = path.join(OUT, 'shots', scene.id, `${mode}_1440x900.jpg`);
        if (!fs.existsSync(img)) continue;
        const cap = (rec.captures ?? []).find(c => c.mode === mode && c.viewport === '1440x900');
        const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(img).toString('base64')}`;
        const stats = await page.evaluate(
            async ({ dataUrl, hud, stage }) => {
                const img = new Image();
                img.src = dataUrl;
                await img.decode();
                const c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                const ctx = c.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(img, 0, 0);
                const sx = Math.round(stage?.x ?? 0),
                    sy = Math.round(stage?.y ?? 0);
                const sw = Math.min(img.width - sx, Math.round(stage?.w ?? img.width));
                const sh = Math.min(img.height - sy, Math.round(stage?.h ?? img.height));
                const d = ctx.getImageData(sx, sy, sw, sh).data;
                const mask = new Uint8Array(sw * sh);
                for (const r of hud ?? []) {
                    const x0 = Math.max(0, Math.round(r.x - sx)),
                        y0 = Math.max(0, Math.round(r.y - sy));
                    const x1 = Math.min(sw, Math.round(r.x + r.w - sx)),
                        y1 = Math.min(sh, Math.round(r.y + r.h - sy));
                    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * sw + x] = 1;
                }
                let minX = sw,
                    minY = sh,
                    maxX = -1,
                    maxY = -1,
                    satPx = 0,
                    darkPx = 0,
                    total = 0;
                const hist = new Map();
                for (let y = 0; y < sh; y++) {
                    for (let x = 0; x < sw; x++) {
                        const p = y * sw + x;
                        if (mask[p]) continue;
                        total++;
                        const i = p * 4;
                        const r = d[i],
                            g = d[i + 1],
                            b = d[i + 2];
                        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                        if (l < 60) darkPx++;
                        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
                        hist.set(key, (hist.get(key) ?? 0) + 1);
                        const sat = Math.max(r, g, b) - Math.min(r, g, b);
                        if (sat > 45 && l > 25 && l < 235) {
                            satPx++;
                            if (x < minX) minX = x;
                            if (y < minY) minY = y;
                            if (x > maxX) maxX = x;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                let bgCount = -1;
                for (const v of hist.values()) if (v > bgCount) bgCount = v;
                return {
                    stage: [sw, sh],
                    satRatio: +(satPx / Math.max(1, total)).toFixed(4),
                    darkRatio: +(darkPx / Math.max(1, total)).toFixed(3),
                    bgShare: +(bgCount / Math.max(1, total)).toFixed(3),
                    satBBox:
                        maxX >= 0
                            ? {
                                  w: maxX - minX + 1,
                                  h: maxY - minY + 1,
                                  wRatio: +((maxX - minX + 1) / sw).toFixed(3),
                                  hRatio: +((maxY - minY + 1) / sh).toFixed(3),
                                  areaRatio: +(((maxX - minX + 1) * (maxY - minY + 1)) / (sw * sh)).toFixed(3)
                              }
                            : null
                };
            },
            { dataUrl, hud: cap?.dom?.hud ?? [], stage: cap?.stageRect ?? null }
        );
        entry.modes[mode] = stats;
        if (cap?.dom?.hud && cap?.stageRect) {
            const stageArea = cap.stageRect.w * cap.stageRect.h;
            const hudArea = cap.dom.hud.reduce((a, r) => a + r.w * r.h, 0);
            entry.modes[mode].hudAreaRatio = +(hudArea / stageArea).toFixed(3);
        }
    }
    result.push(entry);
    if (result.length % 10 === 0) console.log('scanned', result.length);
}
fs.writeFileSync(path.join(OUT, 'data/extra-metrics.json'), JSON.stringify(result, null, 1));

/* 排行榜: 主体过小 / 空白过多 / HUD 占比过高 */
const flat = [];
for (const e of result) {
    for (const [m, s] of Object.entries(e.modes)) {
        if (!s) continue;
        flat.push({
            sceneId: e.sceneId,
            name: e.name,
            mode: m,
            satRatio: s.satRatio,
            satBBoxArea: s.satBBox?.areaRatio ?? 0,
            satBBoxW: s.satBBox?.wRatio ?? 0,
            bgShare: s.bgShare,
            hudAreaRatio: s.hudAreaRatio ?? 0
        });
    }
}
flat.sort((a, b) => a.satBBoxArea - b.satBBoxArea);
fs.writeFileSync(path.join(OUT, 'data/triage-small-subject.json'), JSON.stringify(flat, null, 1));
console.log('smallest subjects:', flat.slice(0, 15).map(x => `${x.sceneId}/${x.mode} area=${x.satBBoxArea} sat=${x.satRatio}`).join('\n'));
console.log('hud heavy:', [...flat].sort((a, b) => b.hudAreaRatio - a.hudAreaRatio).slice(0, 10).map(x => `${x.sceneId}/${x.mode} hud=${x.hudAreaRatio}`).join(', '));
await browser.close();
