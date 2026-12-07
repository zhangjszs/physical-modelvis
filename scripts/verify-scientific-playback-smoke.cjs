/**
 * Scientific Graphics: production playback, switch views, and replace the data source.
 * BASE_URL=http://localhost:4173/physical-modelvis/ node scripts/verify-scientific-playback-smoke.cjs
 * Set SMOKE_BROWSER_CHANNEL or BROWSER_EXECUTABLE only to select a local browser.
 */
/* global window, WebGL2RenderingContext */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const CHANNEL = process.env.SMOKE_BROWSER_CHANNEL || undefined;

async function assertProjectilePosition(readout, time) {
    const text = await readout.textContent();
    const values = [...(text ?? '').matchAll(/(-?\d+\.\d+)\s*m/g)].map(match => Number(match[1]));
    assert.equal(values.length, 2, `缺少抛体坐标：${text}`);
    assert.ok(Math.abs(values[0] - 10 * time) < 0.02, `t=${time}，水平位移错误：${text}`);
    assert.ok(Math.abs(values[1] - (5 - 5 * time * time)) < 0.02, `t=${time}，离地高度错误：${text}`);
}

async function runProjectile(page, bar) {
    await page.getByRole('button', { name: /2D 板书/ }).click();
    await page.getByRole('button', { name: /参数调试/ }).click();
    for (const [name, value] of [
        [/初速度/, '10'],
        [/发射角/, '0'],
        [/发射高度/, '5'],
        [/重力加速度/, '10']
    ]) {
        await page.getByRole('spinbutton', { name }).fill(value);
    }

    // 独立平抛基准：5 m、10 m/s、g=10 m/s² → 1 s 落地。
    await page.waitForFunction(() => {
        const bar = document.querySelector('.playback-controls input[type=range]');
        return bar && !bar.disabled && Math.abs(Number(bar.max) - 1) < 0.001;
    });
    await page.getByRole('button', { name: '数据/图像', exact: true }).click();
    const graphTime = page.getByLabel('曲线时间');
    const readout = page.getByLabel('抛体同帧数值');
    await bar.fill('0.373');
    await readout.waitFor();
    assert.equal(await graphTime.inputValue(), '0.373');
    await assertProjectilePosition(readout, 0.373);

    await page.getByRole('button', { name: /3D 器材/ }).click();
    // 等真实 WebGL 绘制，而不是主动调用 getContext 误创建一个空上下文。
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.stage-viewport canvas')].some(canvas => window.renderedStages.has(canvas))
    );
    assert.equal(await bar.inputValue(), '0.373');
    await assertProjectilePosition(readout, 0.373);

    await graphTime.fill('0.731');
    assert.equal(await bar.inputValue(), '0.731');
    await assertProjectilePosition(readout, 0.731);
    await page.getByRole('button', { name: /2D 板书/ }).click();
    assert.equal(await bar.inputValue(), '0.731');
    await assertProjectilePosition(readout, 0.731);
    await page.getByTitle('后退一步', { exact: true }).click();
    await page.waitForFunction(
        () => Number(document.querySelector('.playback-controls input[type=range]')?.value) < 0.731
    );
    console.log('抛体：独立数值基准、2D→3D→2D、双向游标和单步通过。');
}

async function runPendulum(page, bar) {
    await page.getByLabel('搜索实验').last().fill('单摆');
    await page.locator('.directory-scene').filter({ hasText: '单摆 (简谐运动)' }).last().click();
    const openData = page.getByRole('button', { name: '数据/图像', exact: true });
    if (await openData.isVisible()) await openData.click();
    const pendulum = page.getByLabel('单摆同帧数值');
    await pendulum.waitFor();
    await bar.fill('0.5');
    const before = await pendulum.textContent();

    await page.getByRole('button', { name: '独立 CSV 演示' }).click();
    const marker = page.getByLabel('当前合成数据源');
    await marker.waitFor();
    const gap = page.getByText('此时刻无观测数据', { exact: true });
    await bar.fill('0.9');
    await gap.waitFor({ state: 'hidden' });
    assert.notEqual(await pendulum.textContent(), before);
    await bar.fill('1.2');
    await gap.waitFor();
    assert.match(await pendulum.textContent(), /θ\s*=\s*—.*v\s*=\s*—/);
    await bar.fill('1.5');
    await gap.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: '退出 CSV 演示' }).click();
    await marker.waitFor({ state: 'hidden' });
    assert.equal(await bar.inputValue(), '0.5');
    assert.equal(await pendulum.textContent(), before);
    console.log('单摆：换源、缺测、恢复有效样本、退出恢复原运行通过。');
}

async function main() {
    const browser = await chromium.launch({
        channel: CHANNEL,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined
    });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            window.renderedStages = new WeakSet();
            if (typeof WebGL2RenderingContext === 'undefined') return;
            for (const method of ['drawArrays', 'drawElements']) {
                const original = WebGL2RenderingContext.prototype[method];
                WebGL2RenderingContext.prototype[method] = function (...args) {
                    const result = original.apply(this, args);
                    window.renderedStages.add(this.canvas);
                    return result;
                };
            }
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        const bar = page.locator('.playback-controls input[type=range]');
        await runProjectile(page, bar);
        await runPendulum(page, bar);
        assert.deepEqual(errors, [], '浏览器存在未捕获异常');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
