import { describe, expect, it } from 'vitest';
import { buildAnalysisCsv } from '../../src/analysis/analysisExport';
import type { AnalysisSeries } from '../../src/analysis/chartAnalysis';
import { integrateArea, linearFit, twoPointDelta } from '../../src/analysis/chartAnalysis';

const series: AnalysisSeries = {
    key: 'x_t',
    label: '水平位移 x',
    xLabel: '时间 t',
    xUnit: 's',
    yUnit: 'm',
    color: '#3b82f6',
    points: [
        { x: 0, y: 0 },
        { x: 1, y: 20 },
        { x: 2, y: 40 }
    ],
    timeAxis: true
};

describe('分析 CSV 导出', () => {
    const csv = buildAnalysisCsv(
        {
            sceneId: 'projectile',
            series: [series],
            cursorX: 1,
            delta: [{ series, delta: twoPointDelta(series, 0, 2) }],
            integrals: [{ series, integral: integrateArea(series, 0, 2) }],
            fits: [{ series, fit: linearFit(series)! }],
            theory: [
                {
                    label: '飞行时间',
                    unit: 's',
                    theoretical: 2.02,
                    measured: 2.02,
                    relativeError: 0
                }
            ],
            records: [{ v0: '20', measured: '40' }],
            recordFields: [
                { key: 'v0', label: '初速度', unit: 'm/s' },
                { key: 'measured', label: '射程', unit: 'm' }
            ]
        },
        '2026-01-01T00:00:00.000Z'
    );

    it('表头逐列带单位，不出现裸数', () => {
        expect(csv).toContain('水平位移 x (m)\n0,0');
        expect(csv).toContain('初速度 (m/s),射程 (m)');
        expect(csv).toContain('20,40');
    });

    it('差值/积分/拟合各自带推导单位', () => {
        expect(csv).toContain('两点差值,水平位移 x Δ,40,m,Δ时间 t=2 s');
        expect(csv).toContain('割线斜率,水平位移 x 对 时间 t,20,m/s,');
        expect(csv).toContain('曲线积分,∫水平位移 x d时间 t,40,m·s');
        expect(csv).toContain('线性拟合,水平位移 x ~ 时间 t 斜率,20,m/s,R²=1');
    });

    it('理论对照与元信息完整', () => {
        expect(csv).toContain('# scene: projectile');
        expect(csv).toContain('# === 理论值 / 实验值对照 ===');
        expect(csv).toContain('飞行时间,2.02,2.02,0,0%,s');
    });
});
