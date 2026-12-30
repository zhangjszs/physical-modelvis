#!/usr/bin/env node
/**
 * WP05 3D 实验器材与可靠性实测 (Playwright, 真实 WebGL)
 *
 * 覆盖六件事，全部在**真实 WebGL 上下文**里跑（swiftshader 软件光栅，但走的是真
 * WebGL 管线；自动回退 2D 一律记为失败，并单独用负向用例验证回退本身）：
 *
 *   1. 3D smoke     —— 24 个核心精讲实验逐个切换，确认舞台就绪、WebGL 真在渲染
 *                      （`renderer.info.render.triangles > 0`，不是"有 canvas 就算过"）；
 *   2. 直接操作     —— 用舞台自己的几何投影拿到器材的屏幕位置，真鼠标拖拽，
 *                      断言「参数变了」且「引擎结果重算了」（禁止只改 mesh）；
 *   3. 20 轮上下文回收 —— 两个真实 3D 场景来回切 20 轮，renderer/canvas 必须是同一个，
 *                      GPU 资源计数不得随轮次增长（几何/纹理/着色器程序）；
 *   4. 频繁切场     —— 8 个场景 × 5 轮，每次都要重新出画面（防"切场黑屏"）；
 *   5. 上下文丢失   —— 用 WEBGL_lose_context 真丢上下文，必须出现遮罩，
 *                      restoreContext 后恢复渲染或明确回退 2D；
 *   6. 读数坞       —— 长标牌场景的读数仍在独立区域可读。
 *
 * 运行：先起 dev server（cd visualization && npm run dev），然后
 *   node scripts/verify-wp05-3d.cjs
 * 环境变量：BASE_URL / SMOKE_BROWSER_CHANNEL（缺省用 Playwright 自带 chromium）
 * 退出码：0 = 全部通过；1 = 存在失败
 */
/* global window, MouseEvent, HTMLCanvasElement */
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000/';
const CHANNEL = process.env.SMOKE_BROWSER_CHANNEL ?? '';
const SWIFTSHADER_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const VIEWPORT = { width: 1440, height: 900 };

/** 《高中核心》24 节（与 scripts/capture-core-scenes.mjs 同名口径） */
const CORE_SCENES = [
    '抛体运动 (平抛+斜抛)',
    '自由落体',
    '竖直运动（自由落体/上抛）',
    '斜面运动',
    '碰撞',
    '弹簧振子',
    '匀强电场',
    '匀强磁场',
    '电磁复合场',
    '单摆 (简谐运动)',
    '机械波 (横波/纵波/干涉)',
    'LC 电磁振荡',
    '匀速圆周运动 (向心力)',
    '万有引力与航天 (卫星轨道)',
    '光电效应 (爱因斯坦方程)',
    '气垫导轨测速度',
    '胡克定律 F=kx',
    '牛顿第二定律 F=ma',
    '力的合成 (平行四边形定则)',
    '机械能守恒定律 (动能↔势能)',
    '伽利略斜面理想实验',
    '电阻定律 (R=ρ·L/S)',
    '光的折射定律 (Snell)',
    '理想气体状态方程'
];

