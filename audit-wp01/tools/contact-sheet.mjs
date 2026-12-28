/**
 * 拼接审查用 contact sheet: 把同一视口/模式的截图排成网格, 便于整体视觉审查。
 * 用法: node contact-sheet.mjs --mode=3d --viewport=1440x900 --cols=3 --rows=2 --out=sheets/3d-1440
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/workspace/physical-modelvis-pcthajmo';
const OUT = path.join(ROOT, 'audit-wp01');
const arg = (n, d = null) => {
    const hit = process.argv.slice(2).find(a => a.startsWith(`--${n}=`));
    return hit ? hit.slice(n.length + 3) : d;
};
const modes = (arg('modes', arg('mode', '3d')) || '3d').split(',');
const viewport = arg('viewport', '1440x900');
const cols = Number(arg('cols', '3'));
const rows = Number(arg('rows', '2'));
const outDir = path.join(OUT, arg('out', `sheets/${modes.join('+')}-${viewport}`));
const only = (arg('filter', '') || '').split(',').filter(Boolean);
const tileW = Number(arg('tile', '470'));
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
let scenes = catalog.scenes.filter(s => modes.every(m => fs.existsSync(path.join(OUT, 'shots', s.id, `${m}_${viewport}.jpg`))));
if (only.length) scenes = scenes.filter(s => only.includes(s.id));

fs.mkdirSync(outDir, { recursive: true });
const per = Math.max(1, Math.floor((cols * rows) / modes.length));
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: cols * tileW + (cols + 1) * 8, height: 1200 } });
let sheet = 0;
for (let i = 0; i < scenes.length; i += per) {
    const group = scenes.slice(i, i + per);
    const cells = group
        .flatMap(s =>
            modes.map(m => {
                const src = 'file://' + path.join(OUT, 'shots', s.id, `${m}_${viewport}.jpg`);
                return `<figure><img src="${src}"><figcaption>${s.id} · ${s.name} · ${m.toUpperCase()}</figcaption></figure>`;
            })
        )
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
    const file = path.join(outDir, `${String(sheet).padStart(2, '0')}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 80, fullPage: true });
    fs.unlinkSync(tmp);
    console.log('sheet', file, group.map(s => s.id).join(','));
    sheet++;
}
await browser.close();
