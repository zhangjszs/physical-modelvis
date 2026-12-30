#!/usr/bin/env node
/*
 * 切场 GL 资源回归（WP08 R3）
 *
 * 背景：WP08 的 300 次快速切场（每次间隔 60 ms）观察到 live texture 13→77、
 * FBO 42→174 单调增长。本脚本把「快速切场」与「人类节奏切场」分开测，用同一套
 * 驱动层计数口径（createX − deleteX）回答两个问题：
 *   1. 增长是否只出现在极快切场（场景挂载被打断）——即瞬时竞争，而非稳态泄漏；
 *   2. 稳态（每次停留 GL_DWELL_MS）下 300 次切场后资源是否回到同一水位。
 *
 * 判定（失败即 exit 1）：
 *   - 上下文：全程必须 contexts=1、contextsLost=0（#81 后共享上下文，切场不该重建）；
 *   - 稳态增长：预热后 300 次切场，live texture 与 live FBO 的增量必须 ≤ 阈值
 *     （默认 6 / 6）。阈值依据写进报告：预热后仍在活动场景上保留一份阴影图与
 *     一个透射渲染目标是**合法常驻**，来回切场景时该常驻项会随最后停留的场景
 *     变化，故阈值给到 6 而不是 0；
 *   - JS 堆：GC 后增量 ≤ 8 MB；
 *   - 切场就绪：0 次失败。
 *
 * 运行：
 *   npm run build:viz
 *   npx vite preview --port 4321 --strictPort --host 127.0.0.1 &
 *   GL_BASE=http://127.0.0.1:4321/ node scripts/verify-gl-resources.cjs
 *
 * 环境变量：GL_BASE、GL_SWITCHES(300)、GL_DWELL_MS(1200)、GL_WARMUP(24)、
 *          GL_MAX_TEX_GROWTH(6)、GL_MAX_FBO_GROWTH(6)、GL_HEAP_BUDGET_MB(8)、
 *          GL_OUT(gl-resources.json)、BROWSER_EXECUTABLE / SMOKE_BROWSER_CHANNEL。
 */
/* global window, WebGLRenderingContext, WebGL2RenderingContext, HTMLCanvasElement */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.GL_BASE || 'http://127.0.0.1:4321/';
const SWITCHES = Number(process.env.GL_SWITCHES || 300);
const DWELL_MS = Number(process.env.GL_DWELL_MS || 1200);
const WARMUP = Number(process.env.GL_WARMUP || 24);
const MAX_TEX = Number(process.env.GL_MAX_TEX_GROWTH || 6);
const MAX_FBO = Number(process.env.GL_MAX_FBO_GROWTH || 6);
const HEAP_BUDGET_MB = Number(process.env.GL_HEAP_BUDGET_MB || 8);
const OUT = process.env.GL_OUT || 'gl-resources.json';
const SWITCH_BUDGET_MS = Number(process.env.GL_SWITCH_BUDGET_MS || 20000);
/** 只切名字含该子串的场景（定位单场景泄漏用） */
const ONLY = process.env.GL_ONLY || '';

/** 页面侧插桩：驱动层 create/delete 计数（与 WP08 报告同口径）。 */
function initProbe() {
    const counters = {
        contexts: 0,
        contextsLost: 0,
        buffers: 0,
        textures: 0,
        programs: 0,
        vertexArrays: 0,
        framebuffers: 0,
        draws: 0
    };
    window.__glr = { counters, gl: {} };
    const wrap = (proto, name, onCall) => {
        if (!proto || typeof proto[name] !== 'function') return;
        const native = proto[name];
        proto[name] = function (...args) {
            onCall();
            return native.apply(this, args);
        };
    };
    for (const proto of [
        window.WebGLRenderingContext ? WebGLRenderingContext.prototype : null,
        window.WebGL2RenderingContext ? WebGL2RenderingContext.prototype : null
    ]) {
        if (!proto) continue;
        for (const [suffix, key] of [
            ['Buffer', 'buffers'],
            ['Texture', 'textures'],
            ['Program', 'programs'],
            ['VertexArray', 'vertexArrays'],
            ['Framebuffer', 'framebuffers']
        ]) {
            wrap(proto, 'create' + suffix, () => (counters[key] += 1));
            wrap(proto, 'delete' + suffix, () => (counters[key] = Math.max(0, counters[key] - 1)));
        }
        for (const draw of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
            wrap(proto, draw, () => (counters.draws += 1));
        }
    }
    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const ctx = nativeGetContext.call(this, type, ...rest);
        if (ctx && (type === 'webgl2' || type === 'webgl') && !this.__glrCounted) {
            this.__glrCounted = true;
            counters.contexts += 1;
            try {
                const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
                window.__glr.gl = {
                    renderer: dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
                    vendor: dbg ? ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
                    version: ctx.getParameter(ctx.VERSION)
                };
            } catch {
                /* 拿不到渲染器信息不影响计数 */
            }
            this.addEventListener('webglcontextlost', () => (counters.contextsLost += 1), { once: true });
        }
        return ctx;
    };
}

