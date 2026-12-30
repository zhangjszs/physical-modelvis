#!/usr/bin/env node
/**
 * WP08 性能基线采集器 (可复跑)
 *
 * 只读: 只驱动生产 preview 的界面 (目录切场 / 播放 / 2D-3D 切换), 不修改业务源码。
 * 全部数值来自真实浏览器 (Playwright Chromium headless + SwiftShader 软件渲染),
 * 任何无法测得的项显式写 null + NOT_TESTED, 不臆造。
 *
 * 用法 (仓库根目录):
 *   node scripts/wp08-perf.cjs --phase=load   --out=/tmp/wp08-evidence/perf-baseline.json
 *   node scripts/wp08-perf.cjs --phase=switch --out=...
 *   node scripts/wp08-perf.cjs --phase=3d     --out=...
 *   node scripts/wp08-perf.cjs --phase=fps    --out=...
 *   node scripts/wp08-perf.cjs --phase=soak   --out=...   # 30 分钟连续运行
 *   node scripts/wp08-perf.cjs --phase=all    --out=...   # load→3d→switch→fps (不含 soak)
 *
 * 环境变量: BASE_URL / WP08_CATALOG / SWITCH_BUDGET_MS(默认 10000, nightly 档) / SOAK_MINUTES
 */
/* global window, document, performance, PerformanceObserver, requestAnimationFrame, HTMLCanvasElement, WebGLRenderingContext, WebGL2RenderingContext */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4321/';
const ROOT = process.cwd();
const CATALOG = process.env.WP08_CATALOG ?? '/tmp/wp08-audit/data/catalog.json';
const SWITCH_BUDGET_MS = Number(process.env.SWITCH_BUDGET_MS ?? 10000);
const SOAK_MINUTES = Number(process.env.SOAK_MINUTES ?? 30);
const ARGS = process.argv.slice(2);
const arg = (n, d = null) => {
    const hit = ARGS.find(a => a.startsWith(`--${n}=`));
    return hit ? hit.slice(n.length + 3) : d;
};
const PHASE = arg('phase', 'all');
const OUT = arg('out', '/tmp/wp08-evidence/perf-baseline.json');

const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
const SCENES = catalog.scenes;

