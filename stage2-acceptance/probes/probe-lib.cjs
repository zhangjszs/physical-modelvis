/* 第二阶段独立验收 · 2D 板书探针公共库（只读观测，不改业务代码） */
const { chromium } = require('playwright');

const INSTRUMENT = () => {
    // 在页面加载前挂接 CanvasRenderingContext2D，记录每一次文字绘制的设备像素包围盒。
    const proto = window.CanvasRenderingContext2D.prototype;
    const ids = new WeakMap();
    let nextId = 0;
    const idOf = canvas => {
        if (!canvas) return -1;
        if (!ids.has(canvas)) ids.set(canvas, (nextId += 1));
        return ids.get(canvas);
    };
    const store = { texts: [], geometry: 0, geo: {}, idOf };
    window.__inkProbe = store;
    const record = (name) => {
        const original = proto[name];
        proto[name] = function (text, x, y, ...rest) {
            try {
                const m = this.getTransform();
                const canvas = this.canvas;
                const cid = idOf(canvas);
                const scale = canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1;
                const font = String(this.font || '');
                const sizeMatch = font.match(/(\d+(?:\.\d+)?)px/);
                const size = sizeMatch ? Number(sizeMatch[1]) : 12;
                const width = this.measureText(String(text)).width;
                let x0 = x;
                if (this.textAlign === 'center') x0 = x - width / 2;
                else if (this.textAlign === 'right' || this.textAlign === 'end') x0 = x - width;
                let y0 = y - size * 0.8;
                if (this.textBaseline === 'top' || this.textBaseline === 'hanging') y0 = y;
                else if (this.textBaseline === 'middle') y0 = y - size * 0.5;
                else if (this.textBaseline === 'bottom') y0 = y - size;
                const pts = [
                    [x0, y0],
                    [x0 + width, y0],
                    [x0, y0 + size],
                    [x0 + width, y0 + size]
                ].map(([px, py]) => m.transformPoint(new DOMPoint(px, py)));
                const xs = pts.map(p => p.x / scale);
                const ys = pts.map(p => p.y / scale);
                store.texts.push({
                    t: String(text),
                    cid,
                    x0: Math.min(...xs),
                    x1: Math.max(...xs),
                    y0: Math.min(...ys),
                    y1: Math.max(...ys),
                    size
                });
            } catch (error) {
                /* 观测失败不影响绘制 */
            }
            return original.call(this, text, x, y, ...rest);
        };
    };
    record('fillText');
    record('strokeText');
    const bump = name => {
        const original = proto[name];
        proto[name] = function (...args) {
            if (this.canvas) {
                store.geometry += 1;
                const cid = idOf(this.canvas);
                store.geo[cid] = (store.geo[cid] ?? 0) + 1;
            }
            return original.apply(this, args);
        };
    };
    ['lineTo', 'arc', 'rect', 'fillRect', 'strokeRect', 'bezierCurveTo', 'ellipse', 'arcTo'].forEach(bump);
};

/** 打开某个场景（按目录真实点击，不做路由注入） */
async function openScene(page, name) {
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached', timeout: 30000 });
    await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => (e.querySelector('span')?.textContent || '').trim() === target);
        if (!el) throw new Error(`目录里找不到场景: ${target}`);
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, name);
    await page.waitForTimeout(600);
}

/** 按场景 id 解析目录名并打开（避免脚本里硬编码展示名） */
/** 目录展示名（基线树没有 __physvisStore 探针时的回退口径；与合并树实测一致） */
const SCENE_NAMES = {
    projectile: '抛体运动 (平抛+斜抛)',
    'free-fall': '自由落体',
    'simple-pendulum': '单摆 (简谐运动)',
    spring: '弹簧振子',
    collision: '碰撞',
    'circular-motion': '匀速圆周运动 (向心力)',
    'magnetic-field': '匀强磁场',
    interference: '双缝干涉 (杨氏实验)',
    'single-slit': '单缝衍射 (光强分布)',
    'water-diffraction': '水波衍射 (遇障碍物)',
    hologram: '全息照相 (干涉记录)',
    'em-induction': '电磁感应 (法拉第定律)',
    bohr: '玻尔氢原子模型 (能级与光谱)',
    'electron-diffraction': '电子衍射',
    'alpha-scattering': 'α 粒子散射实验'
};

async function openSceneById(page, id) {
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached', timeout: 30000 });
    const fromStore = await page
        .waitForFunction(() => Boolean(window.__physvisStore?.getState?.().scenes?.length), { timeout: 5000 })
        .then(() => true)
        .catch(() => false);
    const name = fromStore
        ? await page.evaluate(sceneId => {
              const scenes = window.__physvisStore?.getState?.().scenes ?? [];
              return scenes.find(scene => scene.id === sceneId)?.name ?? null;
          }, id)
        : SCENE_NAMES[id];
    if (!name) throw new Error(`场景目录里不存在 id: ${id}`);
    await openScene(page, name);
    return name;
}

/** 通过播放控件（真实 UI）暂停并定位时间轴，两棵树同一口径，便于逐字节对比 */
async function seekViaUI(page, ratio = 0.42) {
    await page.evaluate(() => {
        const button = [...document.querySelectorAll('button')].find(b => b.title === '暂停');
        button?.click();
    });
    await page.waitForTimeout(180);
    const target = await page.evaluate(r => {
        const input = document.querySelector('input[aria-label="播放时间"]');
        if (!input) return null;
        const min = Number(input.min || 0);
        const max = Number(input.max);
        const value = min + (max - min) * r;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, String(value));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return { value, min, max };
    }, ratio);
    await page.waitForTimeout(350);
    const label = await page.evaluate(() => document.querySelector('.time-label')?.textContent ?? null);
    return { target, label };
}

