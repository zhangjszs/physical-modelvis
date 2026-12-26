/** 真实浏览器：长读数标牌从透视相机移到独立区域，原数据与舞台均可访问。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const names = [
    '水波衍射 (遇障碍物)',
    '全息照相 (干涉记录)',
    '自感现象 (断电自感)',
    '扩散现象 (浓度梯度)',
    '布朗运动 (微粒抖动)',
    '油膜法测分子直径',
    '表面张力 (膜收缩)',
    '液晶 (光学各向异性)',
    '探究做功与内能关系 (电功)',
    '热传递 (三种模式对比)',
    '热力学方向性 (热二定律)',
    '电子衍射'
];

async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const out = process.env.RIG_DOCK_SCREENSHOT_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    try {
        for (const [width, height] of [
            [320, 640],
            [390, 844],
            [1366, 768],
            [1440, 900]
        ]) {
            const page = await browser.newPage({ viewport: { width, height } });
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
            for (const [i, name] of names.entries()) {
                if (
                    width <= 820 &&
                    (await page.locator('.directory-drawer-trigger').getAttribute('aria-expanded')) !== 'true'
                )
                    await page.getByRole('button', { name: '实验目录', exact: true }).click();
                await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
                await page.locator('.directory-scene').evaluateAll((els, target) => {
                    const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
                    if (!el) throw Error(target);
                    el.click();
                }, name);
                await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
                const three = page.getByRole('button', { name: /3D 器材/ });
                if (!(await three.getAttribute('class')).includes('btn-primary'))
                    await three.evaluate(el => el.click());
                const stage = page.locator('.stage-viewport');
                await stage.locator('canvas').first().waitFor();
                await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0);
                const dock = page.locator('.rig-stage-readout');
                await dock.waitFor({ state: 'visible' });
                const text = (await dock.innerText()).trim();
                assert(text.length > 8, `缺少完整读数: ${name} ${text}`);
                const geometry = await stage.evaluate(el => {
                    const stageRect = el.getBoundingClientRect();
                    const canvasRect = el.querySelector('canvas').getBoundingClientRect();
                    const readout = el.parentElement.querySelector('.rig-stage-readout');
                    const readoutRect = readout.getBoundingClientRect();
                    return {
                        stage: stageRect.height,
                        canvas: canvasRect.height,
                        bottom: stageRect.bottom,
                        canvasBottom: canvasRect.bottom,
                        dockTop: readoutRect.top,
                        dockWidth: readout.clientWidth,
                        dockScrollWidth: readout.scrollWidth,
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
                    };
                });
                assert(
                    geometry.canvas <= geometry.stage + 2 && geometry.canvasBottom <= geometry.bottom + 2,
                    JSON.stringify(geometry)
                );
                assert(geometry.dockTop >= geometry.bottom - 2, `读数遮盖舞台 ${name}`);
                assert(
                    geometry.dockScrollWidth <= geometry.dockWidth + 2 && geometry.overflow <= 2,
                    JSON.stringify(geometry)
                );
                if (name === '自感现象 (断电自感)') {
                    const slider = page.locator('.playback-controls input[type=range]');
                    const end = Number(await slider.getAttribute('max'));
                    assert(end > 0);
                    await slider.fill(String(end / 2));
                    await page.waitForFunction(initial => {
                        const value = document.querySelector('.rig-stage-readout')?.textContent;
                        return value?.includes('电流 I =') && value !== initial;
                    }, text);
                    assert.notEqual((await dock.innerText()).trim(), text);
                }
                await dock.scrollIntoViewIfNeeded();
                if (out)
                    await page.screenshot({ path: path.join(out, `${width}-${i + 1}.jpg`), type: 'jpeg', quality: 80 });
                console.log(JSON.stringify({ width, height, name, text, geometry, errors }));
            }
            // 切回 2D，再切换到无独立长读数的实验，不能残留上一场景。
            await page.getByRole('button', { name: /2D 板书/ }).evaluate(el => el.click());
            await page.locator('.rig-readout-dock').waitFor({ state: 'detached' });
            for (const [index, name] of ['玻尔氢原子模型 (能级与光谱)', '玻尔氢原子模型 (轨道能级)'].entries()) {
                if (
                    width <= 820 &&
                    (await page.locator('.directory-drawer-trigger').getAttribute('aria-expanded')) !== 'true'
                )
                    await page.getByRole('button', { name: '实验目录', exact: true }).click();
                await page.locator('.directory-scene').evaluateAll((els, target) => {
                    const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
                    if (!el) throw Error(target);
                    el.click();
                }, name);
                await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
                const three = page.getByRole('button', { name: /3D 器材/ });
                if (!(await three.getAttribute('class')).includes('btn-primary'))
                    await three.evaluate(el => el.click());
                await page.locator('.stage-viewport canvas').first().waitFor();
                await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0);
                assert.equal(await page.locator('.rig-readout-dock').count(), 0);
                if (out) {
                    await page.locator('.stage-viewport').scrollIntoViewIfNeeded();
                    await page.screenshot({
                        path: path.join(out, width + '-bohr-' + index + '.jpg'),
                        type: 'jpeg',
                        quality: 80
                    });
                }
                console.log(JSON.stringify({ width, height, name, noStaleDock: true, errors }));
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
