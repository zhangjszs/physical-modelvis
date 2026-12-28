/**
 * 公共图表坐标系统回归 (WP02–WP03 第二增量 B)。
 *
 * 事故背景:
 *   - 仓库有 3 份 drawMiniChart 与多处「调用方自己算像素」的叠加线; 对数轴、12% 余量、
 *     负值夹取任一不一致就会让阈值线/工作点脱离曲线 (光控开关曾错位 28.8 px);
 *   - 光控开关的「当前时刻点」按硬编码 [0.5, 50000] 对数域定位, 与曲线实际域无关;
 *   - 应变片的工作点用未含余量的 yMin/yMax 复算, 白点不在曲线上。
 *
 * 这里锁三件事: 双向映射自洽、退化/非法域显式处理、叠加元素与曲线共用同一投影。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { chartsOf } from 'physics-core';
import { createAxisScale, createChartFrame, formatAxisTick, LOG_DEGRADED_NOTE } from '../../src/rendering/chartAxes';
import { drawMiniChart } from '../../src/rendering/renderingUtils';
import { drawLightControlSwitchScene } from '../../src/rendering/sensorApplicationScenes';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { createRecordingCanvas } from '../utils/canvasMock';
import type { CanvasCall } from '../utils/canvasMock';

beforeAll(async () => {
    await loadAllScenes();
});

function simulate(sceneId: string) {
    const config = getSceneSync(sceneId)!;
    const params = Object.fromEntries(config.parameters.map(p => [p.name, p.value]));
    const { result, error } = runSceneSimulation(config, params);
    if (!result || error) throw new Error(error ?? `${sceneId} 引擎结果缺失`);
    return { params, result };
}

describe('AxisScale: 数据域 ↔ 显示域双向映射', () => {
    it('线性轴 position 与 valueAt 互为逆映射', () => {
        const scale = createAxisScale({ values: [0, 10], padRatio: 0 });
        expect(scale.kind).toBe('linear');
        expect(scale.min).toBe(0);
        expect(scale.max).toBe(10);
        for (const v of [0, 2.5, 5, 10]) {
            expect(scale.valueAt(scale.position(v))).toBeCloseTo(v, 9);
        }
        // 越界值夹到端点, 不允许 NaN 坐标进入画布
        expect(scale.position(-5)).toBe(0);
        expect(scale.position(99)).toBe(1);
        expect(scale.contains(-1)).toBe(false);
        expect(scale.contains(5)).toBe(true);
    });

    it('对数轴按十倍程等距, 且反向映射回到原值', () => {
        const scale = createAxisScale({ values: [1, 1000], kind: 'log', padRatio: 0 });
        expect(scale.kind).toBe('log');
        const p1 = scale.position(1);
        const p10 = scale.position(10);
        const p100 = scale.position(100);
        expect(p10 - p1).toBeCloseTo(p100 - p10, 9);
        for (const v of [1, 3.16, 40, 1000]) {
            expect(scale.valueAt(scale.position(v))).toBeCloseTo(v, 6);
        }
        // 数据全为正 → 不会出现 0 或负刻度
        expect(scale.ticks(4).every(v => v > 0)).toBe(true);
    });

    it('请求对数轴但数据含非正值 → 显式退化并保留降级标记', () => {
        const scale = createAxisScale({ values: [-1, 0, 3], kind: 'log' });
        expect(scale.requestedKind).toBe('log');
        expect(scale.kind).toBe('linear');
        expect(scale.degraded).toBe(true);
        expect(Number.isFinite(scale.position(0))).toBe(true);
    });

    it('退化区间 (全部数据相同) 展开成可读量程而不是零跨度', () => {
        const scale = createAxisScale({ values: [5, 5, 5] });
        expect(scale.degenerate).toBe(true);
        expect(scale.max - scale.min).toBeGreaterThan(0);
        expect(scale.position(5)).toBeCloseTo(0.5, 6);
    });

    it('非法数值被剔除, 空数据不抛错', () => {
        const scale = createAxisScale({ values: [NaN, 2, Infinity, 8] });
        expect(scale.min).toBeLessThanOrEqual(2);
        expect(scale.max).toBeGreaterThanOrEqual(8);
        const empty = createAxisScale({ values: [] });
        expect(empty.degenerate).toBe(true);
        expect(Number.isFinite(empty.position(0))).toBe(true);
    });

    it('刻度文字不出现负号 (正数据)', () => {
        expect(formatAxisTick(1e5)).toMatch(/e\+?5/);
        expect(formatAxisTick(0)).toBe('0');
        expect(formatAxisTick(0.5, 1)).not.toContain('-');
    });
});

describe('ChartFrame: 曲线 / 阈值线 / 工作点共用同一投影', () => {
    it('mark 与 point 的像素坐标等于 frame 投影', () => {
        const rec = createRecordingCanvas({ width: 400, height: 300 });
        const xs = [0, 1, 2, 3];
        const ys = [0, 2, 4, 6];
        const frame = drawMiniChart({
            ctx: rec.ctx,
            x: 60,
            y: 20,
            w: 300,
            h: 200,
            xs,
            ys,
            isDark: true,
            lineColor: '#3b82f6',
            marks: [{ axis: 'y', value: 3, dash: [4, 3] }],
            points: [{ x: 1.5, y: 3 }]
        })!;
        expect(frame).not.toBeNull();
        // 工作点绘制成半径 4 的圆, 圆心必须等于投影
        const dots = rec.filter('arc').filter(c => c.args[2] === 4);
        expect(dots.length).toBe(1);
        expect(Number(dots[0]!.args[0])).toBeCloseTo(frame.px(1.5), 6);
        expect(Number(dots[0]!.args[1])).toBeCloseTo(frame.py(3), 6);
        // 水平参考线的 y 必须等于投影 (而不是自行复刻的线性插值)
        const horizontal = rec
            .filter('moveTo')
            .map(c => Number(c.args[1]))
            .filter(y => Math.abs(y - frame.py(3)) < 1e-6);
        expect(horizontal.length).toBeGreaterThan(0);
    });

    it('对数轴退化时画面显式标注, 不静默成线性', () => {
        const rec = createRecordingCanvas({ width: 400, height: 300 });
        drawMiniChart({
            ctx: rec.ctx,
            x: 40,
            y: 20,
            w: 300,
            h: 180,
            xs: [0, 1, 2],
            ys: [-5, 0, 5],
            isDark: true,
            lineColor: '#3b82f6',
            logY: true
        });
        expect(rec.texts.some(t => t === LOG_DEGRADED_NOTE)).toBe(true);
    });

    it('阈值/工作点被并入量程, 不会画到画框外', () => {
        const frame = createChartFrame({
            left: 0,
            top: 0,
            width: 100,
            height: 100,
            x: createAxisScale({ values: [0, 1], padRatio: 0 }),
            y: createAxisScale({ values: [10, 20] })
        });
        const rec = createRecordingCanvas({ width: 200, height: 200 });
        const f2 = drawMiniChart({
            ctx: rec.ctx,
            x: 10,
            y: 10,
            w: 180,
            h: 120,
            xs: [0, 1],
            ys: [10, 20],
            isDark: false,
            lineColor: '#000',
            includeY: [35]
        })!;
        expect(f2.y.max).toBeGreaterThanOrEqual(35);
        expect(f2.py(35)).toBeLessThan(10 + 120);
        expect(frame.py(15)).toBeCloseTo(50, 6);
    });
});

describe('光控开关: 临界照度阈值线必须落在曲线上', () => {
    /** 取最长的一段以 stroke 结束的 lineTo 连续序列 (即曲线本体, 排除 fill 填充基线) */
    function longestStrokePolyline(calls: CanvasCall[]): CanvasCall[] {
        const runs: CanvasCall[][] = [];
        let run: CanvasCall[] = [];
        for (const call of calls) {
            if (call.name === 'moveTo') {
                if (run.length) runs.push(run);
                run = [];
            } else if (call.name === 'lineTo') {
                run.push(call);
            } else if (call.name === 'stroke') {
                if (run.length) runs.push(run);
                run = [];
            } else if (call.name === 'fill') {
                // 填充路径含基线, 不是数据曲线
                run = [];
            }
        }
        return runs.sort((a, b) => b.length - a.length)[0] ?? [];
    }

    /** 按 strokeStyle 跟踪, 取出指定颜色的最长水平线段 y */
    function horizontalLineY(calls: CanvasCall[], color: string): number | null {
        let stroke = '';
        let pending: { x: number; y: number } | null = null;
        let best: number | null = null;
        let bestLen = 0;
        for (const call of calls) {
            if (call.name === 'set strokeStyle') stroke = String(call.args[0]);
            if (call.name === 'moveTo') pending = { x: Number(call.args[0]), y: Number(call.args[1]) };
            if (call.name === 'lineTo' && pending && stroke === color) {
                const y = Number(call.args[1]);
                const len = Math.abs(Number(call.args[0]) - pending.x);
                if (Math.abs(y - pending.y) < 0.5 && len > bestLen) {
                    bestLen = len;
                    best = y;
                }
            }
        }
        return bestLen > 200 ? best : null;
    }

    it('阈值线 y 与「同一对数域下 E=临界照度」的 y 一致 (误差 < 2px)', () => {
        const { params, result } = simulate('light-control-switch');
        const criticalLux = result.diagnostics.maxValues['criticalLux']!;
        const engineYs = chartsOf(result, 'light-control-switch')!.x_t!.points.map(p => p.y);
        const eMax = Math.max(...engineYs);
        const eMin = Math.min(...engineYs);
        expect(criticalLux).toBeGreaterThan(eMin);
        expect(criticalLux).toBeLessThan(eMax);

        const rec = createRecordingCanvas({ width: 900, height: 600 });
        drawLightControlSwitchScene({
            ctx: rec.ctx,
            width: 900,
            height: 600,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 12
        });
        const thrY = horizontalLineY(rec.calls, '#ef4444');
        expect(thrY).not.toBeNull();

        // 从画面反推曲线所用的对数域: 曲线顶端=最大照度, 底端=最小照度
        const poly = longestStrokePolyline(rec.calls);
        expect(poly.length).toBeGreaterThan(10);
        const curveYs = poly.map(c => Number(c.args[1]));
        const topY = Math.min(...curveYs);
        const bottomY = Math.max(...curveYs);
        const expectedY =
            topY +
            ((Math.log10(eMax) - Math.log10(criticalLux)) / (Math.log10(eMax) - Math.log10(eMin))) *
                (bottomY - topY);
        expect(Math.abs(thrY! - expectedY)).toBeLessThan(2);
    });
});
