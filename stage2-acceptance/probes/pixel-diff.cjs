/* 两张 PNG 的像素差异统计（浏览器内解码，避免额外依赖） */
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
    const [dirA, dirB, ...files] = process.argv.slice(2);
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const rows = [];
    for (const file of files) {
        const a = fs.readFileSync(`${dirA}/${file}`).toString('base64');
        const b = fs.readFileSync(`${dirB}/${file}`).toString('base64');
        const r = await page.evaluate(
            async ([da, db]) => {
                const load = src =>
                    new Promise((res, rej) => {
                        const img = new Image();
                        img.onload = () => res(img);
                        img.onerror = rej;
                        img.src = 'data:image/png;base64,' + src;
                    });
                const [ia, ib] = await Promise.all([load(da), load(db)]);
                if (ia.width !== ib.width || ia.height !== ib.height) return { size: [ia.width, ia.height, ib.width, ib.height] };
                const c = document.createElement('canvas');
                c.width = ia.width;
                c.height = ia.height;
                const ctx = c.getContext('2d');
                ctx.drawImage(ia, 0, 0);
                const a1 = ctx.getImageData(0, 0, c.width, c.height).data;
                ctx.clearRect(0, 0, c.width, c.height);
                ctx.drawImage(ib, 0, 0);
                const b1 = ctx.getImageData(0, 0, c.width, c.height).data;
                let n = 0;
                let max = 0;
                let minX = 1e9;
                let maxX = -1;
                let minY = 1e9;
                let maxY = -1;
                for (let y = 0; y < c.height; y += 1) {
                    for (let x = 0; x < c.width; x += 1) {
                        const i = (y * c.width + x) * 4;
                        const d =
                            Math.abs(a1[i] - b1[i]) +
                            Math.abs(a1[i + 1] - b1[i + 1]) +
                            Math.abs(a1[i + 2] - b1[i + 2]);
                        if (d > 12) {
                            n += 1;
                            if (d > max) max = d;
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                return { w: c.width, h: c.height, diff: n, maxDelta: max, bbox: n ? [minX, minY, maxX, maxY] : null };
            },
            [a, b]
        );
        rows.push({ file, ...r });
    }
    console.log(JSON.stringify(rows, null, 1));
    await browser.close();
})();
