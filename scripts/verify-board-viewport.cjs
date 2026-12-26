/** 实际浏览器：数据抽屉不得截断 2D 板书，Portal 须继承可读主题。 */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {})
    });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
        for (const [width, height] of [
            [1440, 900],
            [1366, 768],
            [390, 844],
            [320, 640]
        ]) {
            await page.setViewportSize({ width, height });
            await page.getByRole('button', { name: /2D 板书/ }).click();
            await page.locator('.canvas-wrapper canvas').waitFor();
            await page.getByRole('button', { name: '数据/图像', exact: true }).click();
            await page.locator('.classroom-data-drawer').waitFor();
            const stage = await page.locator('.stage-viewport').evaluate(el => ({
                available: el.clientHeight,
                canvas: el.querySelector('canvas').getBoundingClientRect().height
            }));
            assert(stage.available + 2 >= stage.canvas, `${width}×${height} 板书被裁: ${JSON.stringify(stage)}`);
            await page.getByRole('button', { name: '收起数据抽屉' }).click();
            await page.getByRole('button', { name: '实验示例', exact: true }).click();
            const gallery = page.locator('.science-gallery-panel');
            await gallery.waitFor();
            const colors = await gallery.evaluate(el => {
                const getter = el.ownerDocument.defaultView.getComputedStyle;
                const style = getter.call(el.ownerDocument.defaultView, el);
                const paragraph = getter.call(el.ownerDocument.defaultView, el.querySelector('p'));
                return { background: style.backgroundColor, text: paragraph.color };
            });
            assert.notEqual(colors.background, 'rgba(0, 0, 0, 0)', '浮层缺失不透明底色');
            assert.notEqual(colors.text, 'rgb(0, 0, 0)', '暗色示例文字不可读');
            await page.keyboard.press('Escape');
            await gallery.waitFor({ state: 'hidden' });
            console.log(`${width}×${height} PASS`, stage, colors);
        }
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
