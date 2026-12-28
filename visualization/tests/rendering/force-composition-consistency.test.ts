/**
 * 力的合成全程一致性回归 (WP02–WP03 第二增量 A)。
 *
 * 审计事故: 默认帧画布按扫掠角 0° 画出共线分力 (F=7 N), HUD/公式却按用户设定
 * θ=90° 标注, 同一屏并列「cos90°」与「7.000 N」。
 *
 * 这里锁住: 0°/90°/180° 的解析值 7/5/1 N; 全程「扫掠角 = 引擎 = 2D = 3D = HUD =
 * 公式」一致; 扫掠角与用户设定角两个口径显式区分且不混用。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { chartsOf, solveProblem } from 'physics-core';
import { force_compositionScene } from '../../src/scenes/scenes/mechanics/force-composition';
import { forceCompositionReadouts, drawForceCompositionScene } from '../../src/rendering/chapter3Scenes';
import { forceCompositionRig } from '../../src/components/simulation3d/rigs/forceCompositionRig';
import type { ForceCompositionHandles } from '../../src/components/simulation3d/rigs/forceCompositionRig';
import { createRecordingCanvas } from '../utils/canvasMock';

const params = { f1: 3, f2: 4, angleDeg: 90, duration: 1 };
const result = solveProblem(force_compositionScene.buildProblem(params));

/** 解析式 (独立于引擎实现): F = √(F1²+F2²+2F1F2cosθ) */
function analytic(angleDeg: number): number {
    const rad = (angleDeg * Math.PI) / 180;
    return Math.sqrt(3 * 3 + 4 * 4 + 2 * 3 * 4 * Math.cos(rad));
}

/** 引擎扫掠角关于时间的定义: fold(θ₀ + 360°·t/T) */
function expectedSweep(timeS: number): number {
    const wrapped = (((params.angleDeg + (360 * timeS) / params.duration) % 360) + 360) % 360;
    return wrapped <= 180 ? wrapped : 360 - wrapped;
}

beforeAll(() => {
    // result 在模块加载时求解一次, 断言只读它
    expect(result.trajectories.length).toBe(1);
});

describe('力的合成: 特征夹角的解析值', () => {
    it('F1=3N, F2=4N 在 0°/90°/180° 分别为 7N / 5N / 1N', () => {
        expect(analytic(0)).toBeCloseTo(7, 10);
        expect(analytic(90)).toBeCloseTo(5, 10);
        expect(analytic(180)).toBeCloseTo(1, 10);
    });

    it('关键帧与 F-θ 曲线给出同一组特征值', () => {
        const at = (deg: number) => {
            const kf = result.keyframes.find(k => k.description.includes(`θ=${deg}°`));
            return kf?.description.match(/F=([\d.]+)N/)?.[1];
        };
        expect(Number(at(0))).toBeCloseTo(7, 6);
        expect(Number(at(90))).toBeCloseTo(5, 6);
        expect(Number(at(180))).toBeCloseTo(1, 6);

        const curve = chartsOf(result, 'force-composition')!.F_theta!.points;
        const valueAt = (deg: number) =>
            curve.reduce((best, p) => (Math.abs(p.x - deg) < Math.abs(best.x - deg) ? p : best)).y;
        expect(valueAt(0)).toBeCloseTo(7, 6);
        expect(valueAt(90)).toBeCloseTo(5, 6);
        expect(valueAt(180)).toBeCloseTo(1, 6);
    });

    it('不变量: |F1−F2| ≤ F(θ) ≤ F1+F2, 且随夹角单调不增', () => {
        const values = Array.from({ length: 181 }, (_, i) => analytic(i));
        for (const f of values) {
            expect(f).toBeGreaterThanOrEqual(1 - 1e-12);
            expect(f).toBeLessThanOrEqual(7 + 1e-12);
        }
        for (let i = 1; i < values.length; i++) expect(values[i]!).toBeLessThanOrEqual(values[i - 1]! + 1e-12);
    });
});

