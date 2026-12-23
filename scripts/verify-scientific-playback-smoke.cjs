/**
 * Scientific Graphics: production playback, switch views, and replace the data source.
 * BASE_URL=http://localhost:4173/physical-modelvis/ node scripts/verify-scientific-playback-smoke.cjs
 * Set SMOKE_BROWSER_CHANNEL or BROWSER_EXECUTABLE only to select a local browser.
 */
/* global window, CanvasRenderingContext2D, WebGL2RenderingContext */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const CHANNEL = process.env.SMOKE_BROWSER_CHANNEL || undefined;
const RECORDED_CHUNK = /\/assets\/syntheticPendulum-[^/]+\.js$/;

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

async function runCollision(page, bar) {
    await page.getByLabel('搜索实验').last().fill('碰撞');
    await page
        .locator('.directory-scene')
        .filter({ has: page.getByText('碰撞', { exact: true }) })
        .last()
        .click();
    const params = page.getByRole('button', { name: /参数调试/ });
    const input = page.getByRole('spinbutton', { name: /物体2初速度/ });
    if (!(await input.isVisible())) await params.click();
    const data = page.getByRole('button', { name: '数据/图像', exact: true });
    if (await data.isVisible()) await data.click();
    const cursor = page.getByLabel('曲线时间');
    const readout = page.getByLabel('碰撞同帧数值');
    const before = /v₁ = 5.00 m\/s · v₂ = -5.00 m\/s/;
    const after = /v₁ = -5.00 m\/s · v₂ = 5.00 m\/s/;
    // A: verify the real edit + publication, not just the value in the number field.
    await readout.filter({ hasText: 'v₁ = 5.00 m/s · v₂ = 0.00 m/s' }).waitFor();
    assert.equal(Number(await bar.inputValue()), 0);
    await input.fill('-5');
    assert.equal(await page.getByRole('slider', { name: /物体2初速度/ }).inputValue(), '-5');
    await readout.filter({ hasText: before }).waitFor();
    assert.equal(Number(await bar.inputValue()), 0);
    console.log('碰撞 A：参数 v₂=-5 已提交；新运行 t=0 从 +5/0 更新为 +5/-5 m/s。');
    // B: seek only after the new run was observed.
    await cursor.fill('0.399');
    assert.match(await readout.textContent(), before);
    await cursor.fill('0.4');
    assert.equal(Number(await bar.inputValue()), 0.4);
    assert.match(await readout.textContent(), after);
    await page.getByRole('button', { name: /3D 器材/ }).click();
    await page.waitForFunction(() =>
        [...document.querySelectorAll('.stage-viewport canvas')].some(canvas => window.renderedStages.has(canvas))
    );
    assert.match(await readout.textContent(), after);
    await page.getByTitle('后退一步', { exact: true }).click();
    assert.ok(Number(await cursor.inputValue()) < 0.4);
    assert.match(await readout.textContent(), before);
    await page.getByTitle('前进一步', { exact: true }).click();
    assert.equal(Number(await cursor.inputValue()), 0.4);
    assert.match(await readout.textContent(), after);
    console.log('碰撞：t=0.399 s 时 v₁/v₂=+5/-5 m/s；t=0.400 s 时为 -5/+5 m/s；3D 切换与回退/前进单步通过。');
}

async function checkGalleryBinding(page, source, hasPosition) {
    await page.getByRole('button', { name: '实验示例', exact: true }).click();
    const preview = page.getByRole('region', { name: '单摆静态绑定预览' });
    await preview.getByRole('heading', { name: new RegExp(source) }).waitFor();
    const angle = preview.getByLabel('绑定摆角');
    if (hasPosition) assert.match(await angle.textContent(), /摆角：-?\d+\.\d{2}°/);
    else {
        assert.equal(await angle.count(), 0);
        await preview.getByText(/没有可用的摆球位置/).waitFor();
    }
    await page.getByRole('button', { name: '关闭实验示例' }).click();
}

async function openGalleryChoice(page, name) {
    await page.getByRole('button', { name: '实验示例', exact: true }).click();
    await page.getByRole('button', { name, exact: true }).click();
}

