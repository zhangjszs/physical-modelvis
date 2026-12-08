/** BASE_URL=http://localhost:4173/physical-modelvis/ node scripts/verify-dense-series.cjs */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
    const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        page.setDefaultTimeout(12000);
        const errors = [];
        const chunks = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
            if (/\/DenseSeriesPreview-.*\.js$/.test(request.url())) chunks.push(request.url());
        });
        await page.goto(process.env.BASE_URL ?? 'http://localhost:4173/');
        await page.getByRole('button', { name: '实验示例', exact: true }).click();
        assert.equal(chunks.length, 0, '高密图表不应随工作台或 Gallery 加载');
        await page.getByRole('button', { name: '打开高密曲线验证' }).click();
        const curve = page.locator('[data-series="dense-display"]');
        await curve.waitFor();
        assert.equal(chunks.length, 1);
        const stats = await page.getByLabel('样本统计').textContent();
        assert.match(stats ?? '', /原始 12000 点 \/ 显示 (\d+) 点 · 峰 250\.125 \/ 谷 -190\.375/);
        assert.ok(Number(stats.match(/显示 (\d+)/)?.[1]) < 250);
        assert.equal((await curve.getAttribute('d')).match(/M/g).length, 3);
        const slider = page.getByRole('slider', { name: '高密曲线原始样本游标' });
        const output = page.getByLabel('原始样本读数');
        await slider.fill('1001');
        const raw = await output.textContent();
        assert.equal(raw, `1.001 s · 幅值 ${1001 / 997 + 0.123456789}（未绘制此原始样本）`);
        await slider.fill('4101');
        assert.equal(await output.textContent(), '4.101 s · 缺测（未绘制此原始样本）');
        assert.deepEqual(errors, []);
        console.log(`${stats}；SVG 3 段、2 个断口；${raw}；4.101 s 缺测；按需分包 1 个。`);
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