describe('力的合成: 全程扫掠角 / 引擎 / 读数一致', () => {
    it('每个采样点: 扫掠角、合力大小、合力方向都与解析式一致', () => {
        const track = result.trajectories[0]!;
        for (const p of track) {
            const sweep = expectedSweep(p.t);
            expect(p.velocity.x).toBeCloseTo(sweep, 6);
            expect(p.velocity.y).toBeCloseTo(analytic(sweep), 6);
            const expectedDir =
                (Math.atan2(4 * Math.sin((sweep * Math.PI) / 180), 3 + 4 * Math.cos((sweep * Math.PI) / 180)) * 180) /
                Math.PI;
            expect((Math.atan2(p.position.y, p.position.x) * 180) / Math.PI).toBeCloseTo(expectedDir, 6);
        }
    });

    it('t=0 的默认帧就是用户设定角度 (θ₀=90° → 5 N), 不再是 0° 共线', () => {
        const first = result.trajectories[0]![0]!;
        expect(first.velocity.x).toBeCloseTo(90, 6);
        expect(first.velocity.y).toBeCloseTo(5, 6);
        const read = forceCompositionReadouts(params, result, 0);
        expect(read.source).toBe('engine');
        expect(read.sweepAngleDeg).toBeCloseTo(90, 6);
        expect(read.magnitude).toBeCloseTo(5, 6);
        expect(read.angleDeg).toBe(90);
        expect(read.magnitudeAtAngle).toBeCloseTo(5, 6);
    });

    it('扫掠角与设定角是两个口径: 0.75T 扫到 0° (7 N), 设定角仍是 90°', () => {
        const read = forceCompositionReadouts(params, result, 0.75);
        expect(read.sweepAngleDeg).toBeCloseTo(0, 6);
        expect(read.magnitude).toBeCloseTo(7, 6);
        expect(read.angleDeg).toBe(90);
        expect(read.magnitudeAtAngle).toBeCloseTo(5, 6);
    });

    it('2D 板书: 公式/HUD/信息条同源, 不再并列 cos90° 与 7.000 N', () => {
        const rec = createRecordingCanvas({ width: 1000, height: 600 });
        drawForceCompositionScene({
            ctx: rec.ctx,
            width: 1000,
            height: 600,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const all = rec.texts.join(' | ');
        expect(all).toContain('cos90°');
        expect(all).toContain('5.000 N');
        expect(all).not.toContain('7.000 N');
        expect(all).toContain('设定 θ₀=90°');
        expect(all).toContain('θ=90°');
        expect(all).toContain('F₀(θ₀)');
    });

    it('2D 板书在 0° 帧按引擎写 cos0° / 7.000 N, 并保留设定角', () => {
        const rec = createRecordingCanvas({ width: 1000, height: 600 });
        drawForceCompositionScene({
            ctx: rec.ctx,
            width: 1000,
            height: 600,
            isDark: false,
            params,
            simulationResult: result,
            currentTime: 0.75
        });
        const all = rec.texts.join(' | ');
        expect(all).toContain('cos0°');
        expect(all).toContain('7.000 N');
        expect(all).toContain('设定 θ₀=90°');
        expect(all).toContain('θ=0°');
    });
});

describe('力的合成 3D: 箭头长度与方向满足矢量合成', () => {
    const dirOf = (arrow: THREE.ArrowHelper) =>
        new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion).normalize();

    it('两端分力夹角等于引擎扫掠角, 合力等于两分力矢量和', () => {
        const scene = new THREE.Scene();
        const built = forceCompositionRig.buildEquipment(scene, params, result);
        const h = built.handles as ForceCompositionHandles;
        const scale = 0.18;

        for (const time of [0, 0.25, 0.5, 0.75]) {
            forceCompositionRig.onAnimate!(h, { time, params, result } as never);
            const sweep = expectedSweep(time);
            const d1 = dirOf(h.arrow1);
            const d2 = dirOf(h.arrow2);
            const included = (Math.acos(Math.min(1, Math.max(-1, d1.dot(d2)))) * 180) / Math.PI;
            expect(included).toBeCloseTo(sweep, 4);

            const sum = d1.clone().multiplyScalar(3).add(d2.clone().multiplyScalar(4));
            const resMag = analytic(sweep);
            expect(sum.length()).toBeCloseTo(resMag, 6);
            const dRes = dirOf(h.arrowResult);
            expect(dRes.dot(sum.clone().normalize())).toBeCloseTo(1, 4);
            // 画面箭头长度 = 力的大小 × 世界比例 (合力箭头画的是引擎值)
            expect(h.arrowResult.cone.position.y).toBeCloseTo(resMag * scale, 4);
            expect(h.arrow1.cone.position.y).toBeCloseTo(3 * scale, 4);
            expect(h.arrow2.cone.position.y).toBeCloseTo(4 * scale, 4);
        }
    });
});