async function runPendulum(page, bar, recordedRequests) {
    await openGalleryChoice(page, '打开单摆仿真');
    const openData = page.getByRole('button', { name: '数据/图像', exact: true });
    if (await openData.isVisible()) await openData.click();
    const pendulum = page.getByLabel('单摆同帧数值');
    await pendulum.waitFor();
    await bar.fill('0.5');
    const before = await pendulum.textContent();
    await checkGalleryBinding(page, '求解器', true);
    assert.equal(recordedRequests.length, 0, '冷启动、打开 Gallery 或进入求解器不得请求录制源');

    await openGalleryChoice(page, '打开单摆 CSV 回放');
    const marker = page.getByLabel('当前合成数据源');
    await marker.waitFor();
    assert.match(await marker.textContent(), /非实测/);
    assert.equal(recordedRequests.length, 1, 'Gallery 回放应按需请求一次独立录制源');
    const gap = page.getByText('此时刻无观测数据', { exact: true });
    await bar.fill('0.9');
    await gap.waitFor({ state: 'hidden' });
    assert.notEqual(await pendulum.textContent(), before);
    await checkGalleryBinding(page, '合成 CSV', true);
    await bar.fill('1.2');
    await gap.waitFor();
    await checkGalleryBinding(page, '合成 CSV', false);
    assert.match(await pendulum.textContent(), /θ\s*=\s*—.*v\s*=\s*—/);
    await bar.fill('1.5');
    await gap.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: '退出 CSV 演示' }).click();
    await marker.waitFor({ state: 'hidden' });
    assert.equal(await bar.inputValue(), '0.5');
    assert.equal(await pendulum.textContent(), before);
    assert.equal(recordedRequests.length, 1, '恢复求解器不应再次请求录制源');
    console.log('单摆 Gallery：求解器不请求 CSV；回放只请求一次；缺测、恢复有效样本、退出恢复原运行通过。');
}

