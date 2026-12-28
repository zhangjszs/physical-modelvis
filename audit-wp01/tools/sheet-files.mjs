/**
 * 通用拼图: 把同名证据图（data_drawer / theme_light_3d_1440x900 / fallback_3d / interact_3d_playing 等）
 * 按场景排成网格, 便于批量视觉审查。
 * 用法: node sheet-files.mjs --file=data_drawer --cols=3 --rows=2 --tile=520 --out=sheets/drawer
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/workspace/physical-modelvis-pcthajmo/audit-wp01';
const arg = (n, d = null) => {
    const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
    return hit ? hit.slice(n.length + 3) : d;
};
const file = arg('file', 'data_drawer');
const cols = Number(arg('cols', '3'));
const rows = Number(arg('rows', '2'));
const tileW = Number(arg('tile', '520'));
const outDir = path.join(OUT, arg('out', `sheets/${file}`));
const only = (arg('filter', '') || '').split(',').filter(Boolean);
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
let scenes = catalog.scenes.filter(s => fs.existsSync(path.join(OUT, 'shots', s.id, `${file}.jpg`)));
if (only.length) scenes = scenes.filter(s => only.includes(s.id));

fs.mkdirSync(outDir, { recursive: true });
const per = Math.max(1, cols * rows);
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: cols * tileW + (cols + 1) * 8, height: 1200 } });
let sheet = 0;
for (let i = 0; i < scenes.length; i += per) {
    const group = scenes.slice(i, i + per);
    const cells = group
        .map(s => {
            const src = 'file://' + path.join(OUT, 'shots', s.id, `${file}.jpg`);
            return `<figure><img src="${src}"><figcaption>${s.id} · ${s.name}</figcaption></figure>`;
        })
        .join('');
    const html = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#0b1020;color:#cbd5e1;font:13px/1.4 system-ui,sans-serif}
      .grid{display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:8px;padding:8px}
      figure{margin:0;background:#111827;border:1px solid #1f2937}
      img{display:block;width:${tileW}px;height:auto}
      figcaption{padding:4px 6px;font-size:12px;color:#93c5fd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style><div class="grid">${cells}</div>`;
    const tmp = path.join(outDir, `_sheet-${String(sheet).padStart(2, '0')}.html`);
    fs.writeFileSync(tmp, html);
    await page.goto('file://' + tmp, { waitUntil: 'load' });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(outDir, `${String(sheet).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
    fs.unlinkSync(tmp);
    console.log('sheet', sheet, group.map(s => s.id).join(','));
    sheet++;
}
await browser.close();
