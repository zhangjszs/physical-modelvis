/** 浏览器验收：原始模型图表、真实运动保留、宽板书可达性。 */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const { Buffer } = require('node:buffer');
const path = require('node:path');

const cases = [
    { name: '光电效应 (爱因斯坦方程)', unit: 'THz', wide: true },
    { name: '理想气体状态方程', unit: 'kPa', wide: true },
    { name: '直流电路分析 (串并联)', unit: 'V' },
    { name: '电容充放电 (RC 暂态电路)', unit: 'V' },
    { name: '能量转化 (能量守恒)', unit: 'J' },
    { name: '电磁波谱 (频段分布)', unit: 'Hz', log: true },
    { name: '热敏电阻 (R-T特性)', unit: 'Ω', wide: true },
    { name: '多普勒效应 (声源运动)', unit: 'Hz', motion: true },
    { name: '布朗运动 (微粒抖动)', motion: true },
    { name: '抛体运动 (平抛+斜抛)', motion: true },
    { name: 'α 粒子散射实验', unit: 'fm' },
    { name: '力的合成 (平行四边形定则)', wide: true, special: 'F' },
    { name: '卡文迪什扭秤测 G', unit: 'rad' },
    { name: '月地检验 (牛顿)', unit: 'm/s²' }
];

async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const out = process.env.NATIVE_SCREENSHOT_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    try {
        for (const [width, height] of [
            [1440, 900],
            [1366, 768],
            [390, 844],
            [320, 640]
        ]) {
            const page = await browser.newPage({ viewport: { width, height } });
            const errors = [];
            const cdp = await page.context().newCDPSession(page);
            const screenshot = async file => {
                const result = await cdp.send('Page.captureScreenshot', {
                    format: 'jpeg',
                    quality: 70,
                    fromSurface: true
                });
                fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
            };
            page.on('pageerror', error => errors.push(error.message));
            await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
            for (const [index, entry] of cases.entries()) {
                if (
                    width <= 820 &&
                    (await page.locator('.directory-drawer-trigger').getAttribute('aria-expanded')) !== 'true'
                ) {
                    await page.getByRole('button', { name: '实验目录', exact: true }).click();
                }
                await page
                    .locator('.directory-scene span:first-child')
                    .first()
                    .waitFor({ state: 'attached', timeout: 20000 });
                await page.locator('.directory-scene').evaluateAll((els, name) => {
                    const el = els.find(e => e.querySelector('span')?.textContent.trim() === name);
                    if (!el) throw Error(name);
                    el.click();
                }, entry.name);
                await page.locator('.stage-heading h2').filter({ hasText: entry.name }).waitFor();
                const two = page.getByRole('button', { name: /2D 板书/ });
                if ((await two.count()) && !(await two.getAttribute('class')).includes('btn-primary'))
                    await two.click();
                await page.locator('.stage-viewport canvas').first().waitFor();
                await page.locator('.equipment-loading').waitFor({ state: 'hidden' });
                if (entry.wide) {
                    const scroll = page.locator('.wide-board-scroll');
                    await scroll.waitFor();
                    const result = await scroll.evaluate(el => {
                        const canvas = el.querySelector('canvas');
                        const stage = el.closest('.stage-viewport');
                        const canvasRect = canvas.getBoundingClientRect();
                        el.scrollLeft = el.scrollWidth;
                        const maxScroll = el.scrollLeft;
                        el.scrollLeft = 0;
                        return {
                            available: el.clientWidth,
                            content: el.scrollWidth,
                            canvasHeight: canvasRect.height,
                            viewportHeight: stage.clientHeight,
                            maxScroll,
                            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
                        };
                    });
                    assert(result.viewportHeight + 2 >= result.canvasHeight, `板书高度被裁 ${JSON.stringify(result)}`);
                    assert(result.pageOverflow <= 2, `全页横向溢出 ${JSON.stringify(result)}`);
                    if (width < 500)
                        assert(
                            result.content > result.available && result.maxScroll > 0,
                            `板书不可横滚 ${JSON.stringify(result)}`
                        );
                    if (out && width < 500) {
                        await scroll.scrollIntoViewIfNeeded();
                        await screenshot(path.join(out, `${width}-${index}-board-left.jpg`));
                        await scroll.evaluate(el => {
                            el.scrollLeft = el.scrollWidth;
                        });
                        await screenshot(path.join(out, `${width}-${index}-board-right.jpg`));
                        await scroll.evaluate(el => {
                            el.scrollLeft = 0;
                        });
                    }
                }
                await page.getByRole('button', { name: '数据/图像', exact: true }).click();
                const drawer = page.locator('.classroom-data-drawer');
                await drawer.waitFor();
                if (entry.unit) {
                    await drawer.getByText('模型原始图表', { exact: true }).waitFor();
                    const figures = drawer.locator('figure');
                    await figures.first().waitFor();
                    assert(
                        (await figures.allTextContents()).some(text => text.includes(entry.unit)),
                        `${entry.name} 缺少真实单位 ${entry.unit}`
                    );
                    if (entry.log) await drawer.locator('figure[data-x-scale="log10"]').waitFor();
                } else {
                    await drawer.locator('.graph-tabs').waitFor();
                    assert.equal(await drawer.getByText('模型原始图表', { exact: true }).count(), 0);
                    if (entry.special)
                        assert((await drawer.locator('.graph-tabs').innerText()).includes(entry.special));
                }
                if (entry.motion) await drawer.getByText('位置 x', { exact: true }).waitFor();
                else assert.equal(await drawer.getByText('位置 x', { exact: true }).count(), 0);
                if (out) {
                    await drawer.locator('.graph-panel').first().scrollIntoViewIfNeeded();
                    await screenshot(path.join(out, `${width}-${index}-data.jpg`));
                }
                await page.getByRole('button', { name: '收起数据抽屉' }).click();
                console.log(`${width}×${height} ${entry.name} PASS`);
            }
            assert.deepEqual(errors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