async function runGalleryLoadFailure(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    try {
        const errors = [];
        let failures = 0;
        page.on('pageerror', error => errors.push(error.message));
        await page.route(RECORDED_CHUNK, route => {
            failures++;
            return route.abort('failed');
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await openGalleryChoice(page, '打开单摆 CSV 回放');
        const error = page.getByRole('alert').filter({ hasText: '无法加载独立 CSV 演示' });
        await error.waitFor();
        assert.equal(failures, 1);
        assert.equal(await page.getByLabel('当前合成数据源').count(), 0, '加载失败不得进入录制回放状态');

        await openGalleryChoice(page, '打开单摆仿真');
        await error.waitFor({ state: 'hidden' });
        const openData = page.getByRole('button', { name: '数据/图像', exact: true });
        if (await openData.isVisible()) await openData.click();
        await page.locator('.playback-controls input[type=range]').fill('0.5');
        await checkGalleryBinding(page, '求解器', true);
        assert.equal(failures, 1, '退出错误状态后不应偷偷重试录制源');
        assert.deepEqual(errors, [], '录制源不可用不应造成未捕获异常');
        console.log('单摆 Gallery 负例：录制分包失败有明确提示；可回到求解器并读取有效绑定。');
    } finally {
        await page.close();
    }
}

/** 1440×900 @ 200% 的等效 CSS 空间；不是浏览器菜单缩放或真机试验。 */
async function runPendulumZoom(browser) {
    const page = await browser.newPage({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 });
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: '实验目录', exact: true }).click();
        await page.getByLabel('搜索实验').last().fill('单摆');
        await page.locator('.directory-scene').filter({ hasText: '单摆 (简谐运动)' }).last().click();
        await page.getByRole('button', { name: /3D 器材/ }).click();

        const hud = page.getByRole('group', { name: '3D 单摆读数' });
        await hud.waitFor();
        const measure = () =>
            page.evaluate(() => {
                const rect = selector => {
                    const el = document.querySelector(selector);
                    if (!el) return null;
                    const { left, top, right, bottom } = el.getBoundingClientRect();
                    return { left, top, right, bottom };
                };
                return {
                    viewport: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
                    dpr: window.devicePixelRatio,
                    hud: rect('[aria-label="3D 单摆读数"]'),
                    stage: rect('.stage-viewport'),
                    dock: rect('.pendulum-readout-dock'),
                    workbench: rect('.classroom-stage'),
                    cursor: rect('[aria-label="曲线时间"]'),
                    chartScroller: rect('.classroom-data-drawer'),
                    blockers: ['.playback-controls', '.classroom-top-bar', '.stage-toolbar', '.view-preset-bar'].map(
                        selector => ({ selector, rect: rect(selector) })
                    )
                };
            });
        const contains = (outer, inner) =>
            inner.left >= outer.left &&
            inner.top >= outer.top &&
            inner.right <= outer.right &&
            inner.bottom <= outer.bottom;
        const intersection = (a, b) =>
            Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        const verifyBoxes = boxes => {
            assert.equal(boxes.viewport.right, 720);
            assert.equal(boxes.viewport.bottom, 450);
            assert.equal(boxes.dpr, 2);
            assert.ok(
                boxes.hud && boxes.stage && boxes.hud.right > boxes.hud.left && boxes.hud.bottom > boxes.hud.top,
                JSON.stringify(boxes)
            );
            assert.ok(contains(boxes.viewport, boxes.hud), `读数面板超出视口：${JSON.stringify(boxes)}`);
            assert.ok(contains(boxes.workbench, boxes.hud), `读数面板被工作区裁切：${JSON.stringify(boxes)}`);
            assert.equal(intersection(boxes.stage, boxes.hud), 0, `读数卡盖住舞台：${JSON.stringify(boxes)}`);
            assert.ok(boxes.dock && contains(boxes.dock, boxes.hud), '读数卡未完整停靠在舞台外');
            const overlaps = Object.fromEntries(
                boxes.blockers.map(({ selector, rect }) => {
                    assert.ok(rect, `缺少布局基准 ${selector}`);
                    return [selector, intersection(boxes.hud, rect)];
                })
            );
            assert.ok(
                Object.values(overlaps).every(area => area === 0),
                `读数面板被控件遮挡：${JSON.stringify({ boxes, overlaps })}`
            );
            return overlaps;
        };
        const initial = await measure();
        console.log('W15 初始布局', JSON.stringify({ ...initial, overlaps: verifyBoxes(initial) }));

        await page.getByRole('button', { name: '数据/图像', exact: true }).click();
        const cursor = page.getByRole('slider', { name: '曲线时间' });
        const graph = page.getByLabel('单摆同帧数值');
        const bar = page.locator('.playback-controls input[type=range]');
        for (const [theme, time] of [
            ['dark', '1.371'],
            ['light', '0.731']
        ]) {
            if (theme === 'light') await page.getByRole('button', { name: /浅色/ }).click();
            await page.locator(`.app.${theme}`).waitFor();
            await cursor.scrollIntoViewIfNeeded();
            await cursor.fill(time);
            await graph.waitFor();
            const values = (hudText, graphText) => {
                const h = hudText?.match(/摆长\s+(\d+\.\d{2})\s*m.*摆角\s+(-?\d+\.\d)°.*速度\s+(\d+\.\d{2})\s*m\/s/s);
                const g = graphText?.match(/θ\s*=\s*(-?\d+\.\d{2})°.*v\s*=\s*(\d+\.\d{2})\s*m\/s/s);
                return h && g
                    ? {
                          length: Number(h[1]),
                          hudAngle: Number(h[2]),
                          hudSpeed: Number(h[3]),
                          chartAngle: Number(g[1]),
                          chartSpeed: Number(g[2])
                      }
                    : null;
            };
            // 以图表的两位小数对照 HUD 一位小数，容差包括两端各自的显示舍入。
            const agrees = v => v && Math.abs(v.hudAngle - v.chartAngle) <= 0.05501 && v.hudSpeed === v.chartSpeed;
            const before = values(await hud.textContent(), await graph.textContent());
            let numbers = before;
            for (let frame = 0; frame < 40 && !agrees(numbers); frame++) {
                await page.evaluate(() => new Promise(resolve => window.requestAnimationFrame(resolve)));
                numbers = values(await hud.textContent(), await graph.textContent());
            }
            assert.ok(agrees(numbers), `图表与 HUD 读数不一致：${JSON.stringify({ theme, time, numbers })}`);
            assert.equal(numbers.length, 1);
            assert.ok(numbers.hudSpeed > 0, '非样本时刻读数不得回退到静止值');
            assert.equal(await bar.inputValue(), time);
            await page.getByTitle('播放', { exact: true }).waitFor();
            assert.doesNotMatch(`${await hud.textContent()} ${await graph.textContent()}`, /NaN|undefined/);
            assert.ok(await cursor.isVisible());
            assert.equal(
                await page.locator('.equipment-error:visible, .error-banner:visible, [role=alert]:visible').count(),
                0
            );
            const boxes = await measure();
            assert.ok(
                boxes.cursor &&
                    boxes.chartScroller &&
                    contains(boxes.viewport, boxes.cursor) &&
                    contains(boxes.chartScroller, boxes.cursor),
                `图表游标被裁切：${JSON.stringify(boxes)}`
            );
            const overlaps = verifyBoxes(boxes);
            const digest = async () => [
                await cursor.inputValue(),
                await bar.inputValue(),
                await hud.textContent(),
                await graph.textContent()
            ];
            const stable = await digest();
            await page.waitForTimeout(250);
            assert.deepEqual(await digest(), stable, '暂停时读数或时间自行变化');
            console.log('W15 同帧布局', JSON.stringify({ theme, time, numbers, ...boxes, overlaps }));
        }
        await page.getByRole('button', { name: '收起数据抽屉' }).click();
        const readoutAtCompact = await hud.textContent();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.locator('.stage-viewport').getByRole('group', { name: '3D 单摆读数' }).waitFor();
        assert.equal(await hud.count(), 1);
        assert.equal(await hud.textContent(), readoutAtCompact);
        assert.equal(await bar.inputValue(), '0.731');
        await page.setViewportSize({ width: 720, height: 450 });
        await page.locator('.pendulum-readout-dock').getByRole('group', { name: '3D 单摆读数' }).waitFor();
        assert.equal(await hud.count(), 1);
        assert.equal(await hud.textContent(), readoutAtCompact);
        assert.equal(await bar.inputValue(), '0.731');
        console.log('W15 紧凑↔宽屏：读数卡位置切换，唯一读数和暂停游标保持。');
        assert.deepEqual(errors, [], 'W15 浏览器存在未捕获异常');
    } finally {
        await page.close();
    }
}