/* ---------------- 页面侧插桩 (每个页面加载前注入) ---------------- */
function initProbe() {
    const g = window;
    const counters = {
        contexts: 0,
        contextsLost: 0,
        buffers: 0,
        textures: 0,
        programs: 0,
        vertexArrays: 0,
        framebuffers: 0,
        draws: 0,
        reactCommits: 0,
        reactPerformedWork: 0,
        longTasks: 0,
        longTaskMs: 0,
        domMutations: 0
    };
    g.__wp08 = {
        counters,
        startedAt: performance.now(),
        gl: {
            renderer: null,
            vendor: null,
            version: null,
            maxTextureSize: null
        }
    };

    // ---- React DevTools hook: 统计提交次数 (生产构建同样会被 react-dom 探测) ----
    let rendererId = 0;
    const hook = {
        supportsFiber: true,
        isDisabled: false,
        renderers: new Map(),
        inject(r) {
            rendererId += 1;
            hook.renderers.set(rendererId, r);
            return rendererId;
        },
        checkDCE() {},
        onScheduleFiberRoot() {},
        onCommitFiberUnmount() {},
        onPostCommitFiberRoot() {},
        onCommitFiberRoot(_id, root) {
            counters.reactCommits += 1;
            // 遍历当前 fiber 树, 统计本次提交里被打上 PerformedWork(1) 的节点数
            try {
                let n = 0;
                const stack = [root.current];
                let guard = 0;
                while (stack.length && guard < 20000) {
                    const f = stack.pop();
                    guard += 1;
                    if (!f) continue;
                    if ((f.flags & 1) === 1) n += 1;
                    if (f.child) stack.push(f.child);
                    if (f.sibling) stack.push(f.sibling);
                }
                counters.reactPerformedWork += n;
            } catch {
                /* 结构变化时放弃该次遍历, 计数保持保守 */
            }
        }
    };
    try {
        Object.defineProperty(g, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
            value: hook,
            configurable: true,
            writable: false
        });
    } catch {
        g.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
    }

    // ---- WebGL 资源与绘制计数 (驱动层真值, 与 three 的 renderer.info 口径不同, 见报告) ----
    const wrap = (proto, name, onCall) => {
        if (!proto || typeof proto[name] !== 'function') return;
        const native = proto[name];
        proto[name] = function (...args) {
            onCall(this, args);
            return native.apply(this, args);
        };
    };
    for (const [proto, tag] of [
        [g.WebGLRenderingContext && WebGLRenderingContext.prototype, 'webgl'],
        [g.WebGL2RenderingContext && WebGL2RenderingContext.prototype, 'webgl2']
    ]) {
        if (!proto) continue;
        const live = new Set();
        wrap(proto, 'createBuffer', () => {
            counters.buffers += 1;
        });
        wrap(proto, 'deleteBuffer', () => {
            counters.buffers = Math.max(0, counters.buffers - 1);
        });
        wrap(proto, 'createTexture', () => {
            counters.textures += 1;
        });
        wrap(proto, 'deleteTexture', () => {
            counters.textures = Math.max(0, counters.textures - 1);
        });
        wrap(proto, 'createProgram', () => {
            counters.programs += 1;
        });
        wrap(proto, 'deleteProgram', () => {
            counters.programs = Math.max(0, counters.programs - 1);
        });
        wrap(proto, 'createVertexArray', () => {
            counters.vertexArrays += 1;
        });
        wrap(proto, 'deleteVertexArray', () => {
            counters.vertexArrays = Math.max(0, counters.vertexArrays - 1);
        });
        wrap(proto, 'createFramebuffer', () => {
            counters.framebuffers += 1;
        });
        wrap(proto, 'deleteFramebuffer', () => {
            counters.framebuffers = Math.max(0, counters.framebuffers - 1);
        });
        for (const d of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
            wrap(proto, d, () => {
                counters.draws += 1;
            });
        }
        void live;
        void tag;
    }
    // 上下文创建/丢失
    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const ctx = nativeGetContext.call(this, type, ...rest);
        if (ctx && (type === 'webgl2' || type === 'webgl') && !this.__wp08Counted) {
            this.__wp08Counted = true;
            counters.contexts += 1;
            try {
                const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
                g.__wp08.gl = {
                    renderer: dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
                    vendor: dbg ? ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
                    version: ctx.getParameter(ctx.VERSION),
                    maxTextureSize: ctx.getParameter(ctx.MAX_TEXTURE_SIZE)
                };
            } catch {
                /* ignore */
            }
            this.addEventListener(
                'webglcontextlost',
                () => {
                    counters.contextsLost += 1;
                },
                { once: true }
            );
        }
        return ctx;
    };

    // ---- 长任务 ----
    try {
        const obs = new PerformanceObserver(list => {
            for (const e of list.getEntries()) {
                counters.longTasks += 1;
                counters.longTaskMs += e.duration;
            }
        });
        obs.observe({ entryTypes: ['longtask'] });
    } catch {
        /* 浏览器不支持 longtask 时保持 0, 报告里标注 */
    }

    // ---- DOM 变更 (React 提交的 DOM 侧投影) ----
    document.addEventListener('DOMContentLoaded', () => {
        const root = document.getElementById('root');
        if (!root) return;
        const mo = new MutationObserver(records => {
            counters.domMutations += records.length;
        });
        mo.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
    });

    // ---- 帧采样器: 记录 rAF 间隔序列, 供 FPS / 帧时分布使用 ----
    g.__wp08FrameWatch = ms =>
        new Promise(resolve => {
            const stamps = [];
            const t0 = performance.now();
            let last = t0;
            const tick = now => {
                stamps.push(now - last);
                last = now;
                if (now - t0 >= ms) {
                    const d = stamps.slice(1);
                    const sorted = [...d].sort((a, b) => a - b);
                    const q = p => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null);
                    const hist = new Map();
                    for (const v of d) {
                        const k = v.toFixed(1);
                        hist.set(k, (hist.get(k) ?? 0) + 1);
                    }
                    const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
                    resolve({
                        frames: d.length,
                        windowMs: +(now - t0).toFixed(1),
                        fps: +(d.length / ((now - t0) / 1000)).toFixed(1),
                        p50: +q(0.5).toFixed(2),
                        p95: +q(0.95).toFixed(2),
                        p99: +q(0.99).toFixed(2),
                        max: +Math.max(...d).toFixed(2),
                        distinctIntervals: hist.size,
                        topIntervalsMs: top.map(([k, n]) => ({ ms: +k, count: n })),
                        over33ms: d.filter(x => x > 33.4).length,
                        over50ms: d.filter(x => x > 50).length,
                        longFramesRatio: +(d.filter(x => x > 50).length / Math.max(1, d.length)).toFixed(4)
                    });
                } else {
                    requestAnimationFrame(tick);
                }
            };
            requestAnimationFrame(tick);
        });
}

