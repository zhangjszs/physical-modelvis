import { describe, it, expect } from 'vitest';
import {
    compareSolvers,
    runFreeLab,
    FREE_LAB_CONFIG_CODEC,
    integrateOde,
    rk4Step,
    vectorStep
} from '../../src/index.js';
import type { FreeLabConfig } from '../../src/index.js';
import { SolverUnavailableError } from '../../src/errors/index.js';

/**
 * WP07 增量 2 — 同一实验切换求解器的误差排序与收敛阶
 *
 * 判据来源：
 *   - 参考解 = 解析闭式解（`compareSolvers` 内部只接受 analytical 作参考）；
 *   - 收敛阶 = log₂(e(h)/e(h/2))，Euler 应 ≈1、RK4 应 ≈4；
 *   - 误差排序只在"同一输出节拍、同一 substeps"下比较才公平。
 * 预期值全部来自方法阶数的理论值，不来自任何一次求解的输出。
 */

/** 取回同步异常（在 try/catch 之外断言，避免断言被空 catch 吞掉，#84 门禁） */
function catchError(run: () => unknown): unknown {
    try {
        run();
    } catch (error) {
        return error;
    }
    return undefined;
}

function shmConfig(duration = Math.PI, sampleCount = 60): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.normalize({
        bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
        constraints: [],
        environment: {
            gravity: { enabled: false, value: 0 },
            damping: { enabled: false, coefficient: 0 },
            ground: { enabled: false, y: 0, friction: 0, restitution: 0 }
        },
        collisions: { enabled: false, restitution: 0 },
        time: { duration, sampleCount }
    });
}