/** CSS space recorded by the Owner at native 200% browser zoom. */
async function runCameraResetCompact(browser) {
    const page = await browser.newPage({ viewport: { width: 720, height: 406 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(12000);
    try {
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await openGalleryChoice(page, '打开单摆仿真');
        await page.getByRole('button', { name: /3D 器材/ }).click();
        const reset = page.getByRole('button', { name: '全景居中', exact: true });
        await reset.waitFor();
        for (const theme of ['dark', 'light']) {
            if (theme === 'light') await page.getByRole('button', { name: /浅色/ }).click();
            await page.locator('.app.' + theme).waitFor();
            const sample = await reset.evaluate(async button => {
                const scroller = button.closest('.classroom-stage');
                scroller.scrollTop = 53;
                await new Promise(resolve => window.requestAnimationFrame(resolve));
                const trigger = document.querySelector('.inspector-reopen-btn');
                const camera = button.getBoundingClientRect();
                const reopen = trigger?.getBoundingClientRect();
                const overlap = reopen
                    ? Math.max(0, Math.min(camera.right, reopen.right) - Math.max(camera.left, reopen.left)) *
                      Math.max(0, Math.min(camera.bottom, reopen.bottom) - Math.max(camera.top, reopen.top))
                    : null;
                const hit = [0.2, 0.5, 0.8].every(x =>
                    [0.2, 0.5, 0.8].every(y =>
                        button.contains(
                            document.elementFromPoint(camera.left + camera.width * x, camera.top + camera.height * y)
                        )
                    )
                );
                return { scrollTop: scroller.scrollTop, overlap, hit };
            });
            assert.ok(sample.scrollTop > 0 && sample.overlap === 0 && sample.hit, JSON.stringify({ theme, ...sample }));
            await page.getByRole('button', { name: '缩小', exact: true }).focus();
            await page.keyboard.press('Tab');
            assert.ok(await reset.evaluate(button => button === document.activeElement));
            await page.keyboard.press('Enter');
            await reset.click({ trial: true });
            console.log('W15 紧凑相机重置', JSON.stringify({ theme, ...sample }));
        }
        await page.getByRole('button', { name: '展开实验面板', exact: true }).click();
        await page.getByRole('button', { name: '收起实验面板', exact: true }).click();
    } finally {
        await page.close();
    }
}

async function runPendulumVisualLimits(browser) {
    const page = await browser.newPage({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(10000);
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            window.w15CanvasText = new Set();
            window.w15VectorDashes = {};
            const proto = CanvasRenderingContext2D.prototype;
            const fillText = proto.fillText;
            const stroke = proto.stroke;
            const lastDash = new WeakMap();
            const lastArc = new WeakMap();
            const pendulumBob = new WeakMap();
            const arc = proto.arc;
            proto.arc = function (x, y, radius, ...args) {
                lastArc.set(this, { x, y, radius });
                return arc.call(this, x, y, radius, ...args);
            };
            proto.fillText = function (text, ...args) {
                const legend = /^(速度 v（m\/s，实线）|分力 F（N，点划线）)/.exec(text);
                if (legend) window.w15CanvasText.add(legend[0]);
                if (text === 'v' || text === 'mg') window.w15VectorDashes[text] = lastDash.get(this);
                if (text === '1kg') pendulumBob.set(this, lastArc.get(this));
                const bob = pendulumBob.get(this);
                if (bob && /^t = \d+\.\d{3} s$/.test(text)) {
                    const { a, d } = this.getTransform();
                    const canvas = this.canvas.getBoundingClientRect();
                    const stage = this.canvas.closest('.stage-viewport').getBoundingClientRect();
                    const height = this.canvas.height / d;
                    const visibleHeight = Math.min(height, ((stage.bottom - canvas.top) / canvas.height) * height);
                    window.w15Bob = {
                        ...bob,
                        time: Number(text.slice(4, -2)),
                        width: this.canvas.width / a,
                        height,
                        visibleHeight
                    };
                }
                return fillText.call(this, text, ...args);
            };
            proto.stroke = function (...args) {
                lastDash.set(this, this.getLineDash().join(','));
                return stroke.apply(this, args);
            };
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await openGalleryChoice(page, '打开单摆仿真');
        await page.getByRole('button', { name: /3D 器材/ }).click();
        const hud = page.getByRole('group', { name: '3D 单摆读数' });
        const bar = page.locator('.playback-controls input[type=range]');
        const graphic = page.locator('.stage-viewport canvas');
        const data = page.getByRole('button', { name: '数据/图像', exact: true });
        const time = '0.731';
        const digest = async () => [await bar.inputValue(), await hud.innerText()];
        const screenshotDir = process.env.W15_SCREENSHOT_DIR;
        const checkBob = async (t, nearBottom = false) => {
            await bar.fill(t);
            await page.waitForFunction(t => window.w15Bob?.time === Number(t), t);
            const bob = await page.evaluate(() => window.w15Bob);
            const bottomMargin = bob.visibleHeight - bob.y - bob.radius;
            console.log('W15 2D 摆球边界', JSON.stringify({ ...bob, bottomMargin }));
            assert.equal(bob.radius, 20, '默认质量的摆球未被观测到');
            assert.equal(await bar.inputValue(), t);
            if (nearBottom) assert.ok(Math.abs(bob.x - bob.width / 2) < 6, '回归样本不在最低点附近');
            assert.ok(
                bob.x - bob.radius >= 0 &&
                    bob.x + bob.radius <= bob.width &&
                    bob.y - bob.radius >= 0 &&
                    bottomMargin >= 7.5,
                '2D 摆球超出安全区：' + JSON.stringify(bob)
            );
        };
        for (const [theme, length, angle] of [
            ['dark', '0.2', '1'],
            ['light', '5', '80']
        ]) {
            if (theme === 'light') await page.getByRole('button', { name: /浅色/ }).click();
            const inspector = page.getByRole('button', { name: '展开实验面板' });
            if (await inspector.isVisible()) await inspector.click();
            await page.getByRole('button', { name: /参数调试/ }).click();
            for (const [name, value] of [
                [/摆长/, length],
                [/初始摆角/, angle]
            ]) {
                const input = page.getByRole('spinbutton', { name });
                assert.equal(Number(await input.getAttribute(theme === 'dark' ? 'min' : 'max')), Number(value));
                await input.fill(value);
                await input.press('Tab');
                assert.equal(Number(await input.inputValue()), Number(value));
            }
            await page.getByRole('button', { name: '收起实验面板' }).click();
            await bar.fill('0');
            await page.waitForFunction(
                ([length, angle]) => {
                    const text = document.querySelector('[aria-label="3D 单摆读数"]')?.textContent;
                    return text?.includes('摆长 ' + length + ' m') && text.includes('摆角 ' + angle + '°');
                },
                [Number(length).toFixed(2), Number(angle).toFixed(1)]
            );
            await bar.fill(time);
            await page.waitForFunction(angle => {
                const text = document.querySelector('[aria-label="3D 单摆读数"]')?.textContent;
                return text && !text.includes('摆角 ' + angle + '°');
            }, Number(angle).toFixed(1));
            const stable = await digest();
            assert.equal(stable[0], time);
            await page.getByTitle('播放', { exact: true }).waitFor();
            const before = await graphic.screenshot();
            if (screenshotDir) await page.screenshot({ path: screenshotDir + '/' + theme + '-before.png' });
            const box = await graphic.boundingBox();
            assert.ok(box);
            const x = Math.round(box.x + box.width * 0.3);
            const y = Math.round(box.y + box.height * 0.44);
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 60, y + 25, { steps: 5 });
            await page.mouse.up();
            await page.mouse.move(0, 0);
            const after = await graphic.screenshot();
            assert.ok(!before.equals(after), '暂停环视未改变舞台图像');
            assert.deepEqual(await digest(), stable, '暂停环视改变了游标或读数');
            const rect = await hud.boundingBox();
            const stage = await page.locator('.stage-viewport').boundingBox();
            assert.ok(
                rect && stage && rect.y >= stage.y + stage.height - 0.1,
                `暂停环视后读数卡盖住舞台：${JSON.stringify({ rect, stage })}`
            );
            assert.ok(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 720 && rect.y + rect.height <= 450);
            await data.click();
            const graph = page.getByLabel('单摆同帧数值');
            await graph.waitFor();
            const actual = (await graph.innerText()).match(/θ\s*=\s*(-?\d+\.\d{2})°.*v\s*=\s*(\d+\.\d{2})\s*m\/s/s);
            const expected = stable[1].match(
                /摆长\s+(\d+\.\d{2})\s*m.*摆角\s+(-?\d+\.\d)°.*速度\s+(\d+\.\d{2})\s*m\/s/s
            );
            assert.ok(actual && expected, JSON.stringify({ stable, graph: await graph.innerText() }));
            assert.equal(Number(expected[1]), Number(length));
            assert.ok(Math.abs(Number(actual[1]) - Number(expected[2])) <= 0.05501);
            assert.equal(Number(actual[2]), Number(expected[3]));
            assert.equal(await page.getByRole('slider', { name: '曲线时间' }).inputValue(), time);
            if (screenshotDir) await page.screenshot({ path: screenshotDir + '/' + theme + '-after.png' });
            console.log(
                'W15 极值/暂停环视',
                JSON.stringify({ theme, length, angle, time, hud: expected.slice(1), chart: actual.slice(1), rect })
            );
            await page.getByRole('button', { name: '收起数据抽屉' }).click();
            await page.evaluate(() => {
                window.w15Bob = null;
            });
            await page.getByRole('button', { name: /2D 板书/ }).click();
            await checkBob(time);
            if (theme === 'dark') {
                await page.getByRole('button', { name: /3D 器材/ }).click();
            } else {
                // 已核对该极值预设的实测周期约 5.105 s；四分之一周期近最低点。
                await checkBob('1.276', true);
                await checkBob(time);
            }
        }
        await page.addStyleTag({ content: '.app { filter: grayscale(1); }' });
        await page.waitForFunction(() => {
            const texts = window.w15CanvasText;
            const dashes = window.w15VectorDashes;
            return (
                texts.has('速度 v（m/s，实线）') &&
                texts.has('分力 F（N，点划线）') &&
                dashes.v === '' &&
                dashes.mg === '8,3,1,3'
            );
        });
        const semantics = await page.evaluate(() => ({
            filter: window.getComputedStyle(document.querySelector('.app')).filter,
            legends: [...window.w15CanvasText],
            dashes: window.w15VectorDashes
        }));
        assert.equal(semantics.filter, 'grayscale(1)');
        if (screenshotDir) await page.screenshot({ path: screenshotDir + '/light-2d-grayscale.png' });
        console.log('W15 灰阶板书', JSON.stringify(semantics));
        assert.deepEqual(errors, [], 'W15 极值存在未捕获异常');
    } finally {
        await page.close();
    }
}
/** The live long pendulum must not be clipped by the portrait data drawer. */
async function runLivePendulumPortrait(browser) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(12000);
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: '实验目录', exact: true }).click();
        await page.getByLabel('搜索实验').fill('单摆');
        await page.locator('.directory-scene').filter({ hasText: '单摆 (简谐运动)' }).click();
        await page.getByRole('button', { name: /3D 器材/ }).click();
        const inspector = page.getByRole('button', { name: '展开实验面板' });
        if (await inspector.isVisible()) await inspector.click();
        await page.getByRole('button', { name: /参数调试/ }).click();
        for (const [name, value] of [
            [/摆长/, '5'],
            [/初始摆角/, '80']
        ]) {
            const input = page.getByRole('spinbutton', { name });
            await input.fill(value);
            await input.press('Tab');
            assert.equal(Number(await input.inputValue()), Number(value));
        }
        await page.getByRole('button', { name: '收起实验面板' }).click();
        const hud = page.getByRole('group', { name: '3D 单摆读数' });
        const bar = page.locator('.playback-controls input[type=range]');
        await bar.fill('0');
        await page.waitForFunction(() => {
            const text = document.querySelector('[aria-label="3D 单摆读数"]')?.textContent;
            return text?.includes('摆长 5.00 m') && text.includes('摆角 80.0°');
        });
        await bar.fill('0.731');
        await page.waitForFunction(() =>
            document.querySelector('[aria-label="3D 单摆读数"]')?.textContent?.includes('摆角 51.1°')
        );
        await page.getByTitle('播放', { exact: true }).waitFor();
        const stable = await hud.innerText();
        assert.match(stable, /速度 6\.67 m\/s/);
        const checkLayout = async (label, chart) => {
            const graph = page.getByLabel('单摆同帧数值');
            if (chart) await graph.waitFor();
            const sample = await page.evaluate(() => {
                const rect = selector => document.querySelector(selector)?.getBoundingClientRect().toJSON();
                return {
                    viewport: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
                    stage: rect('.stage-viewport'),
                    canvas: rect('.stage-viewport canvas'),
                    hud: rect('[aria-label="3D 单摆读数"]'),
                    bob: rect('.pendulum-stage-anchor circle'),
                    dock: rect('.pendulum-readout-dock'),
                    controls: ['.stage-toolbar', '.view-preset-bar', '.playback-controls'].map(rect)
                };
            });
            const contains = (outer, inner) =>
                inner &&
                inner.width > 0 &&
                inner.height > 0 &&
                inner.left >= outer.left &&
                inner.right <= outer.right &&
                inner.top >= outer.top &&
                inner.bottom <= outer.bottom;
            const overlaps = (a, b) =>
                Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
                Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
            const { stage, canvas, hud: panel, bob, dock, controls } = sample;
            console.log('W15 竖屏长摆', JSON.stringify({ label, ...sample }));
            assert.deepEqual(sample.viewport, [390, 844, 2]);
            assert.ok(contains(stage, canvas), '画布被竖屏舞台裁切');
            assert.ok(contains(stage, bob), '摆球锚点超出舞台');
            assert.ok(contains(chart ? dock : stage, panel), '读数超出相应容器');
            if (chart) assert.ok(!overlaps(stage, panel), '读数卡盖住舞台');
            assert.ok(!overlaps(panel, bob), '读数遮挡摆球锚点');
            assert.ok(controls.every(rect => rect && !overlaps(rect, panel) && !overlaps(rect, bob)));
            assert.equal(await bar.inputValue(), '0.731');
            assert.equal(await hud.innerText(), stable);
            if (chart) {
                const cursor = page.getByRole('slider', { name: '曲线时间' });
                await cursor.scrollIntoViewIfNeeded();
                assert.equal(await cursor.inputValue(), '0.731');
                assert.match(await graph.innerText(), /θ = 51\.15° · v = 6\.67 m\/s/);
            }
        };
        const data = page.getByRole('button', { name: '数据/图像', exact: true });
        const close = page.getByRole('button', { name: '收起数据抽屉' });
        await checkLayout('默认/关', false);
        await data.click();
        await checkLayout('默认/开', true);
        await close.click();
        const canvas = page.locator('.stage-viewport canvas');
        const before = await canvas.screenshot();
        const box = await canvas.boundingBox();
        assert.ok(box);
        const x = box.x + box.width * 0.3;
        const y = box.y + box.height * 0.42;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 45, y + 20, { steps: 6 });
        await page.mouse.up();
        await page.mouse.move(0, 0);
        assert.ok(!before.equals(await canvas.screenshot()), '暂停环视未重绘');
        await checkLayout('环视/关', false);
        await data.click();
        await checkLayout('环视/开', true);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