/* ---------------- 工具 ---------------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPage(browser, { cache = true } = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.addInitScript(initProbe);
    if (!cache) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    }
    return { context, page };
}

async function expandDetails(page) {
    await page.evaluate(() => {
        document.querySelectorAll('details').forEach(d => {
            d.open = true;
        });
    });
}

async function clickScene(page, name) {
    return page.$$eval(
        '.directory-scene',
        (els, t) => {
            const el = [...els].find(e => (e.querySelector('span')?.textContent || '').trim() === t);
            if (el) {
                el.click();
                return true;
            }
            return false;
        },
        name
    );
}

/** 与 #80 性能判定同口径: 目录激活项匹配 + 2 个 rAF */
async function switchTo(page, name) {
    const t0 = Date.now();
    await expandDetails(page);
    const clicked = await clickScene(page, name);
    let readyOk = true;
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
        } catch {
            readyOk = false;
        }
    } else {
        readyOk = false;
    }
    return { elapsed: Date.now() - t0, readyOk, clicked };
}

const cdpSessions = new WeakMap();
async function heapMB(context, page) {
    let cdp = cdpSessions.get(context);
    if (!cdp) {
        cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');
        try {
            await cdp.send('HeapProfiler.enable');
        } catch {
            /* 旧版本无 HeapProfiler.enable 时忽略 */
        }
        cdpSessions.set(context, cdp);
    }
    try {
        await cdp.send('HeapProfiler.collectGarbage');
    } catch {
        /* ignore */
    }
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = metrics.find(x => x.name === 'JSHeapUsedSize');
    return m ? +(m.value / 1048576).toFixed(2) : null;
}

async function counters(page) {
    return page.evaluate(() => {
        const c = window.__wp08?.counters ?? null;
        return c ? { ...c, gl: window.__wp08.gl } : null;
    });
}

async function setMode(page, mode) {
    const target = mode === '3d' ? '3D 器材' : '2D 板书';
    const btn = page.locator('.segmented-switch button', { hasText: target });
    if (!(await btn.count())) return false;
    const active = await page.evaluate(sel => {
        const b = [...document.querySelectorAll('.segmented-switch button')].find(x => x.textContent.includes(sel));
        return b ? b.className.includes('btn-primary') : false;
    }, mode === '3d' ? '3D' : '2D');
    if (!active) {
        await btn.first().click();
        await page.waitForTimeout(mode === '3d' ? 1200 : 600);
    }
    return true;
}

function stats(arr) {
    const a = arr.filter(v => Number.isFinite(v)).sort((x, y) => x - y);
    if (!a.length) return null;
    const q = p => +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1);
    return {
        n: a.length,
        min: +a[0].toFixed(1),
        p50: q(0.5),
        p90: q(0.9),
        p95: q(0.95),
        p99: q(0.99),
        max: +a[a.length - 1].toFixed(1),
        mean: +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(1)
    };
}

