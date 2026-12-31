#!/usr/bin/env node
/** 两张 PNG 的逐像素比对（浏览器内解码，无图像库依赖）。用法: node png-diff.cjs a.png b.png */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
    const [a, b] = process.argv.slice(2);
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const result = await page.evaluate(
        async ([aB64, bB64]) => {
            const load = src =>
                new Promise((res, rej) => {
                    const img = new Image();
                    img.onload = () => res(img);
                    img.onerror = rej;
                    img.src = 'data:image/png;base64,' + src;
                });
            const [ia, ib] = await Promise.all([load(aB64), load(bB64)]);
            if (ia.width !== ib.width || ia.height !== ib.height)
                return { sizeMismatch: [ia.width, ia.height, ib.width, ib.height] };
            const draw = img => {
                const c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0);
                return ctx.getImageData(0, 0, img.width, img.height).data;
            };
            const da = draw(ia);
            const db = draw(ib);
            let pixels = 0;
            let maxChannel = 0;
            let minX = 1e9;
            let minY = 1e9;
            let maxX = -1;
            let maxY = -1;
            for (let i = 0; i < da.length; i += 4) {
                const d = Math.max(
                    Math.abs(da[i] - db[i]),
                    Math.abs(da[i + 1] - db[i + 1]),
                    Math.abs(da[i + 2] - db[i + 2])
                );
                if (d > 0) {
                    pixels += 1;
                    const p = i / 4;
                    const x = p % ia.width;
                    const y = Math.floor(p / ia.width);
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
                if (d > maxChannel) maxChannel = d;
            }
            return {
                width: ia.width,
                height: ia.height,
                totalPixels: ia.width * ia.height,
                diffPixels: pixels,
                diffRatio: +(pixels / (ia.width * ia.height)).toFixed(6),
                maxChannelDiff: maxChannel,
                bbox: pixels ? { minX, minY, maxX, maxY } : null
            };
        },
        [fs.readFileSync(a).toString('base64'), fs.readFileSync(b).toString('base64')]
    );
    await browser.close();
    console.log(JSON.stringify({ a: path.basename(a), b: path.basename(b), ...result }, null, 2));
    process.exitCode = result.diffPixels > 9 ? 1 : 0;
})();
