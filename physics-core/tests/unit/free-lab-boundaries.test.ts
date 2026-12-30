import { describe, it, expect } from 'vitest';
import { FREE_LAB_CONFIG_CODEC, buildFreeLabScene, createFreeLabPlayback, runFreeLab } from '../../src/index.js';
import type { ExperimentSimulation, FreeLabConfig } from '../../src/index.js';
import { SolverUnavailableError } from '../../src/errors/index.js';

/**
 * WP07 增量 2（fix1）— 两条"可证伪"的边界测试
 *
 * D2：**渲染适配器与求解器身份无关**。换算法后画面必须仍然能画，这是八层分离里
 *     "Solver 不知道 Rendering"的结构性保证。这里的用例不是"跑通就行"，而是
 *     ① 三种算法的结果都能产出同构图元；② 图元位置取自**传入**的时间帧；
 *     ③ 适配器**不读** `meta.solver`（把 solver 做成访问即失败的金丝雀）。
 *     把 `buildFreeLabScene` 改回"只接受 analytical"（抛错或返回空图元），
 *     ①② 会立刻变红；改成"读 meta.solver 决定画不画"，③ 会立刻变红。
 *
 * D6：**能量图与 substeps 口径**。UI 的能量图必须用默认 `substeps = 1` 的结果
 *     （即 `runFreeLab(config)`），否则画面与诊断、与"默认算法"的读数对不上。
 *     另锁 e = 1 弹跳的能量漂移是 O(h) 量级、`conserved = false` 且必须带告警。
 */

const FIXED_TIME = '1970-01-01T00:00:00.000Z';

/** 弹簧振子：解析分支（axis-1d）可用，因此三种算法都能跑同一份配置 */
function springConfig(): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.normalize({
        title: '边界：弹簧振子',
        bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
        environment: {
            gravity: { enabled: false, value: 0 },
            ground: { enabled: false, y: 0, friction: 0, restitution: 0 }
        },
        collisions: { enabled: false, restitution: 0 },
        time: { duration: Math.PI, sampleCount: 60 }
    });
}

/** e = 1 弹跳：从 5 m 静止下落，落地完全弹性反弹（解析分支必须拒绝此配置） */
function bounceConfig(): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.normalize({
        title: '边界：完全弹性弹跳',
        bodies: [{ id: 'ball', mass: 1, radius: 0.2, position: { x: 0, y: 5 }, velocity: { x: 0, y: 0 } }],
        environment: {
            gravity: { enabled: true, value: 9.8 },
            ground: { enabled: true, y: 0, friction: 0, restitution: 1 }
        },
        collisions: { enabled: false, restitution: 0 },
        time: { duration: 4, sampleCount: 400 }
    });
}

describe('WP07-2 边界：渲染适配器与求解器身份无关', () => {
    it('解析 / Euler / RK4 的结果都能被渲染，且图元结构一致', () => {
        const config = springConfig();
        const analytical = runFreeLab(config, { timestamp: FIXED_TIME });
        const euler = runFreeLab(config, { solver: 'euler', timestamp: FIXED_TIME });
        const rk4 = runFreeLab(config, { solver: 'rk4', timestamp: FIXED_TIME });

        const base = buildFreeLabScene(config, analytical);
        expect(base.dynamic.length).toBeGreaterThan(0);

        for (const simulation of [euler, rk4]) {
            // 前提：确实是"别的算法"（否则这条测试没在测换算法后的渲染）
            expect(simulation.meta.solver).not.toBe('analytical');
            const scene = buildFreeLabScene(config, simulation);
            // 图元种类与 id 完全相同（位置随算法不同，属于预期）
            expect(scene.geometry.map(p => ({ kind: p.kind, id: p.id }))).toEqual(
                base.geometry.map(p => ({ kind: p.kind, id: p.id }))
            );
            expect(scene.dynamic.map(p => ({ kind: p.kind, id: p.id }))).toEqual(
                base.dynamic.map(p => ({ kind: p.kind, id: p.id }))
            );
            // 视野按各自轨迹算，允许差异但不允许塌缩成空场景
            expect(scene.viewport.maxX).toBeGreaterThan(scene.viewport.minX);
            expect(scene.viewport.maxY).toBeGreaterThan(scene.viewport.minY);
        }
    });

    it('图元位置取自传入结果的时间帧，而不是适配器自己重算', () => {
        const config = springConfig();
        const euler = runFreeLab(config, { solver: 'euler', timestamp: FIXED_TIME });
        const controller = createFreeLabPlayback(config, euler);
        const half = euler.meta.duration / 2;
        controller.seek(half);
        const frame = controller.frame();

        const scene = buildFreeLabScene(config, euler, frame);
        const circle = scene.dynamic.find(primitive => primitive.id === 'body:b1');
        expect(circle?.kind).toBe('circle');
        if (circle?.kind !== 'circle') throw new Error('未找到物体图元');

        const expected = frame.bodies.find(body => body.bodyId === 'b1');
        expect(expected).toBeDefined();
        expect(circle.center.x).toBeCloseTo(expected!.position.x, 12);
        expect(circle.center.y).toBeCloseTo(expected!.position.y, 12);

        // 同一时刻的解析解与 Euler 解确实不同 → 上图确实用的是 Euler 结果
        const analytical = runFreeLab(config, { timestamp: FIXED_TIME });
        const analyticalController = createFreeLabPlayback(config, analytical);
        analyticalController.seek(half);
        const analyticalFrame = analyticalController.frame();
        const analyticalX = analyticalFrame.bodies.find(body => body.bodyId === 'b1')!.position.x;
        expect(Math.abs(expected!.position.x - analyticalX)).toBeGreaterThan(1e-4);
    });

    it('适配器不读 meta.solver（把 solver 做成访问即失败的金丝雀）', () => {
        const config = springConfig();
        const euler = runFreeLab(config, { solver: 'euler', timestamp: FIXED_TIME });

        let solverRead = false;
        const meta = { ...euler.meta };
        Object.defineProperty(meta, 'solver', {
            get() {
                solverRead = true;
                return 'euler';
            }
        });
        const guarded: ExperimentSimulation = { ...euler, meta };

        const scene = buildFreeLabScene(config, guarded);
        expect(scene.dynamic.length).toBeGreaterThan(0);
        expect(solverRead).toBe(false);
    });
});