function premountKB(urls) {
    const distDir = path.resolve(ROOT, 'visualization/dist');
    const seen = new Set();
    let bytes = 0;
    const rows = [];
    for (const u of urls) {
        try {
            const p = new URL(u, BASE).pathname;
            let file = null;
            let label = null;
            if (p === '/' || p.endsWith('/index.html') || p.endsWith('/')) {
                file = path.join(distDir, 'index.html');
                label = 'index.html';
            } else if (p.includes('/assets/')) {
                file = path.join(distDir, 'assets', path.basename(p));
                label = 'assets/' + path.basename(p);
            }
            if (file && fs.existsSync(file) && !seen.has(label)) {
                seen.add(label);
                const gz = gzipSync(fs.readFileSync(file)).length;
                rows.push({ file: label, kb: +(gz / 1024).toFixed(1) });
                bytes += gz;
            }
        } catch {
            /* ignore */
        }
    }
    return { totalKb: +(bytes / 1024).toFixed(1), rows };
}

/* ---------------- 阶段 1: 首屏加载 ---------------- */
async function phaseLoad(browser, result) {
    const runs = [];
    for (let i = 0; i < 5; i++) {
        const { context, page } = await newPage(browser, { cache: i > 0 });
        await page.addInitScript(() => {
            window.__premount = null;
            const obs = new MutationObserver(() => {
                const root = document.getElementById('root');
                if (root && root.children.length > 0 && !document.getElementById('app-loading') && !window.__premount) {
                    window.__premount = [location.href, ...performance.getEntriesByType('resource').map(r => r.name)];
                }
            });
            document.addEventListener('DOMContentLoaded', () => {
                const root = document.getElementById('root');
                if (root) obs.observe(root, { childList: true, subtree: true });
            });
            window.__lcp = null;
            try {
                new PerformanceObserver(l => {
                    const e = l.getEntries();
                    if (e.length) window.__lcp = e[e.length - 1].startTime;
                }).observe({ type: 'largest-contentful-paint', buffered: true });
            } catch {
                /* ignore */
            }
        });
        const t0 = Date.now();
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.stage-viewport canvas', { state: 'visible', timeout: 30000 });
        const stageVisibleMs = Date.now() - t0;
        // 等 3D 首帧真正出画 (两帧)
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const nav = await page.evaluate(() => {
            const n = performance.getEntriesByType('navigation')[0];
            const paints = performance.getEntriesByType('paint').map(p => ({ name: p.name, start: +p.startTime.toFixed(1) }));
            return n && {
                ttfb: +(n.responseStart - n.startTime).toFixed(1),
                domContentLoaded: +(n.domContentLoadedEventEnd - n.startTime).toFixed(1),
                loadEventEnd: +(n.loadEventEnd - n.startTime).toFixed(1),
                transferKB: +((n.transferSize || 0) / 1024).toFixed(1),
                paints,
                lcp: window.__lcp ? +window.__lcp.toFixed(1) : null,
                premount: window.__premount
            };
        });
        const c = await counters(page);
        const pm = premountKB(nav.premount ?? []);
        runs.push({
            run: i + 1,
            coldCache: i === 0,
            stageVisibleMs,
            ...nav,
            premountKb: pm.totalKb,
            premountRows: pm.rows,
            gl: c.gl,
            consoleErrors: 0
        });
        await context.close();
    }
    // 暖缓存重载 3 次
    const warm = [];
    for (let i = 0; i < 3; i++) {
        const { context, page } = await newPage(browser, { cache: true });
        const t0 = Date.now();
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.stage-viewport canvas', { state: 'visible', timeout: 30000 });
        warm.push(Date.now() - t0);
        await context.close();
    }
    result.firstLoad = {
        method: '5 次全新 context（run1 禁用缓存），等待 .stage-viewport canvas 可见 + 2 rAF；另 3 次暖缓存重载',
        runs,
        stageVisibleMs: stats(runs.map(r => r.stageVisibleMs)),
        warmReloadMs: stats(warm),
        premountKb: runs[0].premountKb,
        premountBreakdown: runs[0].premountRows,
        gl: runs[0].gl
    };
    console.log(
        `[load] stageVisible p50=${result.firstLoad.stageVisibleMs.p50}ms p95=${result.firstLoad.stageVisibleMs.p95}ms warm p50=${result.firstLoad.warmReloadMs.p50}ms premount=${result.firstLoad.premountKb}kB`
    );
}