async function expandDetails(page) {
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => (d.open = true)));
}

async function clickScene(page, name) {
    return page.$$eval(
        '.directory-scene',
        (els, target) => {
            const el = [...els].find(e => (e.querySelector('span')?.textContent || '').trim() === target);
            if (!el) return false;
            el.click();
            return true;
        },
        name
    );
}

async function switchTo(page, name) {
    const startedAt = Date.now();
    await expandDetails(page);
    const clicked = await clickScene(page, name);
    let ready = false;
    if (clicked) {
        try {
            await page.waitForFunction(
                target => {
                    const el = document.querySelector('.directory-scene.active span');
                    return el ? el.textContent.trim() === target : false;
                },
                name,
                { timeout: SWITCH_BUDGET_MS, polling: 100 }
            );
            await page.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res))));
            ready = true;
        } catch {
            ready = false;
        }
    }
    return { clicked, ready, elapsed: Date.now() - startedAt };
}

const counters = page => page.evaluate(() => ({ ...window.__glr.counters }));

async function main() {
    assert.ok(SWITCHES > 0, 'GL_SWITCHES 必须为正 —— 0 次切场没有断言');
    assert.ok(DWELL_MS > 0, 'GL_DWELL_MS 必须为正 —— 0 停留测到的是被打断的挂载');
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.addInitScript(initProbe);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    const heapMB = async () => {
        const { metrics } = await cdp.send('Performance.getMetrics');
        const metric = metrics.find(m => m.name === 'JSHeapUsedSize');
        return metric ? +(metric.value / 1048576).toFixed(2) : null;
    };
    const collectGarbage = () => cdp.send('HeapProfiler.collectGarbage');

    const report = {
        base: BASE,
        switches: SWITCHES,
        dwellMs: DWELL_MS,
        warmup: WARMUP,
        thresholds: { maxTextureGrowth: MAX_TEX, maxFboGrowth: MAX_FBO, heapBudgetMB: HEAP_BUDGET_MB },
        curve: [],
        errors: [],
        ok: true
    };
    try {
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.directory-scene', { timeout: 30000 });
        await expandDetails(page);
        const names = await page.$$eval('.directory-scene span:first-child', els => [
            ...new Set(els.map(e => e.textContent.trim()).filter(Boolean))
        ]);
        const filtered = ONLY ? names.filter(name => name.includes(ONLY)) : names;
        assert.ok(filtered.length > 0, `教材目录里没有匹配 GL_ONLY=${ONLY} 的场景`);
        report.sceneCount = filtered.length;
        report.only = ONLY || null;

        // 暖场：把 rig chunk / 场景配置拉起来，之后的增量才归因于切场本身
        for (const name of filtered.slice(0, WARMUP)) {
            await switchTo(page, name);
            await page.waitForTimeout(120);
        }
        await collectGarbage();
        const baseline = { counts: await counters(page), heap: await heapMB() };
        report.baseline = baseline;

        for (let i = 0; i < SWITCHES; i++) {
            const name = filtered[i % filtered.length];
            const result = await switchTo(page, name);
            if (!result.clicked) report.errors.push(`#${i + 1} 目录里找不到 ${name}`);
            if (!result.ready) report.errors.push(`#${i + 1} ${name} 未在预算内就绪`);
            await page.waitForTimeout(DWELL_MS);
            if ((i + 1) % 10 === 0) {
                const counts = await counters(page);
                report.curve.push({
                    switches: i + 1,
                    textures: counts.textures,
                    framebuffers: counts.framebuffers,
                    buffers: counts.buffers,
                    programs: counts.programs,
                    vertexArrays: counts.vertexArrays
                });
                console.log(
                    `[switch] ${i + 1}/${SWITCHES} tex=${counts.textures} fbo=${counts.framebuffers} buf=${counts.buffers} prog=${counts.programs} vao=${counts.vertexArrays}`
                );
            }
        }
        await collectGarbage();
        const final = { counts: await counters(page), heap: await heapMB() };
        report.final = final;
        report.growth = {
            textures: final.counts.textures - baseline.counts.textures,
            framebuffers: final.counts.framebuffers - baseline.counts.framebuffers,
            buffers: final.counts.buffers - baseline.counts.buffers,
            programs: final.counts.programs - baseline.counts.programs,
            vertexArrays: final.counts.vertexArrays - baseline.counts.vertexArrays,
            heapMB: final.heap != null && baseline.heap != null ? +(final.heap - baseline.heap).toFixed(2) : null
        };
        report.gl = await page.evaluate(() => window.__glr.gl);
        report.contexts = final.counts.contexts;
        report.contextsLost = final.counts.contextsLost;

        const peakTex = Math.max(...report.curve.map(c => c.textures), final.counts.textures);
        const peakFbo = Math.max(...report.curve.map(c => c.framebuffers), final.counts.framebuffers);
        report.peaks = { textures: peakTex, framebuffers: peakFbo };

        assert.equal(
            report.errors.length,
            0,
            `切场失败 ${report.errors.length} 次：${report.errors.slice(0, 5).join(' | ')}`
        );
        assert.equal(final.counts.contexts, 1, `上下文被重建 ${final.counts.contexts} 次（应为 1：共享上下文）`);
        assert.equal(final.counts.contextsLost, 0, `上下文丢失 ${final.counts.contextsLost} 次`);
        assert.ok(
            report.growth.textures <= MAX_TEX,
            `预热后 ${SWITCHES} 次切场 texture 增长 ${report.growth.textures} > ${MAX_TEX}（疑似泄漏）`
        );
        assert.ok(
            report.growth.framebuffers <= MAX_FBO,
            `预热后 ${SWITCHES} 次切场 FBO 增长 ${report.growth.framebuffers} > ${MAX_FBO}（疑似泄漏）`
        );
        if (report.growth.heapMB !== null) {
            assert.ok(
                report.growth.heapMB <= HEAP_BUDGET_MB,
                `GC 后 JS 堆增长 ${report.growth.heapMB} MB > ${HEAP_BUDGET_MB} MB`
            );
        }
        console.log(
            `✓ 切场资源回归通过：${SWITCHES} 次（停留 ${DWELL_MS} ms）tex 增长 ${report.growth.textures}，` +
                `FBO 增长 ${report.growth.framebuffers}，堆增长 ${report.growth.heapMB} MB，contexts=1/lost=0`
        );

        // 长时浸泡（GL_MINUTES>0）：连续切场 N 分钟，整段窗口内资源必须持平（真正的平台期，
        // 而不是「跑 300 次刚好没超阈值」）。默认关闭，nightly 用 GL_MINUTES=30。
        const SOAK_MINUTES = Number(process.env.GL_MINUTES || 0);
        if (SOAK_MINUTES > 0) {
            const soakStart = await counters(page);
            const deadline = Date.now() + SOAK_MINUTES * 60000;
            const curve = [];
            let n = 0;
            while (Date.now() < deadline) {
                n += 1;
                const result = await switchTo(page, filtered[(SWITCHES + n) % filtered.length]);
                if (!result.clicked) report.errors.push(`soak#${n} 目录里找不到场景`);
                await page.waitForTimeout(DWELL_MS);
                if (n % 25 === 0) {
                    const counts = await counters(page);
                    curve.push({
                        minute: +((Date.now() - (deadline - SOAK_MINUTES * 60000)) / 60000).toFixed(1),
                        switches: n,
                        textures: counts.textures,
                        framebuffers: counts.framebuffers
                    });
                    console.log(
                        `[soak] ${curve.at(-1).minute} min / ${n} 次 tex=${counts.textures} fbo=${counts.framebuffers}`
                    );
                }
            }
            await collectGarbage();
            const soakEnd = await counters(page);
            report.soak = {
                minutes: SOAK_MINUTES,
                switches: n,
                curve,
                start: { textures: soakStart.textures, framebuffers: soakStart.framebuffers },
                end: { textures: soakEnd.textures, framebuffers: soakEnd.framebuffers },
                growth: {
                    textures: soakEnd.textures - soakStart.textures,
                    framebuffers: soakEnd.framebuffers - soakStart.framebuffers
                }
            };
            assert.ok(
                report.soak.growth.textures <= MAX_TEX,
                `${SOAK_MINUTES} 分钟连续切场（${n} 次）texture 增长 ${report.soak.growth.textures} > ${MAX_TEX}（未进入平台期）`
            );
            assert.ok(
                report.soak.growth.framebuffers <= MAX_FBO,
                `${SOAK_MINUTES} 分钟连续切场（${n} 次）FBO 增长 ${report.soak.growth.framebuffers} > ${MAX_FBO}（未进入平台期）`
            );
            console.log(
                `✓ 浸泡 ${SOAK_MINUTES} 分钟（${n} 次切场）资源持平：tex ${report.soak.growth.textures}，FBO ${report.soak.growth.framebuffers}`
            );
        }
    } catch (error) {
        report.ok = false;
        report.failure = error.message;
        console.error(`✗ 切场资源回归失败：${error.message}`);
        process.exitCode = 1;
    } finally {
        fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
        fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
        await browser.close();
        console.log(`报告：${OUT}`);
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