describe('WP07-2 边界：能量图 / 诊断的 substeps 口径', () => {
    it('默认 substeps = 1；能量图末点与诊断末值一致（UI 必须用默认口径）', () => {
        const config = springConfig();
        const byDefault = runFreeLab(config, { timestamp: FIXED_TIME });
        const explicitOne = runFreeLab(config, { substeps: 1, timestamp: FIXED_TIME });

        expect(byDefault.meta.substeps).toBe(1);
        expect(byDefault.charts.energy_t).toEqual(explicitOne.charts.energy_t);
        expect(byDefault.diagnostics.energy).toEqual(explicitOne.diagnostics.energy);

        const energyChart = byDefault.charts.energy_t;
        const lastPoint = energyChart.points[energyChart.points.length - 1];
        expect(lastPoint.y).toBeCloseTo(byDefault.diagnostics.energy.final, 10);
    });

    it('数值分支提高 substeps 必须显式传入，且会改变图表；解析分支不使用 substeps', () => {
        const config = springConfig();
        const eulerCoarse = runFreeLab(config, { solver: 'euler', substeps: 1, timestamp: FIXED_TIME });
        const eulerFine = runFreeLab(config, { solver: 'euler', substeps: 8, timestamp: FIXED_TIME });

        expect(eulerFine.meta.substeps).toBe(8);
        expect(eulerFine.charts.energy_t).not.toEqual(eulerCoarse.charts.energy_t);

        // 解析分支不积分、不使用 substeps：结果与默认逐位一致，且明确告警
        const analyticalDefault = runFreeLab(config, { timestamp: FIXED_TIME });
        const analyticalWithSubsteps = runFreeLab(config, { substeps: 8, timestamp: FIXED_TIME });
        expect(analyticalWithSubsteps.tracks).toEqual(analyticalDefault.tracks);
        expect(analyticalWithSubsteps.warnings.some(w => w.includes('解析分支不使用 substeps'))).toBe(true);
    });

    it('e = 1 弹跳：能量漂移 O(h) 量级、conserved = false 且必须带告警', () => {
        const config = bounceConfig();
        const E0 = 1 * 9.8 * 5; // 手算：m·g·y₀ = 49 J（初速为零）

        const drifts: Record<string, number> = {};
        for (const solver of ['euler', 'rk4'] as const) {
            const coarse = runFreeLab(config, { solver, timestamp: FIXED_TIME });
            const fine = runFreeLab(config, { solver, substeps: 16, timestamp: FIXED_TIME });

            // 初值来自手算，不来自任何一次求解
            expect(coarse.diagnostics.energy.initial).toBeCloseTo(E0, 10);

            const energy = coarse.diagnostics.conservedQuantities.find(q => q.name === '系统总机械能');
            expect(energy).toBeDefined();
            expect(energy!.conserved).toBe(false);
            expect(energy!.maxDeviation).toBeGreaterThan(energy!.tolerance);
            expect(coarse.warnings.some(w => w.includes('机械能漂移'))).toBe(true);

            // O(h) 量级：最粗档相对误差 ≤ 10%，加密 16 倍后至少降 3 倍
            // （不断言"单调减半"：事件落点被量化到步边界，相位对齐会让漂移抖动）
            expect(Math.abs(coarse.diagnostics.energy.final - E0)).toBeLessThan(0.1 * E0);
            expect(fine.diagnostics.energy.maxDrift).toBeLessThan(coarse.diagnostics.energy.maxDrift / 3);

            // 触地事件确实发生（否则这条测试退化成自由落体）
            expect(coarse.events.filter(event => event.kind === 'ground-contact').length).toBeGreaterThanOrEqual(1);
            drifts[solver] = coarse.diagnostics.energy.maxDrift;
        }

        // 同一档下 RK4 的能量漂移小于 Euler（阶数差异的直接体现）
        expect(drifts.rk4).toBeLessThan(drifts.euler);

        // 有触地冲量 → 闭式解不成立 → 解析分支必须显式拒绝，而不是硬套公式
        expect(() => runFreeLab(config)).toThrow(SolverUnavailableError);
    });
});