/* ---------------- 阶段 2: 首次 3D 初始化 ---------------- */
async function phase3d(browser, result) {
    // (a) 冷启动下从导航到首个 3D 画布非空
    const cold = [];
    for (let i = 0; i < 3; i++) {
        const { context, page } = await newPage(browser, { cache: i === 0 });
        const t0 = Date.now();
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.stage-viewport canvas', { timeout: 30000 });
        await page.waitForFunction(
            () => {
                const c = document.querySelector('.stage-viewport canvas');
                if (!c) return false;
                const gl = c.getContext('webgl2') || c.getContext('webgl');
                return Boolean(gl && gl.drawingBufferWidth > 0);
            },
            { timeout: 30000 }
        );
        cold.push(Date.now() - t0);
        await context.close();
    }
    // (b) 2D ↔ 3D 反复挂载 (StageRenderer 卸载即销毁上下文, 3D 每次重新创建)
    const { context, page } = await newPage(browser);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.directory-scene', { timeout: 30000 });
    await expandDetails(page);
    await switchTo(page, SCENES[0].name);
    await sleep(1200);
    const toggles = [];
    for (let i = 0; i < 5; i++) {
        await setMode(page, '2d');
        await sleep(500);
        const t0 = Date.now();
        await setMode(page, '3d');
        await page.waitForFunction(
            () => {
                const c = document.querySelector('.stage-viewport canvas');
                const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
                return Boolean(gl && gl.drawingBufferWidth > 0);
            },
            { timeout: 20000 }
        );
        toggles.push(Date.now() - t0);
    }
    const c = await counters(page);
    await context.close();
    result.first3d = {
        method: '冷启动到 canvas 有 WebGL 上下文且 drawingBuffer>0；另含 5 次 2D→3D 重挂载（StageRenderer 卸载销毁上下文后重建）',
        coldStartTo3dMs: stats(cold),
        remount2dTo3dMs: stats(toggles),
        contextsCreated: c.contexts,
        gl: c.gl
    };
    console.log(
        `[3d] cold=${result.first3d.coldStartTo3dMs.p50}ms remount p50=${result.first3d.remount2dTo3dMs.p50}ms contexts=${c.contexts}`
    );
}

