/**
 * 测量工具箱的真实物理来源 (WP05)
 *
 * 旧实现的光电门是「用门在屏幕上的横坐标和播放进度百分比比大小」——那条链路
 * 与引擎、相机、器材全都无关。这里钉住新的口径：
 *   - 穿越时刻由引擎轨迹世界坐标在运动轴上的符号变化插值求出；
 *   - 速度取引擎速度序列在该时刻的插值；
 *   - 两门间距、Δt、加速度、平均速度全部由上述真实量导出。
 */
import { describe, it, expect } from 'vitest';
import {
    analyzeGateCrossings,
    dualGateResult,
    measureSpan,
    motionAxisOf,
    type MeasureSample
} from '../../src/components/simulation3d/stageMeasure';

/** 生成 x 方向匀加速运动的采样：x = x0 + v0 t + a t²/2 */
function accelerateSamples(x0: number, v0: number, a: number, duration: number, steps = 121): MeasureSample[] {
    const dt = duration / (steps - 1);
    return Array.from({ length: steps }, (_, i) => {
        const t = i * dt;
        return {
            t,
            world: { x: x0 + v0 * t + 0.5 * a * t * t, y: 0, z: 0 },
            speed: Math.abs(v0 + a * t)
        };
    });
}

describe('光电门穿越分析', () => {
    const samples = accelerateSamples(0, 1, 2, 3); // a = 2 m/s²
    const axis = motionAxisOf(samples);

    it('运动轴由首末位移确定', () => {
        expect(axis).not.toBeNull();
        expect(axis!.x).toBeCloseTo(1, 6);
        expect(axis!.y).toBeCloseTo(0, 6);
    });

    it('穿越时刻与解析解一致（x(t)=v₀t+at²/2 反解）', () => {
        const gateAt = 4; // 4 = t + t² → t = (−1+√17)/2 ≈ 1.5615 s
        const expected = (-1 + Math.sqrt(17)) / 2;
        const [crossing] = analyzeGateCrossings(samples, [{ id: 'A', world: { x: gateAt, y: 0, z: 0 } }], axis);
        expect(crossing!.valid).toBe(true);
        expect(crossing!.t).toBeCloseTo(expected, 2);
        // 该时刻引擎速率 = v₀ + a t
        expect(crossing!.speed).toBeCloseTo(1 + 2 * expected, 1);
    });

    it('门落在轨迹范围外 → valid=false，不编造读数', () => {
        const [crossing] = analyzeGateCrossings(samples, [{ id: 'A', world: { x: 999, y: 0, z: 0 } }], axis);
        expect(crossing!.valid).toBe(false);
        expect(Number.isNaN(crossing!.t)).toBe(true);
    });

    it('双门结果由真实穿越导出 Δt / a / 平均速度', () => {
        const gateA = 2;
        const gateB = 7;
        const crossings = analyzeGateCrossings(
            samples,
            [
                { id: 'A', world: { x: gateA, y: 0, z: 0 } },
                { id: 'B', world: { x: gateB, y: 0, z: 0 } }
            ],
            axis
        );
        const dual = dualGateResult(crossings[0], crossings[1], gateB - gateA);
        expect(dual.valid).toBe(true);
        // Δv/Δt 应该逼近设定的 a = 2 m/s²
        expect(dual.accel).toBeCloseTo(2, 1);
        expect(dual.averageSpeed).toBeCloseTo((gateB - gateA) / dual.deltaT, 6);
    });

    it('缺门或缺轴时结果无效（不出现 Infinity 读数）', () => {
        const dual = dualGateResult(undefined, undefined, 1);
        expect(dual.valid).toBe(false);
        expect(Number.isNaN(dual.accel)).toBe(true);
        expect(motionAxisOf([samples[0]!])).toBeNull();
    });
});

describe('测量尺真实距离', () => {
    it('世界距离按 rig 的米/世界单位换算', () => {
        const span = measureSpan({ x: 0, y: 0, z: 0 }, { x: 2, y: 1.5, z: 0 }, 0.5);
        expect(span.lengthM).toBeCloseTo(2.5 * 0.5, 9);
        expect(span.dxM).toBeCloseTo(2 * 0.5, 9);
        expect(span.dyM).toBeCloseTo(1.5 * 0.5, 9);
        expect(span.angleDeg).toBeCloseTo((Math.atan2(1.5, 2) * 180) / Math.PI, 6);
    });

    it('尺子读数与像素无关：同样的世界端点，换算比例变则读数变', () => {
        const a = { x: 1, y: 1, z: 0 };
        const b = { x: 4, y: 1, z: 0 };
        expect(measureSpan(a, b, 1).lengthM).toBeCloseTo(3, 9);
        expect(measureSpan(a, b, 0.16).lengthM).toBeCloseTo(0.48, 9);
    });
});
