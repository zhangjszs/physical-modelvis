/**
 * W16–19 定向诊断：生产 build 中检验静态磁场图层与粒子批量回放的边界。
 * BASE_URL 与 DIST_DIR 必须指向同一份本机预览产物。通过实际 Three.js 场景观测几何替换，
 * 只在 Playwright 页中挂诊断，不向应用添加测试接口，不属于真机性能门禁。
 */
/* global window */
const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { URL } = require('node:url');
const { chromium } = require('playwright');

const base = new URL(process.env.BASE_URL ?? 'http://localhost:4173/');
const dist = process.env.DIST_DIR ?? 'visualization/dist';
// 与生产端场线 100 ms 节流配合，观测迟到的图层替换，而非只检查同步回调。
const settleFieldUpdates = page => page.waitForTimeout(180);

async function observeStage(page, vendor) {
    await page.evaluate(async url => {
        const three = await import(url);
        // 构建器会改写导出名；Three 场景保留公开的 isScene 标记。
        const Scene = Object.values(three).find(
            value => typeof value === 'function' && /this\.isScene\s*=/.test(value.toString())
        );
        if (!Scene) throw new Error('未定位生产 Three.js Scene；请确认 DIST_DIR 与预览产物一致');
        const original = Scene.prototype.onBeforeRender;
        window.compositionProbe = { trajectoryIds: [], fieldChanges: 0, renders: 0 };
        Scene.prototype.onBeforeRender = function (renderer, scene, camera, ...rest) {
            const result = original.call(this, renderer, scene, camera, ...rest);
            const field = this.getObjectByName('composition-magnetic-field-lines');
            const trajectory = this.getObjectByName('composition-particle-trajectory');
            if (!field || !trajectory) return result;
            const probe = window.compositionProbe;
            const fieldKey = field.children.map(child => child.id).join(',');
            if (fieldKey !== probe.fieldKey) probe.fieldChanges++;
            probe.fieldKey = fieldKey;
            const geometryId = trajectory.geometry.id;
            if (geometryId !== probe.trajectoryIds.at(-1)) probe.trajectoryIds.push(geometryId);
            probe.samples = trajectory.geometry.attributes.position?.count ?? 0;
            probe.camera = camera.position.toArray();
            probe.renders++;
            const source = this.children.flatMap(child => child.children).find(child => child.userData?.sourceId);
            if (source) {
                const world = source.position.clone().setFromMatrixPosition(source.matrixWorld).project(camera);
                const rect = renderer.domElement.getBoundingClientRect();
                probe.source = [
                    rect.left + ((1 + world.x) * rect.width) / 2,
                    rect.top + ((1 - world.y) * rect.height) / 2
                ];
                probe.sourcePosition = source.position.toArray();
            }
            return result;
        };
    }, vendor);
}

async function runTouch(browser, vendor) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true
    });
    page.setDefaultTimeout(16000);
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(base.href, { waitUntil: 'domcontentloaded' });
        assert.deepEqual(
            await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]),
            [390, 844, 2]
        );
        await page
            .getByRole('button', { name: /组合实验台/ })
            .first()
            .tap();
        await page.getByRole('button', { name: /匀强磁场中的圆周运动/ }).tap();
        const bar = page.getByRole('slider', { name: '轨迹回放进度' });
        const canvas = page.locator('.composition-stage canvas');
        await bar.waitFor();
        const board = await canvas.boundingBox();
        const slider = await bar.boundingBox();
        assert.ok(
            board &&
                board.width >= 320 &&
                board.height >= 240 &&
                board.x >= 0 &&
                board.y >= 0 &&
                board.x + board.width <= 390 &&
                board.y + board.height <= 844,
            `窄屏舞台宽度不足或横向裁切：${JSON.stringify(board)}`
        );
        assert.ok(
            slider && slider.width >= 120 && slider.x >= board.x && slider.x + slider.width <= board.x + board.width,
            `窄屏游标过窄或越出舞台：${JSON.stringify(slider)}`
        );

        await observeStage(page, vendor);
        const read = () => page.evaluate(() => window.compositionProbe);
        const value = async () => Number(await bar.inputValue());
        const tapSlider = async fraction => {
            await bar.tap({ position: { x: Math.round(slider.width * fraction), y: Math.floor(slider.height / 2) } });
        };
        await tapSlider(0.7);
        await page.waitForFunction(() => window.compositionProbe.samples > 2 && window.compositionProbe.fieldKey);
        const forward = await value();
        assert.ok(forward > 1, `触控游标未向前：${forward}`);
        const before = await read();
        await tapSlider(0.15);
        const backward = await value();
        assert.ok(backward < forward, `触控游标未返回：${backward}`);

        const play = page.getByRole('button', { name: '播放 (空格)', exact: true });
        const pause = page.getByRole('button', { name: '暂停 (空格)', exact: true });
        const waitForProgress = from =>
            page.waitForFunction(t => {
                const input = document.querySelector('[aria-label="轨迹回放进度"]');
                return input && Math.abs(Number(input.value) - t) > 0.05;
            }, from);
        await play.tap();
        await waitForProgress(backward);
        await pause.tap();
        const paused = await value();
        await settleFieldUpdates(page);
        assert.equal(await value(), paused, '暂停后游标自行推进');

        // Native Chromium touch input exercises OrbitControls; mouse emulation does not cover this path.
        const touch = await page.context().newCDPSession(page);
        const x = Math.round(board.x + 32);
        const y = Math.round(board.y + 85);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i <= 5; i++) {
            await touch.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x: x + i * 9, y: y + i * 3 }]
            });
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction(
            camera => window.compositionProbe.camera.some((x, i) => x !== camera[i]),
            before.camera
        );
        assert.equal(await value(), paused, '转动视角不应推进暂停的游标');

        await play.tap();
        await waitForProgress(paused);
        await pause.tap();
        const resumed = await value();
        await settleFieldUpdates(page);
        const after = await read();
        assert.equal(after.fieldChanges, before.fieldChanges, '触控操作重建了静态磁场线');
        assert.deepEqual(after.trajectoryIds, before.trajectoryIds, '触控操作替换了批量轨迹');
        assert.deepEqual(errors, [], '组合台窄屏触控存在未捕获异常');
        console.log(
            '390×844 触控仿真：组合场回放、暂停恢复及环视',
            JSON.stringify({
                boardWidth: board.width,
                sliderWidth: slider.width,
                samples: before.samples,
                forward,
                backward,
                paused,
                resumed,
                fieldRebuilds: after.fieldChanges - before.fieldChanges,
                trajectoryReplacements: after.trajectoryIds.length - before.trajectoryIds.length
            })
        );
    } finally {
        await page.close();
    }
}

