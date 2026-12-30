import { describe, expect, it } from 'vitest';
import { buildFreeLabScene, runFreeLab } from 'physics-core';
import { createRecordingCanvas } from '../utils/canvasMock';
import {
    FREE_LAB_CANVAS_THEMES,
    FREE_LAB_MIN_FIT_SPAN,
    createProjection,
    drawFreeLabScene,
    fitViewport,
    hitTestBody,
    niceGridStep
} from '../../src/components/free-lab/freeLabCanvas';
import { freeLabDefaultConfig } from '../../src/store/freeLabStore';

/**
 * 2D 画布层（WP07 增量 3）。
 *
 * 画布只解释引擎的 `RenderScene` 图元，所以这里的断言分三类：
 *   1. 投影（y 翻转、等比、居中）—— 数学可断言；
 *   2. 命中测试 —— 拖拽交互的前提；
 *   3. 绘制调用 —— 用录制型 ctx 断言"该画的都画了"，且深浅主题取色不同。
 */

const config = freeLabDefaultConfig();
const simulation = runFreeLab(config, { solver: 'analytical' });
const scene = buildFreeLabScene(config, simulation);

describe('freeLabCanvas · 投影', () => {
    it('y 轴翻转：模型 y 增大对应屏幕 y 减小；原点落在正确位置', () => {
        const projection = createProjection({ minX: -1, maxX: 1, minY: -1, maxY: 1 }, 400, 400);
        expect(projection.scale).toBe(200);
        expect(projection.toScreen({ x: 0, y: 0 })).toEqual({ x: 200, y: 200 });
        expect(projection.toScreen({ x: 1, y: 1 }).y).toBeLessThan(projection.toScreen({ x: 1, y: 0 }).y);
        const roundTrip = projection.toModel(300, 100);
        expect(roundTrip.x).toBeCloseTo(0.5, 12);
        expect(roundTrip.y).toBeCloseTo(0.5, 12);
    });

    it('等比缩放（不拉伸圆）+ 非等比容器居中留白', () => {
        const projection = createProjection({ minX: 0, maxX: 2, minY: 0, maxY: 1 }, 400, 400);
        expect(projection.scale).toBe(200);
        // 视口 2×1 → 400×200，纵向居中 → offsetY = 100
        expect(projection.toScreen({ x: 0, y: 0 })).toEqual({ x: 0, y: 300 });
        expect(projection.toScreen({ x: 2, y: 1 })).toEqual({ x: 400, y: 100 });
    });

    it('网格步长随缩放取 1/2/5×10ⁿ，保持格子 40–160 px', () => {
        for (const span of [0.2, 2, 20, 200]) {
            const step = niceGridStep(span, 800);
            const px = (step / span) * 800;
            expect(px).toBeGreaterThanOrEqual(40);
            expect(px).toBeLessThanOrEqual(160);
        }
    });
});

describe('freeLabCanvas · 绘制', () => {
    it('物体、地面/坐标轴、读数都真的画出来了', () => {
        const recording = createRecordingCanvas({ width: 800, height: 600 });
        drawFreeLabScene(recording.ctx, {
            scene,
            width: 800,
            height: 600,
            theme: 'light',
            perBodyReadouts: [{ bodyId: 'b1', lines: ['y = 1.000 m'] }],
            systemReadouts: ['E = 9.800 J'],
            selectedBodyId: 'b1'
        });

        // 物体圆 + 选中环：arc 至少两次（圆 + 高亮）
        expect(recording.counts.arc ?? 0).toBeGreaterThanOrEqual(2);
        // 背景填充 + 读数框
        expect(recording.counts.fillRect ?? 0).toBeGreaterThanOrEqual(3);
        // 读数文本与物体标签
        expect(recording.texts).toContain('y = 1.000 m');
        expect(recording.texts).toContain('E = 9.800 J');
        expect(recording.texts).toContain('物体 1');
    });

    it('深浅主题取色不同（同一帧两套配色）', () => {
        const pick = (theme: 'dark' | 'light') => {
            const recording = createRecordingCanvas({ width: 400, height: 300 });
            drawFreeLabScene(recording.ctx, { scene, width: 400, height: 300, theme });
            return recording.fills[0];
        };
        expect(pick('dark')).toBe(FREE_LAB_CANVAS_THEMES.dark.background);
        expect(pick('light')).toBe(FREE_LAB_CANVAS_THEMES.light.background);
        expect(FREE_LAB_CANVAS_THEMES.dark.text).not.toBe(FREE_LAB_CANVAS_THEMES.light.text);
    });

    it('空读数与无选中时不抛错（拖拽结束瞬间的合法状态）', () => {
        const recording = createRecordingCanvas();
        expect(() =>
            drawFreeLabScene(recording.ctx, {
                scene,
                width: 400,
                height: 300,
                theme: 'dark',
                perBodyReadouts: [],
                systemReadouts: [],
                selectedBodyId: null
            })
        ).not.toThrow();
    });
});