const results = [];
function record(group, name, ok, detail = '') {
    results.push({ group, name, ok, detail });
    const mark = ok ? 'PASS' : 'FAIL';
    console.log(`[${mark}] ${group} · ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openScene(page, name) {
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached', timeout: 20000 });
    await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => (e.querySelector('span')?.textContent || '').trim() === target);
        if (!el) throw new Error(`目录里找不到场景: ${target}`);
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, name);
}

/** 目录名 → 场景 id（舞台统计探针按 id 判定，避免同名/别名歧义） */
async function sceneIdByName(page, name) {
    const id = await page.evaluate(target => {
        const scenes = window.__physvisStore?.getState?.().scenes ?? [];
        return scenes.find(scene => scene.name === target)?.id ?? null;
    }, name);
    if (!id) throw new Error(`场景目录里不存在: ${name}`);
    return id;
}

/**
 * 等**目标场景**的 3D 舞台渲染出画面。
 *
 * 只等 `.projectile-3d-stage[data-stage-status="ready"]` 是不够的：舞台组件跨场景常驻，
 * 切场景的瞬间它还是"ready"，`renderer.info` 里读到的仍是上一个场景的统计 —— 那会
 * 把"没换画面"判成通过。这里按 `sceneId` + `mountId` + 三角面数三重确认。
 */
async function waitStage(page, name, timeout = 25000) {
    const id = await sceneIdByName(page, name);
    await page.waitForFunction(
        expected => {
            const stats = window.__physvisStageStats;
            const stage = document.querySelector('.projectile-3d-stage[data-stage-status="ready"]');
            return Boolean(stats && stage && stats.sceneId === expected && stats.triangles > 0);
        },
        id,
        { timeout }
    );
    return page.evaluate(() => {
        const stats = window.__physvisStageStats;
        const canvas = document.querySelector('.projectile-3d-stage canvas');
        return {
            ...stats,
            support: window.__physvisWebGL?.support ?? 'unknown',
            canvasWidth: canvas?.width ?? 0,
            canvasHeight: canvas?.height ?? 0
        };
    });
}

async function main() {
    const browser = await chromium.launch({
        headless: true,
        args: SWIFTSHADER_ARGS,
        ...(CHANNEL ? { channel: CHANNEL } : {})
    });
    const errors = [];
    try {
        const page = await browser.newPage({ viewport: VIEWPORT });
        page.on('pageerror', error => errors.push(`PAGEERROR: ${error.message}`));
        page.on('console', message => {
            if (message.type() === 'error') errors.push(`CONSOLE: ${message.text()}`);
        });
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });

        // —— 0. 真实 WebGL 环境自检（回退 2D 不算 3D 通过）——
        await openScene(page, '抛体运动 (平抛+斜抛)');
        const first = await waitStage(page, '抛体运动 (平抛+斜抛)');
        const realWebGL = /^WebGL/.test(first.support) && first.canvasWidth > 0 && first.triangles > 0;
        record(
            '环境',
            '真实 WebGL 上下文（非 2D 回退）',
            realWebGL,
            `${first.support} · ${first.canvasWidth}×${first.canvasHeight} · ${first.triangles} 三角面`
        );
        if (!realWebGL) throw new Error('当前环境没有真实 WebGL，后续 3D 用例无法判定，直接失败');

        // —— 1. 24 核心场景 3D smoke ——
        for (const name of CORE_SCENES) {
            const before = errors.length;
            await openScene(page, name);
            try {
                const stats = await waitStage(page, name);
                const clean = errors.length === before;
                record(
                    '3D smoke',
                    name,
                    clean && stats.triangles > 0,
                    `${stats.triangles} 三角面 · ${stats.geometries} 几何 · ${stats.textures} 纹理${clean ? '' : ' · 有报错'}`
                );
            } catch (error) {
                record('3D smoke', name, false, error.message);
            }
        }

        // —— 2. 直接操作：拖器材 → 参数变 → 引擎重解 ——
        await openScene(page, '抛体运动 (平抛+斜抛)');
        await waitStage(page, '抛体运动 (平抛+斜抛)');
        const drag = await page.evaluate(() => {
            const targets = window.__physvisDragTargets?.() ?? [];
            const target = targets.find(t => t.param === 'angle' && t.visible);
            if (!target) return null;
            const store = window.__physvisStore.getState();
            return {
                target,
                angle: store.parameters.angle,
                // 以引擎轨迹末点的水平位置作为"落点"：与 angle 同源，angle 变它必变
                range: store.simulationResult?.trajectories?.[0]?.at(-1)?.position?.x ?? null
            };
        });
        if (!drag) {
            record('直接操作', '拖发射筒改发射角', false, '舞台未暴露可拖拽手柄（__physvisDragTargets 为空）');
        } else {
            await page.mouse.move(drag.target.x, drag.target.y);
            const hudText = await page
                .waitForFunction(
                    () => {
                        const hud = document.querySelector('.stage-drag-hud');
                        return hud && !hud.hidden ? hud.textContent : null;
                    },
                    { timeout: 5000 }
                )
                .then(handle => handle.jsonValue())
                .catch(() => null);
            await page.mouse.down();
            await page.mouse.move(drag.target.x + 10, drag.target.y - 55, { steps: 12 });
            await page.mouse.up();
            await page.waitForTimeout(400);
            const after = await page.evaluate(() => {
                const store = window.__physvisStore.getState();
                return {
                    angle: store.parameters.angle,
                    range: store.simulationResult?.trajectories?.[0]?.at(-1)?.position?.x ?? null
                };
            });
            const angleChanged = Math.abs(after.angle - drag.angle) > 0.5;
            const physicsResolved = after.range !== null && after.range !== drag.range;
            record('直接操作', '悬停显示待写入参数值', Boolean(hudText), hudText ? String(hudText) : '未出现拖拽读数');
            record(
                '直接操作',
                '拖发射筒 → angle 参数变化',
                angleChanged,
                `${drag.angle}° → ${Number(after.angle).toFixed(1)}°`
            );
            record(
                '直接操作',
                '参数变化 → 引擎重解（射程变化）',
                physicsResolved,
                `落点 x ${drag.range} → ${after.range}`
            );
        }

        // —— 3. 20 轮上下文回收 ——
        const cycles = 20;
        const samples = [];
        let canvasId = null;
        for (let i = 0; i < cycles; i++) {
            await openScene(page, i % 2 === 0 ? '单摆 (简谐运动)' : '抛体运动 (平抛+斜抛)');
            const stats = await waitStage(page, i % 2 === 0 ? '单摆 (简谐运动)' : '抛体运动 (平抛+斜抛)');
            const id = await page.evaluate(() => {
                const canvas = document.querySelector('.projectile-3d-stage canvas');
                if (!canvas) return null;
                if (!canvas.dataset.wp05Id) canvas.dataset.wp05Id = Math.random().toString(36).slice(2);
                return canvas.dataset.wp05Id;
            });
            if (canvasId === null) canvasId = id;
            samples.push({ id, ...stats });
        }
        const sameCanvas = samples.every(s => s.id === canvasId);
        const geo = samples.map(s => s.geometries);
        const tex = samples.map(s => s.textures);
        const prog = samples.map(s => s.programs);
        /**
         * 稳态判据：交替两个场景各跑 10 轮后，后 10 轮的资源计数不得高于前 4 轮峰值太多。
         * 用「稳态不增长」而不是「绝对值上限」—— 漏一张阴影贴图就会线性累积，
         * 这种增长必须被判失败（基线就漏，WP05 已修）。
         */
        const steady = values => {
            const head = Math.max(...values.slice(0, 4));
            const tail = Math.max(...values.slice(-10));
            return tail <= head + 8;
        };
        record('上下文回收', `${cycles} 轮切换复用同一 canvas（上下文未重建）`, sameCanvas, `canvas id ${canvasId}`);
        console.log('  纹理序列:', tex.join(','));
        console.log('  几何序列:', geo.join(','));
        console.log('  程序序列:', prog.join(','));
        record(
            '上下文回收',
            'GPU 几何资源稳态不增长',
            steady(geo),
            `几何 ${geo[0]} → ${geo.at(-1)}（峰值 ${Math.max(...geo)}）`
        );
        record(
            '上下文回收',
            'GPU 纹理资源稳态不增长（阴影贴图泄漏回归）',
            steady(tex),
            `纹理 ${tex[0]} → ${tex.at(-1)}`
        );
        record('上下文回收', '着色器程序数稳态不增长', steady(prog), `程序 ${prog[0]} → ${prog.at(-1)}`);

        // —— 4. 频繁切场（8 场景 × 5 轮）——
        const fleet = [
            '自由落体',
            '斜面运动',
            '匀强磁场',
            '电磁复合场',
            '光的折射定律 (Snell)',
            '电阻定律 (R=ρ·L/S)',
            '理想气体状态方程',
            '弹簧振子'
        ];
        let fleetFailures = 0;
        for (let round = 0; round < 5; round++) {
            for (const name of fleet) {
                await openScene(page, name);
                try {
                    const stats = await waitStage(page, name);
                    if (stats.triangles <= 0) fleetFailures++;
                } catch {
                    fleetFailures++;
                }
            }
        }
        record(
            '频繁切场',
            `连续 ${fleet.length * 5} 次切换均重新出画面`,
            fleetFailures === 0,
            fleetFailures === 0 ? '无黑屏/无超时' : `${fleetFailures} 次未出画面`
        );

        // —— 5. 上下文丢失 → 恢复 ——
        await openScene(page, '抛体运动 (平抛+斜抛)');
        await waitStage(page, '抛体运动 (平抛+斜抛)');
        const lost = await page.evaluate(() => {
            const canvas = document.querySelector('.projectile-3d-stage canvas');
            const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
            const ext = gl?.getExtension('WEBGL_lose_context');
            if (!ext) return false;
            ext.loseContext();
            window.__wp05Restore = () => ext.restoreContext();
            return true;
        });
        if (!lost) {
            record('上下文', '模拟上下文丢失', false, '浏览器不支持 WEBGL_lose_context');
        } else {
            const overlayShown = await page
                .waitForSelector('.stage-context-lost', { timeout: 5000 })
                .then(() => true)
                .catch(() => false);
            record('上下文', '丢失时出现遮罩（不是静默黑屏）', overlayShown);
            await page.evaluate(() => window.__wp05Restore?.());
            const recovered = await page
                .waitForFunction(
                    () => {
                        const stage = document.querySelector('.projectile-3d-stage');
                        const renderer = window.__physvisRenderer;
                        return (
                            stage?.dataset.stageStatus === 'ready' &&
                            !document.querySelector('.stage-context-lost') &&
                            renderer &&
                            renderer.info.render.triangles > 0
                        );
                    },
                    { timeout: 12000 }
                )
                .then(() => true)
                .catch(() => false);
            const fellBack = await page.evaluate(
                () =>
                    Boolean(document.querySelector('.equipment-error')) ||
                    !document.querySelector('.projectile-3d-stage')
            );
            record(
                '上下文',
                'restoreContext 后恢复渲染',
                recovered,
                recovered ? '恢复 3D 渲染' : fellBack ? '已明确回退 2D（非静默失败）' : '既未恢复也未回退'
            );
        }

        // —— 6. 读数坞（长标牌场景）——
        await openScene(page, '电子衍射');
        await waitStage(page, '电子衍射').catch(() => null);
        const dockText = await page
            .evaluate(() => document.querySelector('.rig-stage-readout')?.textContent?.trim() ?? '')
            .catch(() => '');
        record('读数坞', '长标牌读数在独立区域可读', dockText.length > 0, dockText.slice(0, 40) || '无读数');

        // —— 7. 负向：WebGL 不可用时必须回退 2D（不冒充 3D 通过）——
        const fallbackPage = await browser.newPage({ viewport: VIEWPORT });
        await fallbackPage.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
                if (typeof type === 'string' && type.startsWith('webgl')) return null;
                return original.call(this, type, ...rest);
            };
        });
        await fallbackPage.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await openScene(fallbackPage, '抛体运动 (平抛+斜抛)');
        await fallbackPage.waitForSelector('.stage-viewport', { timeout: 20000 });
        const fallbackState = await fallbackPage
            .waitForFunction(
                () => {
                    const has3D = Boolean(document.querySelector('.projectile-3d-stage'));
                    const alert = document.querySelector('.equipment-error')?.textContent?.trim() ?? '';
                    return !has3D && alert.length > 0 ? { has3D, alert } : null;
                },
                { timeout: 15000 }
            )
            .then(handle => handle.jsonValue())
            .catch(() => null);
        record(
            '降级',
            '无 WebGL 时回退 2D 并给出原因（不冒充 3D 通过）',
            Boolean(fallbackState && !fallbackState.has3D),
            fallbackState ? fallbackState.alert.slice(0, 60) : '未观察到回退'
        );
        await fallbackPage.close();

        // —— 汇总 ——
        const failures = results.filter(r => !r.ok);
        console.log('\n=== WP05 3D 实测汇总 ===');
        console.log(`用例 ${results.length} · 通过 ${results.length - failures.length} · 失败 ${failures.length}`);
        if (errors.length > 0) {
            console.log('\n捕获到的页面错误:');
            for (const error of errors.slice(0, 12)) console.log(`  - ${error}`);
        }
        if (failures.length > 0) {
            console.log('\n失败项:');
            for (const failure of failures) console.log(`  - ${failure.group} · ${failure.name}: ${failure.detail}`);
        }
        process.exitCode = failures.length === 0 ? 0 : 1;
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error('FATAL:', error);
    process.exit(1);
});
