import { describe, it, expect } from 'vitest';
import { PhotoelectricModel } from '../../src/models/photoelectric.js';
import type { PhysicsProblem } from '../../src/types/problem.js';

const model = new PhotoelectricModel();

function makeProblem(
    overrides: {
        workFunction?: number;
        freqMinTHz?: number;
        freqMaxTHz?: number;
    } = {}
): PhysicsProblem {
    const { workFunction = 2.3, freqMinTHz, freqMaxTHz } = overrides;
    const pc: { workFunction: number; freqMinTHz?: number; freqMaxTHz?: number } = { workFunction };
    if (freqMinTHz !== undefined) pc.freqMinTHz = freqMinTHz;
    if (freqMaxTHz !== undefined) pc.freqMaxTHz = freqMaxTHz;
    return {
        id: 'pe-test',
        model: 'photoelectric',
        bodies: [
            { id: 'electron', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: { photoelectric: pc },
        environment: {},
        timeConfig: { duration: 1, sampleCount: 10 }
    };
}

describe('PhotoelectricModel', () => {
    it('模型元数据正确', () => {
        expect(model.modelType).toBe('photoelectric');
        expect(model.name).toBe('光电效应');
    });

    it('钠 (W₀=2.28eV) → 极限频率 ≈ 555 THz', () => {
        const r = model.solve(makeProblem({ workFunction: 2.28 }));
        const nu0 = r.diagnostics.maxValues.thresholdFrequency_THz;
        expect(nu0).toBeCloseTo(555, -1); // 误差 ±10
    });

    // SI 定义值独立于求解器和诊断输出；THz × h/e 得到 V。
    const voltsPerTHz = (6.62607015e-34 / 1.602176634e-19) * 1e12;

    it('低于极限频率时，两条曲线缺值，而不是把截止电压写成 0', () => {
        const workFunction = 2.5;
        const expectedThreshold = workFunction / voltsPerTHz;
        expect(expectedThreshold).toBeGreaterThan(500);
        const r = model.solve(makeProblem({ workFunction, freqMinTHz: 100, freqMaxTHz: 500 }));
        expect(r.diagnostics.maxValues.thresholdFrequency_THz).toBeCloseTo(expectedThreshold, 6);
        expect(r.charts.x_t).toMatchObject({ xUnit: 'THz', yUnit: 'V', points: [] });
        expect(r.charts.y_t).toMatchObject({ xUnit: 'THz', yUnit: 'eV', points: [] });
    });

    it('超过极限频率时，截止电压与初动能各有读数，且满足 e·U_c = E_k', () => {
        const workFunction = 2;
        const min = 500;
        const max = 1500;
        const r = model.solve(makeProblem({ workFunction, freqMinTHz: min, freqMaxTHz: max }));
        const voltage = r.charts.x_t!.points;
        const energy = r.charts.y_t!.points;
        expect(voltage).toHaveLength(201);
        expect(energy).toHaveLength(voltage.length);
        for (const [i, sample] of voltage.entries()) {
            const freq = min + (i * (max - min)) / 200;
            const expected = voltsPerTHz * freq - workFunction;
            expect(sample.x).toBe(freq);
            expect(sample.y).toBeGreaterThan(0);
            expect(sample.y).toBeCloseTo(expected, 4);
            expect(energy[i]).toEqual(sample);
        }
        const slope = (voltage.at(-1)!.y - voltage[0]!.y) / (max - min);
        expect(slope).toBeCloseTo(voltsPerTHz, 6);
    });

    it('逸出功越大, 极限频率越高 (正相关)', () => {
        const r1 = model.solve(makeProblem({ workFunction: 2.0 }));
        const r2 = model.solve(makeProblem({ workFunction: 4.0 }));
        expect(r2.diagnostics.maxValues.thresholdFrequency_THz).toBeGreaterThan(
            r1.diagnostics.maxValues.thresholdFrequency_THz
        );
    });

    it('h/e 常量验证', () => {
        const r = model.solve(makeProblem({ workFunction: 2.5 }));
        const h = 6.626e-34,
            e = 1.602e-19;
        expect(r.diagnostics.maxValues.h_over_e).toBeCloseTo(h / e, 17);
    });

    it('summary 包含逸出功和极限频率', () => {
        const r = model.solve(makeProblem({ workFunction: 2.3 }));
        expect(r.explanation.summary).toContain('W₀=');
        expect(r.explanation.summary).toContain('ν₀=');
    });

    it('占位轨迹覆盖 timeConfig 时长，供 2D/3D 播放时间轴使用', () => {
        const r = model.solve(makeProblem()); // duration 1, sampleCount 10
        const trajectory = r.trajectories[0]!;
        expect(trajectory).toHaveLength(11);
        expect(trajectory[0]!.t).toBe(0);
        expect(trajectory[trajectory.length - 1]!.t).toBeCloseTo(1, 9);
        // 轨迹只是时间基准，不是电子确定轨迹：所有位置保持在阴极原点
        expect(trajectory.every(p => p.position.x === 0 && p.position.y === 0)).toBe(true);
    });
});

describe('PhotoelectricModel · 曲线 x 必须升序 (#159 批次 F-2)', () => {
    it('freqMin > freqMax 时曲线仍是升序 (旧版直接采样 ⇒ x 降序, 渲染 interpSeries 会静默插错)', () => {
        const result = model.solve(makeProblem({ workFunction: 2.3, freqMinTHz: 1500, freqMaxTHz: 500 }));
        for (const key of ['x_t', 'y_t'] as const) {
            const pts = result.charts[key]!.points;
            expect(pts.length).toBeGreaterThan(1);
            for (let i = 1; i < pts.length; i++) {
                expect(pts[i]!.x).toBeGreaterThan(pts[i - 1]!.x);
            }
        }
    });

    it('正常区间下曲线覆盖 [ν₀, ν_max] 且末点与解析式一致', () => {
        const result = model.solve(makeProblem({ workFunction: 2.3, freqMinTHz: 300, freqMaxTHz: 1500 }));
        const ek = result.charts.y_t!.points;
        const uc = result.charts.x_t!.points;
        expect(ek[0]!.x).toBeGreaterThanOrEqual(result.diagnostics.maxValues.thresholdFrequency_THz! - 1);
        expect(ek[ek.length - 1]!.x).toBeCloseTo(1500, 3);
        // E_k (eV) 与 U_c (V) 数值相同 (E_k = e·U_c)
        expect(uc[uc.length - 1]!.y).toBeCloseTo(ek[ek.length - 1]!.y, 4);
        expect(ek[ek.length - 1]!.y).toBeCloseTo(4.135667696e-3 * 1500 - 2.3, 3);
    });
});