/** touch-enabled Chromium only; explicit range values keep the CSV check reproducible. */
async function runRecordedPendulumTouch(browser) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true
    });
    page.setDefaultTimeout(12000);
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        assert.deepEqual(
            await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]),
            [390, 844, 2]
        );
        await page.getByRole('button', { name: '实验目录', exact: true }).tap();
        await page.getByLabel('搜索实验').fill('单摆');
        await page.locator('.directory-scene').filter({ hasText: '单摆 (简谐运动)' }).tap();
        await page.getByRole('button', { name: /3D 器材/ }).tap();

        const bar = page.locator('.playback-controls input[type=range]');
        const enter = page.getByRole('button', { name: '独立 CSV 演示' });
        const source = page.getByLabel('当前合成数据源');
        const hud = page.getByRole('group', { name: '3D 单摆读数' });
        const graph = page.getByLabel('单摆同帧数值');
        const cursor = page.getByRole('slider', { name: '曲线时间' });
        const gap = page.getByText('此时刻无观测数据', { exact: true });

        await hud.waitFor();
        await bar.fill('0.5');
        await enter.tap();
        await source.waitFor();
        assert.match(await source.textContent(), /非实测/);
        await page.getByRole('button', { name: '数据/图像', exact: true }).tap();
        const results = [];
        for (const [time, value] of [
            ['0.9', /θ = -8\.15° · v = 0\.15 m\/s/],
            ['1.2', /θ = — · v = —/],
            ['1.5', /θ = -0\.13° · v = 0\.47 m\/s/],
            ['1.2', /θ = — · v = —/],
            ['0.9', /θ = -8\.15° · v = 0\.15 m\/s/]
        ]) {
            await cursor.fill(time);
            const missing = time === '1.2';
            await gap.waitFor({ state: missing ? 'visible' : 'hidden' });
            await hud.waitFor({ state: missing ? 'hidden' : 'visible' });
            await page.waitForFunction(expected => {
                const arrow = document.querySelector('.pendulum-stage-velocity');
                return Boolean(arrow) && arrow.hasAttribute('d') === expected;
            }, !missing);
            assert.equal(await bar.inputValue(), time);
            const reading = await graph.textContent();
            assert.match(reading, value);
            results.push({ time, reading, hudVisible: !missing, velocityArrow: !missing });
        }

        const curve = page.locator('.graph-panel path.recharts-line-curve');
        await curve.waitFor();
        assert.equal((String(await curve.getAttribute('d')).match(/M/g) || []).length, 2, 'CSV 缺段不应连线');
        await page.getByRole('button', { name: '退出 CSV 演示' }).tap();
        await source.waitFor({ state: 'hidden' });
        assert.equal(await bar.inputValue(), '0.5');
        assert.deepEqual(errors, [], '触控窄视口存在未捕获异常');
        console.log('390×844 触控仿真：正反向 CSV 缺测、图表断线及恢复求解器', JSON.stringify(results));
    } finally {
        await page.close();
    }
}