function threeBodyConfig(): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.normalize({
        bodies: [
            { id: 'a', mass: 1, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: 1, y: 0 } },
            { id: 'b', mass: 1, radius: 0.1, position: { x: 1, y: 1 }, velocity: { x: 0, y: 0 } },
            { id: 'c', mass: 1, radius: 0.1, position: { x: 2, y: 1 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [
            { id: 'c1', body: 'a', kind: 'horizontal-guide' },
            { id: 'c2', body: 'b', kind: 'horizontal-guide' },
            { id: 'c3', body: 'c', kind: 'horizontal-guide' }
        ],
        collisions: { enabled: true, restitution: 1 },
        time: { duration: 1, sampleCount: 50 }
    });
}

describe('WP07-2 求解器切换：误差排序与收敛阶', () => {
    const substeps = [1, 2, 4, 8, 16];

    it('弹簧振子：Euler 一阶、RK4 四阶（实测阶数落在理论区间）', () => {
        const comparison = compareSolvers(shmConfig(), { substeps });
        expect(comparison.reference.solver).toBe('analytical');
        expect(comparison.reference.branch).toBe('axis-1d');

        const euler = comparison.convergence.find(item => item.solver === 'euler');
        const rk4 = comparison.convergence.find(item => item.solver === 'rk4');
        expect(euler).toBeDefined();
        expect(rk4).toBeDefined();

        // 首档没有"上一档"，故为 null
        expect(euler!.observedOrders[0]).toBeNull();
        expect(rk4!.observedOrders[0]).toBeNull();

        for (const order of euler!.observedOrders.slice(1)) {
            expect(order).not.toBeNull();
            expect(order!).toBeGreaterThan(0.9);
            expect(order!).toBeLessThan(1.15);
        }
        for (const order of rk4!.observedOrders.slice(1)) {
            expect(order).not.toBeNull();
            expect(order!).toBeGreaterThan(3.8);
            expect(order!).toBeLessThan(4.25);
        }
    });

    it('误差随 substeps 单调下降，且同一档下 RK4 远优于 Euler', () => {
        const comparison = compareSolvers(shmConfig(), { substeps });

        for (const solver of ['euler', 'rk4'] as const) {
            const errors = comparison.cases.filter(item => item.solver === solver).map(item => item.maxPositionError);
            expect(errors).toHaveLength(substeps.length);
            for (let index = 1; index < errors.length; index++) {
                expect(errors[index]).toBeLessThan(errors[index - 1]);
            }
            for (const error of errors) expect(error).toBeGreaterThan(0);
        }

        for (const level of substeps) {
            const eulerCase = comparison.cases.find(item => item.solver === 'euler' && item.substeps === level);
            const rk4Case = comparison.cases.find(item => item.solver === 'rk4' && item.substeps === level);
            expect(eulerCase && rk4Case).toBeTruthy();
            // 同一 h 下四阶方法至少优 100 倍（实测约 1e4 倍，留足余量）
            expect(eulerCase!.maxPositionError).toBeGreaterThan(rk4Case!.maxPositionError * 100);
        }

        // 排序：同一（最粗）档下 rk4 第一、euler 第二
        expect(comparison.ranking.map(item => item.solver)).toEqual(['rk4', 'euler']);
        expect(comparison.ranking.map(item => item.rank)).toEqual([1, 2]);
    });

    it('抛体（常加速度）：RK4 对该多项式运动精确，Euler 有 O(h) 误差', () => {
        const config = FREE_LAB_CONFIG_CODEC.normalize({
            bodies: [{ id: 'b1', mass: 1, radius: 0.05, position: { x: 0, y: 0 }, velocity: { x: 10, y: 10 } }],
            environment: {
                gravity: { enabled: true, value: 9.8 },
                ground: { enabled: false }
            },
            collisions: { enabled: false, restitution: 0 },
            time: { duration: 2, sampleCount: 100 }
        });
        const comparison = compareSolvers(config, { substeps: [1, 4] });
        const rk4Case = comparison.cases.find(item => item.solver === 'rk4' && item.substeps === 1);
        const eulerCase = comparison.cases.find(item => item.solver === 'euler' && item.substeps === 1);
        // 常加速度下 RK4 的截断误差为零，只剩浮点舍入
        expect(rk4Case!.maxPositionError).toBeLessThan(1e-12);
        expect(eulerCase!.maxPositionError).toBeGreaterThan(1e-3);
        expect(comparison.ranking[0].solver).toBe('rk4');
    });

    it('没有独立参考解时拒绝自证：三体配置抛 SolverUnavailableError', () => {
        // 取回异常后在 catch 之外断言（避免"try 未抛错时断言空转"，#84 门禁）
        const error = catchError(() => compareSolvers(threeBodyConfig()));
        expect(error).toBeInstanceOf(SolverUnavailableError);
        expect((error as SolverUnavailableError).code).toBe('SOLVER_UNAVAILABLE');
        expect((error as SolverUnavailableError).details.reason).toContain('拒绝');
    });

    it('请求未接入的算法时抛 SolverUnavailableError（理由来自能力判定）', () => {
        expect(() => compareSolvers(shmConfig(), { solvers: ['boris'] })).toThrow(SolverUnavailableError);
        expect(() => runFreeLab(shmConfig(), { solver: 'verlet' })).toThrow(SolverUnavailableError);
        expect(() => runFreeLab(shmConfig(), { solver: 'adaptive' })).toThrow(SolverUnavailableError);
        expect(() => runFreeLab(shmConfig(), { solver: 'symplectic' })).toThrow(SolverUnavailableError);
        expect(() => runFreeLab(shmConfig(), { solver: 'discrete-event' })).toThrow(SolverUnavailableError);
    });

    it('substeps 列表必须严格递增（否则收敛阶无定义）', () => {
        expect(() => compareSolvers(shmConfig(), { substeps: [4, 2] })).toThrow(RangeError);
        expect(() => compareSolvers(shmConfig(), { substeps: [0] })).toThrow(RangeError);
        expect(() => compareSolvers(shmConfig(), { substeps: [] })).toThrow(RangeError);
    });

    it('两套积分器同源：向量 RK4 与单体积分器 RK4 在抛体上逐步一致', () => {
        const g = 9.8;
        const dt = 0.01;
        const samples = 201;
        const initial = { position: { x: 0, y: 0 }, velocity: { x: 10, y: 10 } };

        const singleBody = integrateOde({
            initial: { t: 0, position: initial.position, velocity: initial.velocity },
            acceleration: () => ({ x: 0, y: -g }),
            samples,
            dt,
            step: rk4Step
        });

        const flat = [initial.position.x, initial.position.y, initial.velocity.x, initial.velocity.y];
        let state = flat;
        const vectorStates: number[][] = [state.slice()];
        for (let i = 1; i < samples; i++) {
            state = vectorStep('rk4', state, dt, y => [y[2], y[3], 0, -g]);
            vectorStates.push(state.slice());
        }

        expect(vectorStates).toHaveLength(singleBody.length);
        for (let i = 0; i < samples; i++) {
            expect(Math.abs(vectorStates[i][0] - singleBody[i].position.x)).toBeLessThan(1e-13);
            expect(Math.abs(vectorStates[i][1] - singleBody[i].position.y)).toBeLessThan(1e-13);
            expect(Math.abs(vectorStates[i][2] - singleBody[i].velocity.x)).toBeLessThan(1e-13);
            expect(Math.abs(vectorStates[i][3] - singleBody[i].velocity.y)).toBeLessThan(1e-13);
        }
    });

    it('数值摩擦滑行与手算停止距离一致（跨算法交叉验证，误差 < 1%）', () => {
        const mu = 0.2;
        const g = 9.8;
        const v0 = 4;
        const config = FREE_LAB_CONFIG_CODEC.normalize({
            bodies: [{ id: 'b1', mass: 2, radius: 0.1, position: { x: 0, y: 0.1 }, velocity: { x: v0, y: 0 } }],
            environment: {
                gravity: { enabled: true, value: g },
                ground: { enabled: true, y: 0, friction: mu, restitution: 0 }
            },
            collisions: { enabled: false, restitution: 0 },
            time: { duration: 3, sampleCount: 3000 }
        });
        const expectedStop = (v0 * v0) / (2 * mu * g); // 4.0816… m
        for (const solver of ['euler', 'rk4'] as const) {
            const result = runFreeLab(config, { solver, substeps: 4 });
            const points = result.tracks[0].points;
            const stopped = points.filter(point => point.velocity.x === 0);
            expect(stopped.length).toBeGreaterThan(0);
            const stopDistance = stopped[0].position.x;
            expect(Math.abs(stopDistance - expectedStop) / expectedStop).toBeLessThan(0.01);
        }
    });

    it('同一配置重复求解逐位一致（可复现性，固定时间戳）', () => {
        const config = shmConfig();
        const first = runFreeLab(config, { solver: 'rk4', substeps: 4, timestamp: '1970-01-01T00:00:00.000Z' });
        const second = runFreeLab(config, { solver: 'rk4', substeps: 4, timestamp: '1970-01-01T00:00:00.000Z' });
        expect(second.tracks).toEqual(first.tracks);
        expect(second.meta.configHash).toBe(first.meta.configHash);
        expect(second.meta.timestamp).toBe('1970-01-01T00:00:00.000Z');
    });
});

/**
 * 事件主导配置的阶数退化（D1，fix1 补测）
 *
 * 现象：摩擦滑行的连续段是**恒定减速度**，两种方法都精确；误差全部来自"静止事件"
 * 被定位到内部步边界，偏差 ∝ h，与积分器阶数无关 —— 故四阶的 RK4 也只表现出一阶。
 *
 * 与旧表述的差别（重要）：早前报告写"RK4 与 Euler 逐位相同"，实测**不成立**。
 * 二者只在机器精度级别有差别（本文档记录的实测：301 点中 14 点不同，首个差异在
 * 索引 2，最大绝对差 2.22e-16 = 1 ulp @ 1.0），故下面断言"≤2 ulp"而不是"逐位相同"。
 * 这里不锁"必然存在差异点"（跨 V8 版本舍入方向可能不同），只锁上界。
 */
describe('WP07-2 事件主导配置：Euler 与 RK4 都退化为一阶（阶数 ≈ 1.000）', () => {
    const SUBSTEPS = [1, 2, 4, 8, 16];

    function frictionConfig(): FreeLabConfig {
        // 与 docs/wp07/experiment-examples/friction-slide.json 同参（m=2, v₀=4, μ=0.2）
        return FREE_LAB_CONFIG_CODEC.normalize({
            bodies: [{ id: 'block', mass: 2, radius: 0.1, position: { x: 0, y: 0.1 }, velocity: { x: 4, y: 0 } }],
            environment: {
                gravity: { enabled: true, value: 9.8 },
                ground: { enabled: true, y: 0, friction: 0.2, restitution: 0 }
            },
            collisions: { enabled: false, restitution: 0 },
            time: { duration: 3, sampleCount: 300 }
        });
    }

    it('两种算法的实测收敛阶都落在 1.000 ± 0.01（四阶不占优）', () => {
        const comparison = compareSolvers(frictionConfig(), { substeps: SUBSTEPS });
        expect(comparison.reference.branch).toBe('friction-slide');

        for (const solver of ['euler', 'rk4'] as const) {
            const convergence = comparison.convergence.find(item => item.solver === solver);
            expect(convergence).toBeDefined();
            for (const order of convergence!.observedOrders.slice(1)) {
                expect(order).not.toBeNull();
                expect(Math.abs(order! - 1)).toBeLessThan(0.01);
            }
        }
    });

    it('同一 substeps 下两者误差到 12 位小数一致，轨迹只差机器精度（≤2 ulp，非逐位相同）', () => {
        const config = frictionConfig();
        const comparison = compareSolvers(config, { substeps: SUBSTEPS });
        for (const level of SUBSTEPS) {
            const eulerCase = comparison.cases.find(item => item.solver === 'euler' && item.substeps === level);
            const rk4Case = comparison.cases.find(item => item.solver === 'rk4' && item.substeps === level);
            expect(eulerCase && rk4Case).toBeTruthy();
            // 误差完全相同（到 12 位小数）：误差由事件时间量化主导，与阶数无关
            expect(rk4Case!.maxPositionError).toBeCloseTo(eulerCase!.maxPositionError, 12);
        }

        const eulerPoints = runFreeLab(config, { solver: 'euler', timestamp: '1970-01-01T00:00:00.000Z' }).tracks[0]
            .points;
        const rk4Points = runFreeLab(config, { solver: 'rk4', timestamp: '1970-01-01T00:00:00.000Z' }).tracks[0].points;
        expect(rk4Points).toHaveLength(eulerPoints.length);

        // 判据用**逐分量 ulp 距离**，而不是绝对差：绝对界（如 2·EPSILON）对小幅值分量过松、
        // 对大幅值分量过紧，和"只差机器精度"这个命题不是同一件事。
        const buffer = new DataView(new ArrayBuffer(8));
        const ulpDistance = (p: number, q: number): number => {
            if (p === q) return 0;
            buffer.setFloat64(0, p);
            const a = buffer.getBigInt64(0);
            buffer.setFloat64(0, q);
            const b = buffer.getBigInt64(0);
            return Number(a > b ? a - b : b - a);
        };

        let maxUlp = 0;
        for (let i = 0; i < eulerPoints.length; i++) {
            const a = eulerPoints[i];
            const b = rk4Points[i];
            for (const [p, q] of [
                [a.position.x, b.position.x],
                [a.position.y, b.position.y],
                [a.velocity.x, b.velocity.x],
                [a.velocity.y, b.velocity.y]
            ]) {
                maxUlp = Math.max(maxUlp, ulpDistance(p, q));
            }
        }
        // 实测最大 ulp 距离 = 2（对应绝对差 2.22e-16）；与量级无关，故对任何分量都成立
        expect(maxUlp).toBeLessThanOrEqual(2);
    });
});