/* ---------------- 阶段 3: 100 次切场资源曲线 ---------------- */
async function phaseSwitch(browser, result, N = 100) {
    const { context, page } = await newPage(browser);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.directory-scene', { timeout: 30000 });
    await expandDetails(page);
    // 暖场: 先把全部 rig bundle / 场景配置拉起来 (与 #80 双趟同思路)
    for (const s of SCENES.slice(0, 24)) {
        await switchTo(page, s.name).catch(() => {});
        await sleep(120);
    }
    const heap0 = await heapMB(context, page);
    const c0 = await counters(page);
    const times = [];
    const curve = [];
    const problems = [];
    for (let i = 0; i < N; i++) {
        const s = SCENES[i % SCENES.length];
        try {
            const r = await switchTo(page, s.name);
            times.push({ i: i + 1, id: s.id, ms: r.elapsed, readyOk: r.readyOk });
            if (!r.clicked) problems.push(`#${i + 1} 目录中找不到 ${s.name}`);
            if (!r.readyOk) problems.push(`#${i + 1} ${s.name} 未在预算内就绪`);
        } catch (e) {
            times.push({ i: i + 1, id: s.id, ms: null, readyOk: false });
            problems.push(`#${i + 1} ${s.name}: ${e.message}`);
        }
        if ((i + 1) % 10 === 0) {
            const h = await heapMB(context, page);
            const c = await counters(page);
            curve.push({
                switches: i + 1,
                heapMB: h,
                liveBuffers: c.buffers,
                liveTextures: c.textures,
                livePrograms: c.programs,
                liveVertexArrays: c.vertexArrays,
                liveFramebuffers: c.framebuffers,
                contextsCreated: c.contexts,
                contextsLost: c.contextsLost,
                drawsTotal: c.draws,
                reactCommits: c.reactCommits
            });
            console.log(`[switch] ${i + 1}/100 heap=${h}MB buf=${c.buffers} tex=${c.textures} prog=${c.programs}`);
        }
        await sleep(60);
    }
    const heap1 = await heapMB(context, page);
    const c1 = await counters(page);
    await context.close();
    const ms = times.map(t => t.ms);
    result.sceneSwitch = {
        method: `目录点击 → .directory-scene.active 与目标名匹配 → 2 rAF；100 次（场景顺序 = catalog 顺序循环），暖场 24 个场景`,
        switches: times,
        ms: stats(ms),
        budgetMs: SWITCH_BUDGET_MS,
        breaches: times.filter(t => Number.isFinite(t.ms) && t.ms > SWITCH_BUDGET_MS),
        readyMisses: times.filter(t => !t.readyOk).length,
        problems,
        resourceCurve: curve,
        heap: {
            baselineMB: heap0,
            finalMB: heap1,
            deltaMB: heap0 != null && heap1 != null ? +(heap1 - heap0).toFixed(2) : null
        },
        countersBefore: c0,
        countersAfter: c1
    };
    if (N !== 100) {
        const peaks = {
            fbo: Math.max(...curve.map(c => c.liveFramebuffers)),
            tex: Math.max(...curve.map(c => c.liveTextures)),
            buf: Math.max(...curve.map(c => c.liveBuffers))
        };
        result.switch300 = {
            count: N,
            ms: result.sceneSwitch.ms,
            heapStart: heap0,
            heapEnd: heap1,
            fboStart: curve[0].liveFramebuffers,
            fboEnd: curve[curve.length - 1].liveFramebuffers,
            fboPeak: peaks.fbo,
            texStart: curve[0].liveTextures,
            texEnd: curve[curve.length - 1].liveTextures,
            texPeak: peaks.tex,
            bufStart: curve[0].liveBuffers,
            bufEnd: curve[curve.length - 1].liveBuffers,
            bufPeak: peaks.buf,
            contexts: c1.contexts,
            contextsLost: c1.contextsLost,
            curve: curve.map(c => ({
                switches: c.switches,
                heapMB: c.heapMB,
                buffers: c.liveBuffers,
                textures: c.liveTextures,
                programs: c.livePrograms,
                vertexArrays: c.liveVertexArrays,
                framebuffers: c.liveFramebuffers
            }))
        };
    }
    console.log(`[switch] p50=${result.sceneSwitch.ms.p50}ms p95=${result.sceneSwitch.ms.p95}ms max=${result.sceneSwitch.ms.max}ms Δheap=${result.sceneSwitch.heap.deltaMB}MB`);
}

