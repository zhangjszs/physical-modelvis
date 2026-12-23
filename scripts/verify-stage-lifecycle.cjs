/**
 * Scientific Graphics: 20 round trips between two real 3D scenes.
 * BASE_URL=http://localhost:4173/physical-modelvis/ node scripts/verify-stage-lifecycle.cjs
 */
/* global window, WebGL2RenderingContext */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.BASE_URL ?? 'http://localhost:4173/';
const fontMode = process.env.STAGE_LIFECYCLE_FONT_MODE ?? 'network';
const interStylesheet = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
const cycles = 20;
const viewport = { width: 1440, height: 900 };
const pendulum = ['单摆', '单摆 (简谐运动)', '3D 单摆读数'];
const projectile = ['抛体运动', '抛体运动 (平抛+斜抛)', '3D 抛体速度'];

async function main() {
    assert.ok(fontMode === 'network' || fontMode === 'system', 'STAGE_LIFECYCLE_FONT_MODE must be network or system');
    const browser = await chromium.launch({
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        channel: process.env.SMOKE_BROWSER_CHANNEL || undefined
    });
    try {
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        let fontResponses = 0;
        if (fontMode === 'system') {
            await page.route(
                url => url.href === interStylesheet,
                async route => {
                    assert.equal(route.request().resourceType(), 'stylesheet');
                    fontResponses++;
                    await route.fulfill({ status: 200, contentType: 'text/css', body: '/* system font fallback */' });
                }
            );
        }
        const errors = [];
        const samples = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            const text = message.text();
            if (message.type() === 'error' || /too many active webgl contexts/i.test(text)) errors.push(text);
        });
        await page.addInitScript(() => {
            const seen = new WeakSet();
            let created = 0;
            let live = 0;
            let lost = 0;
            let lostWhileMounted = 0;
            let renderer = null;
            const draws = new WeakMap();
            for (const key of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
                const native = WebGL2RenderingContext.prototype[key];
                WebGL2RenderingContext.prototype[key] = function (...args) {
                    const result = native.apply(this, args);
                    const canvas = this.canvas;
                    if (!canvas.closest?.('.stage-viewport')) return result;
                    draws.set(canvas, (draws.get(canvas) ?? 0) + 1);
                    if (seen.has(this)) return result;
                    seen.add(this);
                    created++;
                    live++;
                    if (created === 1) {
                        const debug = this.getExtension('WEBGL_debug_renderer_info');
                        renderer = debug ? this.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
                    }
                    canvas.addEventListener(
                        'webglcontextlost',
                        () => {
                            lost++;
                            live--;
                            if (canvas.isConnected) lostWhileMounted++;
                        },
                        { once: true }
                    );
                    return result;
                };
            }
            window.stageLifecycle = () => {
                const canvases = [...document.querySelectorAll('.stage-viewport canvas')];
                return {
                    created,
                    lost,
                    live,
                    lostWhileMounted,
                    renderer,
                    canvases: canvases.length,
                    draws: draws.get(canvases[0]) ?? 0
                };
            };
        });

        await page.goto(base, { waitUntil: 'domcontentloaded' });
        if (fontMode === 'system') {
            assert.equal(fontResponses, 1, 'Expected exactly one Inter stylesheet substitution');
        }

        async function open([query, title, readout], previous) {
            await page.getByLabel('搜索实验').last().fill(query);
            await page.locator('.directory-scene').filter({ hasText: title }).last().click();
            await page.getByRole('button', { name: /3D 器材/ }).click();
            await page.getByRole('group', { name: readout, exact: true }).waitFor();
            const handle = await page.waitForFunction(before => {
                const state = window.stageLifecycle();
                return state.canvases === 1 &&
                    state.live === 1 &&
                    state.draws > 0 &&
                    (state.created > before.created || state.draws > before.draws)
                    ? state
                    : false;
            }, previous);
            const state = await handle.jsonValue();
            await handle.dispose();
            assert.equal(state.lostWhileMounted, 0, title + '：可见舞台意外丢失 WebGL 上下文');
            assert.deepEqual(errors, [], title);
            samples.push({ title, ...state });
            return state;
        }

        const initial = await open(pendulum, { created: 0, draws: 0 });
        let before = initial;
        for (let i = 0; i < cycles; i++) {
            for (const scene of [projectile, pendulum]) {
                before = await open(scene, before);
                assert.equal(before.created, initial.created, `第 ${i + 1} 轮 ${scene[1]}：3D 切场不应重建上下文`);
                assert.equal(before.lost, initial.lost, `第 ${i + 1} 轮 ${scene[1]}：3D 切场不应销毁上下文`);
            }
        }
        await page.getByRole('button', { name: /2D 板书/ }).click();
        const handle = await page.waitForFunction(() => {
            const state = window.stageLifecycle();
            return state.canvases === 1 && state.live === 0 && state.draws === 0 ? state : false;
        });
        const after2D = await handle.jsonValue();
        await handle.dispose();
        assert.equal(after2D.lost, before.lost + 1, '退出 3D 时应恰好释放当前上下文');
        assert.equal(after2D.created, after2D.lost, '退出 3D 后仍有未释放的已绘制上下文');
        assert.equal(after2D.lostWhileMounted, 0);
        assert.deepEqual(errors, []);
        console.log(
            JSON.stringify({
                browser: browser.version(),
                viewport,
                cycles,
                fontMode,
                fontResponses,
                initial,
                after2D,
                samples
            })
        );
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
