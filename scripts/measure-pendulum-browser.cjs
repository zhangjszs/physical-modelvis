/**
 * Repeatable Scientific Graphics W25 playback measurement against a production preview.
 * Usage: node scripts/measure-pendulum-browser.cjs <base URL> <build SHA> [desktop|narrow]
 * BROWSER_EXECUTABLE optionally selects a local Chromium executable; HEADED=1 opens its UI.
 * The SHA labels the build supplied by the caller; this probe does not attest its provenance.
 */
/* global window, navigator, performance, WebGL2RenderingContext */
const assert = require('node:assert/strict');
const { URL } = require('node:url');
const { chromium } = require('playwright');

const viewports = { desktop: { width: 1440, height: 900 }, narrow: { width: 390, height: 844 } };
const [url, build, profile = 'desktop'] = process.argv.slice(2);
const viewport = viewports[profile];

async function main() {
    assert.ok(url && /^[a-f0-9]{40}$/i.test(build) && viewport, '需要 URL、完整构建 SHA 及 desktop 或 narrow');
    assert.ok(['http:', 'https:'].includes(new URL(url).protocol), '需要 HTTP(S) 预览');
    const browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        headless: process.env.HEADED !== '1'
    });
    try {
        const narrow = profile === 'narrow';
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1, hasTouch: narrow });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            // Count draw calls on the main 3D stage only, not RAF callbacks or other canvases.
            const counts = new WeakMap();
            for (const key of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
                const native = WebGL2RenderingContext.prototype[key];
                WebGL2RenderingContext.prototype[key] = function (...args) {
                    counts.set(this.canvas, (counts.get(this.canvas) ?? 0) + 1);
                    return native.apply(this, args);
                };
            }
            window.stageDrawCount = canvas => counts.get(canvas) ?? 0;
        });
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        if (narrow) await page.getByRole('button', { name: '实验目录', exact: true }).click();
        await page.getByLabel('搜索实验').last().fill('单摆');
        await page.locator('.directory-scene').filter({ hasText: '单摆 (简谐运动)' }).last().click();
        await page.getByRole('button', { name: /3D 器材/ }).click();
        await page.getByRole('group', { name: '3D 单摆读数' }).waitFor();
        if (narrow) await page.getByRole('button', { name: '展开实验面板', exact: true }).click();
        await page.getByRole('button', { name: /参数调试/ }).click();
        await page.getByRole('spinbutton', { name: /模拟时长/ }).fill('30');
        const bar = page.locator('.playback-controls input[type=range]');
        await page.waitForFunction(() => document.querySelector('.playback-controls input[type=range]')?.max === '30');
        if (narrow) await page.getByRole('button', { name: '收起实验面板', exact: true }).click();
        else await page.getByRole('button', { name: /课堂教案/ }).click();
        const canvas = page.locator('.stage-viewport canvas').first();
        const device = await canvas.evaluate(el => {
            const gl = el.getContext('webgl2');
            if (!gl) throw new Error('3D 舞台没有 WebGL2 context');
            const debug = gl.getExtension('WEBGL_debug_renderer_info');
            const renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
            return {
                renderer,
                rendererClassification: !renderer
                    ? 'unverified'
                    : /SwiftShader|llvmpipe|softpipe|Software|WARP/i.test(renderer)
                      ? 'software'
                      : 'reported-device',
                buffer: [el.width, el.height],
                dpr: window.devicePixelRatio,
                userAgent: navigator.userAgent
            };
        });
        const sample = () =>
            canvas.evaluate(
                el =>
                    new Promise(resolve => {
                        const before = window.stageDrawCount(el);
                        const samples = [];
                        let first;
                        let previous;
                        const currentTime = () =>
                            Number(document.querySelector('.playback-controls input[type=range]')?.value);
                        let startTime;
                        const loop = timestamp => {
                            if (first === undefined) {
                                first = timestamp;
                                startTime = currentTime();
                            }
                            if (previous !== undefined) samples.push(timestamp - previous);
                            previous = timestamp;
                            if (timestamp - first < 10000) {
                                requestAnimationFrame(loop);
                            } else {
                                const sorted = samples.sort((a, b) => a - b);
                                const quantile = q => Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(1));
                                resolve({
                                    wallMs: Math.round(performance.now() - first),
                                    samples: sorted.length,
                                    simulationAdvanceSeconds: Number((currentTime() - startTime).toFixed(3)),
                                    p50Ms: quantile(0.5),
                                    p95Ms: quantile(0.95),
                                    webglDrawCalls: window.stageDrawCount(el) - before
                                });
                            }
                        };
                        requestAnimationFrame(loop);
                    }),
                undefined,
                { timeout: 20000 }
            );

        await bar.fill('0.75');
        await page.getByTitle('播放', { exact: true }).click();
        const playback = await sample();
        await page.getByTitle('暂停', { exact: true }).click();
        const pausedAt = Number(await bar.inputValue());
        await page.waitForTimeout(500); // Allow one already-scheduled frame to finish before measuring idle.
        const paused = await sample();
        console.log(
            JSON.stringify({
                build,
                profile,
                viewport,
                browser: browser.version(),
                device,
                playback,
                paused,
                pausedAt,
                errors
            })
        );
        assert.ok(playback.webglDrawCalls > 0, '播放时没有 WebGL draw call');
        assert.ok(
            playback.simulationAdvanceSeconds > 8 && playback.simulationAdvanceSeconds < 12,
            '10 秒播放窗口的物理游标前进量超出容差'
        );
        assert.equal(paused.simulationAdvanceSeconds, 0, '暂停采样窗口内游标仍在前进');
        assert.equal(Number(await bar.inputValue()), pausedAt, '暂停后游标仍在前进');
        assert.equal(paused.webglDrawCalls, 0, '静止并暂停的 3D 舞台仍在绘制');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
