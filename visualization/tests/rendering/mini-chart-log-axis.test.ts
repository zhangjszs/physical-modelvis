/**
 * WP02 图表刻度回归 — 对数轴必须真的是对数轴。
 *
 * 事故: drawMiniChart 先给线性量程加 12% 余量, 使全正数据 (电阻) 的 yMin<0,
 * 随后 `logY && yMin>0` 判定失败并**静默退化**成线性轴:
 *   - 热敏电阻纵轴出现 `-8.0e+5` 负电阻刻度, 曲线被压成贴底直线;
 *   - 光敏电阻「双对数」标题下画出双曲线;
 *   - 光控开关的临界照度虚线按 log 定位, 曲线按线性绘制, 两坐标系错开 28.8 px。
 */
import { describe, expect, it } from 'vitest';
import { miniChartDomain, miniChartX, miniChartY, drawMiniChart } from '../../src/rendering/renderingUtils';
import { createRecordingCanvas } from '../utils/canvasMock';

/** 模拟 NTC 热敏电阻: R = R0·exp(B(1/T-1/T0)), 300K~350K 跨度约 2 个数量级 */
const ntcData = () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 80; i++) {
        const T = 250 + (100 * i) / 80;
        xs.push(T);
        ys.push(1e4 * Math.exp(3950 * (1 / T - 1 / 298)));
    }
    return { xs, ys };
};

describe('miniChartDomain: 对数轴在对数空间取余量', () => {
    it('全正数据开 logY 后 yMin 仍为正 (不再产生负电阻刻度)', () => {
        const { xs, ys } = ntcData();
        const d = miniChartDomain({ xs, ys, logY: true })!;
        expect(d.logY).toBe(true);
        expect(d.yMin).toBeGreaterThan(0);
        expect(d.yMin).toBeLessThan(Math.min(...ys));
        expect(d.yMax).toBeGreaterThan(Math.max(...ys));
        // 余量只占 8% 十倍程, 而不是把量程翻倍
        expect(Math.log10(d.yMax) - Math.log10(d.yMin)).toBeLessThan(2.6);
    });

    it('数据含非正值时 logY 明确退化 (不做隐形负对数)', () => {
        const d = miniChartDomain({ xs: [0, 1, 2], ys: [-1, 0, 3], logY: true })!;
        expect(d.logY).toBe(false);
        expect(d.yMin).toBeLessThan(0);
    });

    it('线性轴 clampYZero 仍把下界夹到 0', () => {
        const d = miniChartDomain({ xs: [0, 1], ys: [0.5, 10], clampYZero: true })!;
        expect(d.logY).toBe(false);
        expect(d.yMin).toBe(0);
        expect(d.yMax).toBeGreaterThan(10);
    });

    it('坐标映射与域一致: 对数轴下等十倍程等像素', () => {
        const { xs, ys } = ntcData();
        const d = miniChartDomain({ xs, ys, logY: true })!;
        const y1 = miniChartY(d, 1e3, 0, 200);
        const y2 = miniChartY(d, 1e4, 0, 200);
        const y3 = miniChartY(d, 1e5, 0, 200);
        expect(y1 - y2).toBeCloseTo(y2 - y3, 6);
        expect(miniChartX(d, xs[0]!, 0, 100)).toBeCloseTo(0, 6);
        expect(miniChartX(d, xs.at(-1)!, 0, 100)).toBeCloseTo(100, 6);
    });
});

describe('drawMiniChart: 纵轴刻度可读数且不出现负电阻', () => {
    const drawLog = () => {
        const rec = createRecordingCanvas();
        const { xs, ys } = ntcData();
        drawMiniChart({
            ctx: rec.ctx,
            x: 40,
            y: 20,
            w: 200,
            h: 160,
            xs,
            ys,
            isDark: true,
            lineColor: '#ef4444',
            logY: true
        });
        return rec.texts;
    };

    it('对数轴给出多个整十进位刻度, 无负值', () => {
        const texts = drawLog();
        expect(texts.some(t => /^-\d/.test(t))).toBe(false);
        const decadeTicks = texts.filter(t => /^1e\+\d$/.test(t));
        expect(decadeTicks.length).toBeGreaterThanOrEqual(2);
    });

    it('线性轴给出 4 段以上刻度', () => {
        const rec = createRecordingCanvas();
        drawMiniChart({
            ctx: rec.ctx,
            x: 0,
            y: 0,
            w: 200,
            h: 120,
            xs: [0, 1, 2, 3],
            ys: [0, 10, 20, 30],
            isDark: false,
            lineColor: '#3b82f6'
        });
        const numeric = rec.texts.filter(t => /^-?\d+(\.\d+)?$/.test(t));
        expect(numeric.length).toBeGreaterThanOrEqual(3);
    });
});
