import { describe, expect, it } from 'vitest';
import {
    clipSeries,
    compareTheory,
    divideUnits,
    downsampleForDisplay,
    estimatePeriod,
    formatQuantity,
    integrateArea,
    linearFit,
    multiplyUnits,
    sampleAt,
    tangentSlope,
    twoPointDelta,
    type AnalysisSeries
} from '../../src/analysis/chartAnalysis';

function series(points: Array<{ x: number; y: number }>, overrides: Partial<AnalysisSeries> = {}): AnalysisSeries {
    return {
        key: 'test',
        label: '位移 x',
        xLabel: '时间 t',
        xUnit: 's',
        yUnit: 'm',
        color: '#3b82f6',
        points,
        timeAxis: true,
        ...overrides
    };
}

describe('量纲推导（禁止裸数）', () => {
    it('速度、加速度与功率的单位由量纲除法得到', () => {
        expect(divideUnits('m', 's')).toBe('m/s');
        expect(divideUnits('m/s', 's')).toBe('m/s²');
        expect(divideUnits('J', 's')).toBe('J/s');
        expect(divideUnits('m', '°')).toBe('m/°');
    });

    it('面积单位由量纲乘法得到，并会约去时间', () => {
        expect(multiplyUnits('m', 's')).toBe('m·s');
        expect(multiplyUnits('J', 's')).toBe('J·s');
        expect(multiplyUnits('m/s', 's')).toBe('m');
    });

    it('格式化始终带单位，越界显示占位符', () => {
        expect(formatQuantity(2.5, 'm/s')).toBe('2.5 m/s');
        expect(formatQuantity(null, 'm/s')).toBe('—');
    });
});

describe('任意位置读数与两点差值', () => {
    const s = series([
        { x: 0, y: 0 },
        { x: 1, y: 2 },
        { x: 2, y: 4 }
    ]);

    it('在线性区间内插值，越界返回 null 而不是夹取端点', () => {
        expect(sampleAt(s, 0.5)).toBeCloseTo(1, 12);
        expect(sampleAt(s, 1.5)).toBeCloseTo(3, 12);
        expect(sampleAt(s, -0.1)).toBeNull();
        expect(sampleAt(s, 2.1)).toBeNull();
    });

    it('两点差值给出 Δx、Δy 与带单位的割线斜率', () => {
        const delta = twoPointDelta(s, 0, 2);
        expect(delta.dx).toBe(2);
        expect(delta.dy).toBeCloseTo(4, 12);
        expect(delta.slope).toBeCloseTo(2, 12);
        expect(delta.slopeUnit).toBe('m/s');
    });
});

describe('切线斜率', () => {
    it('抛物线在 t 处的中心差分接近 2t', () => {
        const points = Array.from({ length: 101 }, (_, i) => {
            const t = i / 50;
            return { x: t, y: t * t };
        });
        const tangent = tangentSlope(series(points), 1);
        expect(tangent.method).toBe('central');
        expect(tangent.slope!).toBeCloseTo(2, 2);
        expect(tangent.unit).toBe('m/s');
    });

    it('越界时返回 null 而不是端点斜率', () => {
        const tangent = tangentSlope(series([{ x: 0, y: 0 }]), 5);
        expect(tangent.slope).toBeNull();
        expect(tangent.method).toBe('none');
    });
});

describe('曲线积分面积', () => {
    it('匀速 v=3 m/s 在 0~2 s 的位移积分为 6 m', () => {
        const v = series(
            [
                { x: 0, y: 3 },
                { x: 1, y: 3 },
                { x: 2, y: 3 }
            ],
            { yUnit: 'm/s' }
        );
        const area = integrateArea(v, 0, 2);
        expect(area.signedArea).toBeCloseTo(6, 12);
        expect(area.absArea).toBeCloseTo(6, 12);
        expect(area.unit).toBe('m');
    });

    it('梯形法对线性函数精确；负半轴使带符号面积减小而绝对面积增大', () => {
        const s = series([
            { x: 0, y: 0 },
            { x: 1, y: -2 },
            { x: 2, y: 0 }
        ]);
        const area = integrateArea(s, 0, 2);
        expect(area.signedArea).toBeCloseTo(-2, 12);
        expect(area.absArea).toBeCloseTo(2, 12);
        expect(area.unit).toBe('m·s');
    });
});

describe('线性拟合', () => {
    it('精确恢复斜率与截距，并给出 R²=1', () => {
        const points = Array.from({ length: 11 }, (_, i) => ({ x: i, y: 3 * i + 1 }));
        const fit = linearFit(series(points, { yUnit: 'N', xUnit: 'm' }))!;
        expect(fit.slope).toBeCloseTo(3, 10);
        expect(fit.intercept).toBeCloseTo(1, 10);
        expect(fit.r2).toBeCloseTo(1, 12);
        expect(fit.slopeUnit).toBe('N/m');
        expect(fit.interceptUnit).toBe('N');
    });

    it('样本少于 2 个返回 null', () => {
        expect(linearFit(series([{ x: 1, y: 1 }]))).toBeNull();
    });
});

describe('周期估计与降采样', () => {
    it('从正弦曲线估计周期等于输入周期', () => {
        const period = 2;
        const points = Array.from({ length: 401 }, (_, i) => {
            const t = (i / 400) * 8;
            return { x: t, y: Math.cos((2 * Math.PI * t) / period) };
        });
        const estimate = estimatePeriod(series(points))!;
        expect(estimate.period).toBeCloseTo(period, 2);
    });

    it('降采样保留端点与峰谷，且不改变原始样本', () => {
        const points = Array.from({ length: 5000 }, (_, i) => ({ x: i, y: Math.sin(i / 7) * 100 }));
        const display = downsampleForDisplay(points, 100);
        expect(display.length).toBeLessThan(250);
        expect(display[0]).toEqual(points[0]);
        expect(display.at(-1)).toEqual(points.at(-1));
        const drawn = new Set(display);
        const maxPoint = points.reduce((best, point) => (point.y > best.y ? point : best), points[0]!);
        expect(drawn.has(maxPoint)).toBe(true);
    });

    it('裁剪区间端点由插值补齐', () => {
        const s = series([
            { x: 0, y: 0 },
            { x: 2, y: 4 }
        ]);
        expect(clipSeries(s, 0.5, 1.5)).toEqual([
            { x: 0.5, y: 1 },
            { x: 1.5, y: 3 }
        ]);
    });
});

describe('理论值与实验值对照', () => {
    it('相对误差与容差判定', () => {
        const result = compareTheory('周期', 's', 2, 2.04, 0.05);
        expect(result.relativeError).toBeCloseTo(0.02, 12);
        expect(result.withinTolerance).toBe(true);

        const bad = compareTheory('周期', 's', 2, 2.2, 0.05);
        expect(bad.withinTolerance).toBe(false);
    });

    it('理论值为 0 时不伪造 0% 相对误差', () => {
        expect(compareTheory('零点', 'm', 0, 0).relativeError).toBeNull();
        expect(compareTheory('零点', 'm', 0, 1).relativeError).toBeNull();
    });
});