/** 切到 2D 板书（3D 场景默认可能是 3D 器材） */
async function ensure2D(page) {
    const result = await page.evaluate(() => {
        const stage = document.querySelector('.projectile-3d-stage');
        return { hasStage: Boolean(stage) };
    });
    if (result.hasStage) {
        const button = page.locator('button', { hasText: '2D 板书' }).first();
        if (await button.count()) {
            await button.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(400);
        }
    }
    await page.locator('.canvas-wrapper canvas').first().waitFor({ state: 'visible', timeout: 15000 });
}

/** 冻结时间轴到指定比例位置，保证截图与观测可复现 */
async function freeze(page, ratio = 0.42) {
    return page.evaluate(frozenRatio => {
        const store = window.__physvisStore;
        if (!store) return null;
        const state = store.getState();
        state.pause?.();
        const duration =
            state.playbackPlan?.durationS ??
            (state.simulationResult?.trajectories?.[0]?.at?.(-1)?.time ?? 0) ??
            0;
        const target = Number.isFinite(duration) && duration > 0 ? duration * frozenRatio : 0;
        state.setCurrentTime?.(target);
        return { duration, target };
    }, ratio);
}

/** 读取主画布：文字包围盒 + 像素墨迹分布 */
async function measure(page) {
    return page.evaluate(() => {
        const canvases = [...document.querySelectorAll('.canvas-wrapper canvas')];
        const canvas = canvases.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        if (!canvas) return { error: 'no canvas' };
        const cssW = canvas.clientWidth;
        const cssH = canvas.clientHeight;
        const scale = canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1;

        const off = document.createElement('canvas');
        off.width = canvas.width;
        off.height = canvas.height;
        const octx = off.getContext('2d', { willReadFrequently: true });
        octx.drawImage(canvas, 0, 0);
        const { data } = octx.getImageData(0, 0, off.width, off.height);
        // 背景色取左上角像素（版面留白区域）
        const bg = [data[0], data[1], data[2]];
        const bands = new Array(20).fill(0);
        let ink = 0;
        let minX = off.width;
        let maxX = -1;
        let minY = off.height;
        let maxY = -1;
        for (let y = 0; y < off.height; y += 1) {
            for (let x = 0; x < off.width; x += 1) {
                const i = (y * off.width + x) * 4;
                const diff =
                    Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
                if (diff > 36) {
                    ink += 1;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                    bands[Math.min(19, Math.floor((y / off.height) * 20))] += 1;
                }
            }
        }
        const probe = window.__inkProbe ?? { texts: [], geometry: 0, idOf: () => -1 };
        const mainCid = probe.idOf(canvas);
        const seen = new Set();
        const allTexts = probe.texts.filter(t => {
            if (t.cid !== mainCid) return false;
            const key = `${t.t}|${t.x0.toFixed(1)}|${t.y0.toFixed(1)}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        const overflow = allTexts.filter(
            t => t.x0 < -0.5 || t.y0 < -0.5 || t.x1 > cssW + 0.5 || t.y1 > cssH + 0.5
        );
        const store = window.__physvisStore?.getState?.() ?? null;
        const ratios = {
            bands: bands.map(v => (v / (off.width * off.height)) * 1000),
            inkRatio: ((ink / (off.width * off.height)) * 100),
            minY: minY / off.height,
            maxY: maxY / off.height,
            minX: minX / off.width,
            maxX: maxX / off.width
        };
        return {
            cssW,
            cssH,
            pixelW: canvas.width,
            pixelH: canvas.height,
            dpr: scale,
            textCount: allTexts.length,
            texts: allTexts.map(t => ({ t: t.t, x0: r(t.x0), x1: r(t.x1), y0: r(t.y0), y1: r(t.y1), size: t.size })),
            overflow: overflow.map(t => ({ t: t.t, x0: r(t.x0), x1: r(t.x1), y0: r(t.y0), y1: r(t.y1) })),
            geometryOps: probe.geo?.[mainCid] ?? probe.geometry,
            ink: ratios,
            engine: {
                hasResult: Boolean(store?.simulationResult),
                trajectoryPoints: store?.simulationResult?.trajectories?.[0]?.length ?? 0,
                durationS: store?.playbackPlan?.durationS ?? null,
                currentTime: store?.currentTime ?? null,
                kind: store?.playbackPlan?.kind ?? null
            },
            fallback: {
                equipmentError: document.querySelector('.equipment-error')?.textContent?.trim() ?? null,
                threeStage: Boolean(document.querySelector('.projectile-3d-stage'))
            }
        };
        function r(v) {
            return Math.round(v * 10) / 10;
        }
    });
}

async function resetProbe(page) {
    await page.evaluate(() => {
        if (window.__inkProbe) {
            window.__inkProbe.texts = [];
            window.__inkProbe.geometry = 0;
            window.__inkProbe.geo = {};
        }
    });
}

async function shotCanvas(page, file) {
    const canvas = page.locator('.canvas-wrapper canvas').first();
    await canvas.screenshot({ path: file });
}

module.exports = {
    chromium,
    INSTRUMENT,
    openScene,
    openSceneById,
    ensure2D,
    freeze,
    seekViaUI,
    measure,
    resetProbe,
    shotCanvas
};