describe('freeLabCanvas · 命中测试', () => {
    it('点在物体上命中、点在空处落空', () => {
        const projection = createProjection(scene.viewport, 800, 600);
        const circle = scene.dynamic.find(primitive => primitive.kind === 'circle')!;
        const center = projection.toScreen(circle.kind === 'circle' ? circle.center : { x: 0, y: 0 });
        expect(hitTestBody(scene, projection, center)).toBe('b1');
        expect(hitTestBody(scene, projection, { x: center.x + 400, y: center.y + 300 })).toBeNull();
    });
});

describe('freeLabCanvas · 取景（修正 D6）', () => {
    it('最小视野 4 m × 3 m：竖直自由落体不再退化成 x ∈ ±0.5 m', () => {
        const fitted = fitViewport({ minX: -0.5, maxX: 0.5, minY: -9.9, maxY: 1.5 });
        expect(fitted.maxX - fitted.minX).toBeGreaterThanOrEqual(FREE_LAB_MIN_FIT_SPAN.x);
        expect(fitted.maxY - fitted.minY).toBeGreaterThanOrEqual(FREE_LAB_MIN_FIT_SPAN.y);
        // 中心保持在原内容中心（0），只向两侧扩张
        expect((fitted.minX + fitted.maxX) / 2).toBeCloseTo(0, 10);
        expect(fitted.maxX).toBeGreaterThan(1.5);
        // 原内容仍完整在内
        expect(fitted.minY).toBeLessThanOrEqual(-9.9);
        expect(fitted.maxY).toBeGreaterThanOrEqual(1.5);
    });

    it('给定点（拖拽中的物体）会被并进视野，且在边界内留 8% 边距', () => {
        const fitted = fitViewport({ minX: -2, maxX: 2, minY: -1, maxY: 2 }, [{ x: 10, y: 5 }]);
        expect(fitted.maxX).toBeGreaterThan(10);
        expect(fitted.maxY).toBeGreaterThan(5);
        // 内容跨度 12 m（-2..10），上下左右各留 8% 边距 = 0.96 m
        expect(fitted.maxX - 10).toBeCloseTo(0.96, 10);
        expect(-2 - fitted.minX).toBeCloseTo(0.96, 10);
        // 非有限点被忽略，不影响取景
        const ignoreNaN = fitViewport({ minX: -2, maxX: 2, minY: -1, maxY: 2 }, [{ x: Number.NaN, y: 0 }]);
        expect(ignoreNaN).toEqual(fitViewport({ minX: -2, maxX: 2, minY: -1, maxY: 2 }));
    });

    it('绘制与命中测试使用同一份覆盖视口（否则"看到的位置"和"点得到的位置"会错位）', () => {
        const override = { minX: -2, maxX: 2, minY: -2, maxY: 2 };
        const recording = createRecordingCanvas({ width: 400, height: 400 });
        drawFreeLabScene(recording.ctx, { scene, width: 400, height: 400, theme: 'light', viewport: override });
        // 视口 4×4 → scale 100，原点在 (200,200)；物体初始 (0,1) → (200,100)
        const arcs = recording.filter('arc').map(({ args }) => args);
        expect(arcs.some(args => args[0] === 200 && args[1] === 100 && args[2] === 10)).toBe(true);
        const projection = createProjection(override, 400, 400);
        expect(hitTestBody(scene, projection, { x: 200, y: 100 })).toBe('b1');
    });
});