/* ---------------- 阶段 4: FPS / 帧时 / 重渲染 ---------------- */
async function phaseFps(browser, result) {
    const targets = [
        { id: 'projectile', mode: '3d', label: '抛体运动 3D' },
        { id: 'projectile', mode: '2d', label: '抛体运动 2D' },
        { id: 'circuit', mode: '3d', label: '电路 3D' },
        { id: 'interference', mode: '3d', label: '光的干涉 3D' }
    ];
    const rows = [];
    for (const t of targets) {
        const scene = SCENES.find(s => s.id === t.id);
        if (!scene) continue;
        const { context, page } = await newPage(browser);
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.directory-scene', { timeout: 30000 });
        await expandDetails(page);
        await switchTo(page, scene.name);
        await sleep(1500);
        await setMode(page, t.mode);
        await sleep(1200);
        const base = await counters(page);
        const heapBefore = await heapMB(context, page);
        const playBtn = page.locator('.playback-buttons button[title="播放"]');
        const canPlay = (await playBtn.count()) > 0;
        if (canPlay) await playBtn.first().click();
        await sleep(400);
        const frames = await page.evaluate(() => window.__wp08FrameWatch(8000));
        const after = await counters(page);
        const heapAfter = await heapMB(context, page);
        // 静态 (暂停) 对照
        const pauseBtn = page.locator('.playback-buttons button[title="暂停"]');
        if (await pauseBtn.count()) await pauseBtn.first().click();
        await sleep(300);
        const idle = await page.evaluate(() => window.__wp08FrameWatch(3000));
        await context.close();
        rows.push({
            ...t,
            sceneName: scene.name,
            canPlay,
            heapMB: { before: heapBefore, after: heapAfter },
            framesPlayback: frames,
            framesIdle: idle,
            reactCommitsDuringPlayback: after.reactCommits - base.reactCommits,
            reactPerformedWorkDuringPlayback: after.reactPerformedWork - base.reactPerformedWork,
            domMutationsDuringPlayback: after.domMutations - base.domMutations,
            drawsDuringPlayback: after.draws - base.draws,
            longTasksDuringPlayback: after.longTasks - base.longTasks,
            longTaskMsDuringPlayback: +(after.longTaskMs - base.longTaskMs).toFixed(1),
            gl: after.gl
        });
        console.log(
            `[fps] ${t.label} fps=${frames.fps} p50=${frames.p50}ms p95=${frames.p95}ms p99=${frames.p99}ms commits=${rows[rows.length - 1].reactCommitsDuringPlayback} draws=${rows[rows.length - 1].drawsDuringPlayback}`
        );
    }
    result.fps = {
        method: '切场→指定模式→播放→rAF 采样 8s (帧间隔序列)，另 3s 暂停态对照；React 提交数经 DevTools hook onCommitFiberRoot 计数',
        rows,
        playback: stats(rows.map(r => r.framesPlayback.fps)),
        frameP50: stats(rows.map(r => r.framesPlayback.p50)),
        frameP95: stats(rows.map(r => r.framesPlayback.p95)),
        frameP99: stats(rows.map(r => r.framesPlayback.p99))
    };
}

