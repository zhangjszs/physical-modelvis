import { describe, expect, it } from 'vitest';
import {
    MATH,
    createLabelPlacer,
    createWorldFrame,
    drawAxis,
    drawEqualTimeDots,
    drawKeyMoment,
    drawTracePath,
    drawVector,
    drawVectorComponents,
    niceTicks
} from '../../src/rendering/boardKit';
import { createRecordingCanvas } from '../utils/canvasMock';

describe('板书视觉语言组件', () => {
    it('niceTicks 给出 1/2/5 步长且落在区间内', () => {
        expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
        const ticks = niceTicks(-3.2, 7.7, 4);
        expect(ticks.length).toBeGreaterThan(2);
        expect(ticks[0]).toBeGreaterThanOrEqual(-3.2);
        expect(ticks.at(-1)).toBeLessThanOrEqual(7.7);
    });

    it('标签避让：同锚点的多个标签互不重叠且不越界', () => {
        const rec = createRecordingCanvas({ width: 300, height: 200 });
        const placer = createLabelPlacer(rec.ctx, { x: 10, y: 10, w: 280, h: 180 }, true);
        const boxes = [
            placer.draw('vₓ = 12.3 m/s', { x: 150, y: 100 }, { side: 'right' }),
            placer.draw('vᵧ = 9.8 m/s', { x: 150, y: 100 }, { side: 'right' }),
            placer.draw('最高点', { x: 150, y: 100 }, { side: 'above', leader: true }),
            placer.draw('落点', { x: 150, y: 100 }, { side: 'below' })
        ];
        for (let i = 0; i < boxes.length; i += 1) {
            const a = boxes[i]!;
            expect(a.x).toBeGreaterThanOrEqual(10);
            expect(a.y).toBeGreaterThanOrEqual(10);
            expect(a.x + a.w).toBeLessThanOrEqual(290);
            expect(a.y + a.h).toBeLessThanOrEqual(190);
            for (let j = i + 1; j < boxes.length; j += 1) {
                const b = boxes[j]!;
                const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
                expect(overlap).toBe(false);
            }
        }
        expect(rec.texts).toContain('vₓ = 12.3 m/s');
        expect(rec.texts).toContain('vᵧ = 9.8 m/s');
        expect(rec.texts).toContain('最高点');
        expect(rec.texts).toContain('落点');
    });

    it('矢量箭头、速度分解、轨迹与等时点均产生绘制调用', () => {
        const rec = createRecordingCanvas({ width: 400, height: 300 });
        drawVector(rec.ctx, { from: { x: 50, y: 200 }, to: { x: 150, y: 100 }, color: '#38bdf8', label: 'v' });
        drawVector(rec.ctx, { from: { x: 50, y: 200 }, to: { x: 50, y: 200 }, color: '#38bdf8' });
        drawVectorComponents(rec.ctx, { x: 100, y: 150 }, 60, -40, '#22c55e', { labels: ['vₓ', 'vᵧ', 'v'] });
        drawTracePath(
            rec.ctx,
            [
                { x: 10, y: 10 },
                { x: 50, y: 40 },
                { x: 90, y: 30 }
            ],
            'dashed',
            '#38bdf8'
        );
        drawEqualTimeDots(
            rec.ctx,
            [
                { x: 10, y: 10 },
                { x: 50, y: 40 },
                { x: 90, y: 30 }
            ],
            '#94a3b8',
            { step: 1 }
        );
        drawKeyMoment(rec.ctx, { at: { x: 90, y: 30 }, label: '落点', color: '#f97316' });
        expect(rec.filter('lineTo').length).toBeGreaterThan(3);
        expect(rec.filter('arc').length).toBeGreaterThanOrEqual(2);
        expect(rec.texts).toContain('v');
        expect(rec.texts).toContain('落点');
    });

    it('坐标轴刻度文字位于轴附近且不超出画布', () => {
        const rec = createRecordingCanvas({ width: 320, height: 220 });
        drawAxis(rec.ctx, {
            origin: { x: 40, y: 180 },
            length: 250,
            direction: 'x',
            min: 0,
            max: 50,
            isDark: true,
            unit: 'x / m'
        });
        drawAxis(rec.ctx, {
            origin: { x: 40, y: 180 },
            length: 150,
            direction: 'y',
            min: 0,
            max: 25,
            isDark: false
        });
        for (const call of rec.filter('fillText')) {
            const [, x, y] = call.args as [string, number, number];
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(320);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(220);
        }
        expect(rec.texts).toContain('0');
        expect(rec.texts).toContain('x / m');
    });

    it('世界坐标自动缩放把全部点放进绘制区并留边', () => {
        const plot = { x: 20, y: 30, w: 300, h: 200 };
        const frame = createWorldFrame(
            plot,
            [
                { x: 0, y: 0 },
                { x: 10, y: 5 },
                { x: 4, y: 9 }
            ],
            { pad: 20 }
        );
        for (const p of [
            { x: 0, y: 0 },
            { x: 10, y: 5 },
            { x: 4, y: 9 }
        ]) {
            const s = frame.toScreen(p.x, p.y);
            expect(s.x).toBeGreaterThanOrEqual(plot.x + 20 - 0.001);
            expect(s.x).toBeLessThanOrEqual(plot.x + plot.w - 20 + 0.001);
            expect(s.y).toBeGreaterThanOrEqual(plot.y + 20 - 0.001);
            expect(s.y).toBeLessThanOrEqual(plot.y + plot.h - 20 + 0.001);
            const back = frame.toWorld(s.x, s.y);
            expect(back.x).toBeCloseTo(p.x, 6);
            expect(back.y).toBeCloseTo(p.y, 6);
        }
    });

    it('数学符号统一为上下标', () => {
        expect(MATH.sub('0123456789-+')).toBe('₀₁₂₃₄₅₆₇₈₉₋₊');
        expect(MATH.sup('0123456789-+')).toBe('⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺');
        expect(MATH.deg).toBe('°');
    });
});
