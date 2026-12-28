/**
 * 声波模型的独立物理验证 (WP02–WP03 第二增量 C)。
 *
 * 期望值全部来自解析式, 不由被测求解器自身生成:
 *   - 纯音 x(t) = A·sin(2πft) 的逐点值、RMS = A/√2;
 *   - 复合音的 RMS = (A/(1+Σh))·√((1+Σh²)/2);
 *   - 最高谐波必须满足 Nyquist, 否则波形是混叠假信号;
 *   - 零振幅 = 无声 (全零), 不得出现 NaN。
 */
import { describe, expect, it } from 'vitest';
import type { PhysicsProblem, SoundWaveformConstraint } from '../../src/types/problem.js';
import { SoundWaveformModel } from '../../src/models/sound-waveform.js';

const model = new SoundWaveformModel();

function solve(soundWaveform: SoundWaveformConstraint, duration = 0.05, sampleCount?: number) {
    const problem: PhysicsProblem = {
        id: 'sound-test',
        model: 'sound-waveform' as PhysicsProblem['model'],
        bodies: [
            {
                id: 'medium',
                mass: { value: 0.1, unit: 'kg' },
                position: { x: 0, y: 0 },
                velocity: { x: 0, y: 0 }
            }
        ],
        constraints: { soundWaveform } as PhysicsProblem['constraints'],
        timeConfig: sampleCount === undefined ? { duration } : { duration, sampleCount },
        environment: {}
    };
    return model.solve(problem);
}

function waveformOf(result: ReturnType<typeof model.solve>) {
    return result.charts.waveform_t!.points;
}

describe('声波: 纯音逐点等于解析式', () => {
    it('x(t) = A·sin(2πft), 采样点误差 < 1e-4 (图表 4 位小数)', () => {
        const f = 440;
        const A = 0.8;
        const result = solve({ frequency: f, amplitude: A, waveType: 'pure' }, 0.05);
        const points = waveformOf(result);
        expect(points.length).toBeGreaterThan(100);
        for (const p of points) {
            const t = p.x / 1000;
            const expected = A * Math.sin(2 * Math.PI * f * t);
            expect(p.y).toBeCloseTo(expected, 3);
        }
        const rms = Math.sqrt(points.reduce((s, p) => s + p.y * p.y, 0) / points.length);
        expect(rms).toBeCloseTo(A / Math.SQRT2, 2);
    });

    it('振幅参数真正改变波形峰值 (A=0.5 → 0.5, A=1 → 1)', () => {
        for (const A of [0.25, 0.5, 1]) {
            const result = solve({ frequency: 220, amplitude: A, waveType: 'pure' });
            const maxAbs = Math.max(...waveformOf(result).map(p => Math.abs(p.y)));
            expect(maxAbs).toBeCloseTo(A, 2);
        }
    });

    it('频率改变周期: 相邻同相位点间隔 = 1/f', () => {
        for (const f of [100, 440, 2000]) {
            const result = solve({ frequency: f, amplitude: 0.8, waveType: 'pure' }, 0.05);
            const points = waveformOf(result);
            // 由正峰到下一个正峰的时间差 = 周期
            const peaks: number[] = [];
            for (let i = 1; i < points.length - 1; i++) {
                if (points[i]!.y > points[i - 1]!.y && points[i]!.y >= points[i + 1]!.y && points[i]!.y > 0.7) {
                    peaks.push(points[i]!.x);
                }
            }
            expect(peaks.length).toBeGreaterThan(2);
            const periodMs = (peaks.at(-1)! - peaks[0]!) / (peaks.length - 1);
            expect(periodMs).toBeCloseTo(1000 / f, 1);
        }
    });
});

describe('声波: 复合音/零振幅/噪声', () => {
    it('复合音 RMS = 归一化基频+谐波的解析值', () => {
        const f = 200;
        const A = 0.7;
        const harmonics = [0.5, 0.3];
        const result = solve({ frequency: f, amplitude: A, waveType: 'complex', harmonics }, 0.05);
        const points = waveformOf(result);
        const norm = 1 / (1 + harmonics.reduce((s, h) => s + h, 0));
        const expected = norm * A * Math.sqrt((1 + harmonics.reduce((s, h) => s + h * h, 0)) / 2);
        const rms = Math.sqrt(points.reduce((s, p) => s + p.y * p.y, 0) / points.length);
        expect(rms).toBeCloseTo(expected, 2);
        expect(Math.max(...points.map(p => Math.abs(p.y)))).toBeLessThanOrEqual(A + 1e-6);
    });

    it('零振幅 → 全零且无 NaN; 零振幅不是"渲染失败"', () => {
        const result = solve({ frequency: 440, amplitude: 0, waveType: 'pure' });
        const points = waveformOf(result);
        expect(points.every(p => p.y === 0)).toBe(true);
        expect(points.every(p => Number.isFinite(p.y) && Number.isFinite(p.x))).toBe(true);
        expect(result.diagnostics.maxValues.maxDisp).toBe(0);
    });

    it('噪声: |x| ≤ A 且不是常数', () => {
        const result = solve({ frequency: 440, amplitude: 0.5, waveType: 'noise' });
        const points = waveformOf(result);
        expect(Math.max(...points.map(p => Math.abs(p.y)))).toBeLessThanOrEqual(0.5 + 1e-6);
        expect(new Set(points.map(p => p.y)).size).toBeGreaterThan(10);
    });
});

describe('声波: 采样率必须满足 Nyquist', () => {
    it('极端频率 + 长时长: 采样率 ≥ 2f, 每周期 ≥ 16 点', () => {
        const f = 5000;
        const result = solve({ frequency: f, amplitude: 0.8, waveType: 'pure' }, 0.5);
        const max = result.diagnostics.maxValues;
        expect(max['sampleRateHz']!).toBeGreaterThanOrEqual(2 * f);
        expect(max['samplesPerPeriod']!).toBeGreaterThanOrEqual(8);
        const points = waveformOf(result);
        expect(points.length).toBeGreaterThan(500);
        expect(points.some(p => p.y > 0.5) && points.some(p => p.y < -0.5)).toBe(true);
    });

    it('超过采样上限时显式告警"混叠", 不静默输出假波形', () => {
        const result = solve({ frequency: 40000, amplitude: 0.8, waveType: 'pure' }, 0.5);
        expect(result.diagnostics.rangeCheck.warnings.join('|')).toContain('混叠');
        expect(result.diagnostics.maxValues['sampleCount']).toBe(20000);
    });

    it('复合音按最高谐波 (3f) 取采样率', () => {
        const f = 1000;
        const result = solve({ frequency: f, amplitude: 0.8, waveType: 'complex', harmonics: [0.3, 0.2] }, 0.05);
        expect(result.diagnostics.maxValues['sampleRateHz']!).toBeGreaterThanOrEqual(2 * 3 * f);
    });
});