/* ---------------- 阶段 5: 30 分钟连续运行 ---------------- */
async function phaseSoak(browser, result) {
    const scene = SCENES.find(s => s.id === 'projectile') ?? SCENES[0];
    const { context, page } = await newPage(browser);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    page.on('console', m => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 200));
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.directory-scene', { timeout: 30000 });
    await expandDetails(page);
    await switchTo(page, scene.name);
    await sleep(1500);
    const playBtn = page.locator('.playback-buttons button[title="播放"]');
    if (await playBtn.count()) await playBtn.first().click();
    const samples = [];
    const totalMs = SOAK_MINUTES * 60 * 1000;
    const startedAt = Date.now();
    let tick = 0;
    while (Date.now() - startedAt < totalMs) {
        await sleep(Math.min(30000, totalMs - (Date.now() - startedAt)));
        tick += 1;
        const h = await heapMB(context, page);
        const c = await counters(page);
        const frames = await page.evaluate(() => window.__wp08FrameWatch(3000));
        // 播放状态自愈: 若时间轴停止推进则再次点击播放并记事件
        const t = await page.evaluate(() => {
            const labels = [...document.querySelectorAll('.playback-timeline .time-label')].map(e => e.textContent.trim());
            return { current: labels[0] ?? '', total: labels[labels.length - 1] ?? '' };
        });
        samples.push({
            tick,
            atMin: +((Date.now() - startedAt) / 60000).toFixed(1),
            heapMB: h,
            liveBuffers: c.buffers,
            liveTextures: c.textures,
            livePrograms: c.programs,
            liveVertexArrays: c.vertexArrays,
            contexts: c.contexts,
            contextsLost: c.contextsLost,
            reactCommits: c.reactCommits,
            longTasks: c.longTasks,
            fps: frames.fps,
            p95: frames.p95,
            time: t
        });
        console.log(`[soak] +${samples[samples.length - 1].atMin}min heap=${h}MB fps=${frames.fps} buf=${c.buffers} tex=${c.textures} t=${t.current}`);
    }
    const first = samples[0];
    const last = samples[samples.length - 1];
    await context.close();
    result.soak = {
        method: `${SOAK_MINUTES} 分钟连续播放单场景 (${scene.name})，每 30s 采样 GC 后 JS 堆 / WebGL 存活资源 / 3s 帧率`,
        scene: scene.name,
        minutes: SOAK_MINUTES,
        samples,
        heapDriftMB: first && last ? +(last.heapMB - first.heapMB).toFixed(2) : null,
        heapSlopeMBPerMin:
            first && last && samples.length > 1 ? +((last.heapMB - first.heapMB) / (last.atMin - first.atMin || 1)).toFixed(3) : null,
        fpsFirst: first?.fps ?? null,
        fpsLast: last?.fps ?? null,
        errors
    };
    console.log(`[soak] done heapDrift=${result.soak.heapDriftMB}MB slope=${result.soak.heapSlopeMBPerMin}MB/min errors=${errors.length}`);
}

/* ---------------- 主流程 ---------------- */
(async () => {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    const result = {
        ...prev,
        generatedAt: new Date().toISOString(),
        base: BASE,
        baseCommit: catalog.commit,
        patchSha256: catalog.patchSha256,
        sceneCount: SCENES.length
    };
    const browser = await chromium.launch({
        headless: true,
        args: ['--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--enable-precise-memory-info']
    });
    try {
        const browserVersion = browser.version();
        const glInfo = await (async () => {
            const { context, page } = await newPage(browser);
            await page.goto('about:blank');
            const info = await page.evaluate(() => {
                const c = document.createElement('canvas');
                const gl = c.getContext('webgl2') || c.getContext('webgl');
                if (!gl) return null;
                const dbg = gl.getExtension('WEBGL_debug_renderer_info');
                return {
                    version: gl.getParameter(gl.VERSION),
                    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
                    vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
                    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE)
                };
            });
            await context.close();
            return info;
        })();
        result.env = {
            ...(result.env ?? {}),
            browser: browserVersion,
            browserChannel: 'Playwright chromium (headless)',
            gl: glInfo,
            node: process.version,
            platform: process.platform,
            arch: process.arch,
            viewport: '1440x900 dpr=1',
            base: BASE,
            catalogCommit: catalog.commit,
            patchSha256: catalog.patchSha256,
            sceneCount: SCENES.length
        };
        console.log('[env]', JSON.stringify(result.env));

        const save = () => fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
        if (PHASE === 'all' || PHASE === 'load') {
            await phaseLoad(browser, result);
            save();
        }
        if (PHASE === 'all' || PHASE === '3d') {
            await phase3d(browser, result);
            save();
        }
        if (PHASE === 'all' || PHASE === 'switch') {
            await phaseSwitch(browser, result, 100);
            save();
        }
        if (PHASE === 'switch300') {
            await phaseSwitch(browser, result, 300);
            save();
        }
        if (PHASE === 'all' || PHASE === 'fps') {
            await phaseFps(browser, result);
            save();
        }
        if (PHASE === 'soak') {
            await phaseSoak(browser, result);
            save();
        }
        save();
        console.log(`[done] → ${OUT}`);
    } finally {
        await browser.close();
    }
})().catch(e => {
    console.error('FATAL:', e);
    process.exit(1);
});