async function main() {
    const vendors = readdirSync(join(dist, 'assets')).filter(name => /^vendor-three-[\w-]+\.js$/.test(name));
    assert.equal(vendors.length, 1, '需提供启用独立 Three chunk 的生产构建目录');
    const browser = await chromium.launch({
        channel: process.env.SMOKE_BROWSER_CHANNEL || undefined,
        executablePath: process.env.COMPOSITION_CHROME_EXECUTABLE || undefined
    });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        page.setDefaultTimeout(16000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(base.href, { waitUntil: 'domcontentloaded' });
        await page
            .getByRole('button', { name: /组合实验台/ })
            .first()
            .click();
        await page.getByRole('button', { name: /匀强磁场中的圆周运动/ }).click();
        const bar = page.getByRole('slider', { name: '轨迹回放进度' });
        await bar.waitFor();
        await observeStage(page, new URL(`assets/${vendors[0]}`, base).href);
        await bar.fill('0.380');
        await page.waitForFunction(() => {
            const p = window.compositionProbe;
            return p.fieldKey && p.samples > 2 && p.source;
        });
        await settleFieldUpdates(page);
        const read = () => page.evaluate(() => window.compositionProbe);
        const before = await read();
        for (const time of ['1.400', '0.450', '1.200', '0.100']) {
            const { renders } = await read();
            await bar.fill(time);
            await page.waitForFunction(count => window.compositionProbe.renders > count, renders);
        }
        await page.getByRole('button', { name: '播放 (空格)', exact: true }).click();
        await page.waitForFunction(() => Number(document.querySelector('[aria-label="轨迹回放进度"]')?.value) > 0.4);
        await page.getByRole('button', { name: '暂停 (空格)', exact: true }).click();
        const board = await page.locator('.composition-stage canvas').boundingBox();
        assert.ok(board);
        await page.mouse.move(board.x + 40, board.y + 55);
        await page.mouse.down();
        await page.mouse.move(board.x + 100, board.y + 130, { steps: 6 });
        await page.mouse.up();
        await page.waitForFunction(
            camera => window.compositionProbe.camera.some((x, i) => x !== camera[i]),
            before.camera
        );
        await settleFieldUpdates(page);
        const settled = await read();
        assert.equal(settled.fieldChanges, before.fieldChanges, '拖游标、播放或转相机重建了静态场线');
        assert.deepEqual(settled.trajectoryIds, before.trajectoryIds, '回放或转相机替换了批量轨迹');

        const [x, y] = settled.source;
        await page.mouse.click(x, y);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 60, y - 20, { steps: 8 });
        await page.waitForFunction(
            position => window.compositionProbe.sourcePosition.some((x, i) => x !== position[i]),
            settled.sourcePosition
        );
        assert.deepEqual((await read()).trajectoryIds, before.trajectoryIds, '拖动预览时提前替换了轨迹');
        await page.mouse.up();
        await page.waitForFunction(
            count => window.compositionProbe.trajectoryIds.length > count,
            before.trajectoryIds.length
        );
        await settleFieldUpdates(page);
        const after = await read();
        assert.equal(after.trajectoryIds.length, before.trajectoryIds.length + 1, '一次有效松手应只替换一次轨迹');
        assert.notEqual(after.fieldKey, before.fieldKey, '场源落位后未更新磁场线');
        assert.deepEqual(errors, []);
        console.log(
            JSON.stringify({
                samples: before.samples,
                fieldRebuildsDuringPlaybackAndOrbit: settled.fieldChanges - before.fieldChanges,
                trajectoryReplacementsOnDrag: after.trajectoryIds.length - before.trajectoryIds.length
            })
        );
        await page.close();
        await runTouch(browser, new URL(`assets/${vendors[0]}`, base).href);
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