async function runPhotoelectricTouch(browser) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true
    });
    page.setDefaultTimeout(12000);
    try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
            // The rig displays these readings as CanvasTexture sprites, not DOM text.
            const fillText = CanvasRenderingContext2D.prototype.fillText;
            window.photoelectricReadings = {};
            CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
                const result = fillText.call(this, text, ...args);
                if (typeof text !== 'string') return result;
                if (text.startsWith('入射光 ν =')) window.photoelectricReadings.incident = text;
                if (text.startsWith('W₀ =') && text.includes('U_c =')) window.photoelectricReadings.threshold = text;
                if (text.startsWith('ν > ν₀：') || text.startsWith('ν < ν₀：'))
                    window.photoelectricReadings.emission = text;
                return result;
            };
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        assert.deepEqual(
            await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]),
            [390, 844, 2]
        );
        await page.getByRole('button', { name: '实验目录', exact: true }).tap();
        await page.getByLabel('搜索实验').fill('光电效应');
        await page.locator('.directory-scene').filter({ hasText: '光电效应 (爱因斯坦方程)' }).tap();
        await page.getByRole('button', { name: /3D 器材/ }).tap();

        const bar = page.locator('.playback-controls input[type=range]');
        const guide = page.getByRole('region', { name: '光电管部件导览' });
        const cathode = guide.getByRole('button', { name: '阴极 K' });
        const anode = guide.getByRole('button', { name: '阳极 A' });
        const explanation = guide.getByRole('status');
        await guide.waitFor();
        await page.waitForFunction(() => window.photoelectricReadings.incident?.includes('700 THz'));
        await bar.fill('1');
        await page.waitForFunction(
            () =>
                window.photoelectricReadings.incident?.includes('900 THz') &&
                window.photoelectricReadings.threshold?.includes('U_c = 1.42 V')
        );

        const read = () => page.evaluate(() => window.photoelectricReadings);
        const baseline = await read();
        assert.match(baseline.threshold, /极限频率 ν₀ = 556 THz/);
        assert.match(baseline.emission, /光电子逸出/);
        const steps = [];
        for (const [button, pressed, text] of [
            [cathode, ['true', 'false'], /阴极受光.*极限频率：556\.1 THz/],
            [anode, ['false', 'true'], /阳极收集已逸出的电子.*反向电压/],
            [anode, ['false', 'false'], null]
        ]) {
            await button.tap();
            assert.deepEqual(
                [await cathode.getAttribute('aria-pressed'), await anode.getAttribute('aria-pressed')],
                pressed
            );
            if (text) {
                await explanation.waitFor();
                const content = await explanation.textContent();
                assert.match(content, text);
                assert.match(content, /示意位移，不影响物理计算/);
            } else {
                await explanation.waitFor({ state: 'hidden' });
            }

            // Observe across the glass transition, not just before the next animation frame.
            await page.waitForTimeout(350);
            assert.equal(Number(await bar.inputValue()), 1, '触控导览不得推进扫频游标');
            assert.deepEqual(await read(), baseline, '触控导览不得改变标牌读数或逸出状态');
            const box = await guide.boundingBox();
            assert.ok(
                box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844,
                `窄屏导览超出视口：${JSON.stringify(box)}`
            );
            const playback = await page.locator('.playback-controls').boundingBox();
            assert.ok(playback, '缺少播放控制条');
            assert.ok(
                box.x + box.width <= playback.x ||
                    playback.x + playback.width <= box.x ||
                    box.y + box.height <= playback.y ||
                    playback.y + playback.height <= box.y,
                '窄屏导览与播放控制条重叠'
            );
            steps.push({ pressed, box });
        }
        assert.deepEqual(errors, [], '光电触控存在未捕获异常');
        console.log('390×844 触控仿真：光电管 K → A → 清除，1 s 游标与标牌不变', JSON.stringify({ baseline, steps }));
    } finally {
        await page.close();
    }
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
        const recordedRequests = [];
        page.on('request', request => {
            if (RECORDED_CHUNK.test(request.url())) recordedRequests.push(request.url());
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        const bar = page.locator('.playback-controls input[type=range]');
        await runProjectile(page, bar);
        await runCollision(page, bar);
        await runPendulum(page, bar, recordedRequests);
        assert.deepEqual(errors, [], '浏览器存在未捕获异常');
        await page.close();
        await runGalleryLoadFailure(browser);
        await runPendulumZoom(browser);
        await runCameraResetCompact(browser);
        await runPendulumVisualLimits(browser);
        await runLivePendulumPortrait(browser);
        await runRecordedPendulumTouch(browser);
        await runPhotoelectricTouch(browser);
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
