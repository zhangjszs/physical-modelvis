/** 截图裁剪/放大取证: node crop.mjs <in.jpg> <out.png> <x> <y> <w> <h> [scale] */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const [inp, outp, x, y, w, h, scale = 2] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(inp).toString('base64')}`;
const out = await page.evaluate(
    async ({ dataUrl, x, y, w, h, scale }) => {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
        return c.toDataURL('image/png');
    },
    { dataUrl, x: +x, y: +y, w: +w, h: +h, scale: +scale }
);
fs.writeFileSync(outp, Buffer.from(out.split(',')[1], 'base64'));
await browser.close();
console.log('wrote', outp, path.extname(outp));
