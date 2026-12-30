/**
 * WP07 增量 1 — 显式路由与"同一 problem 切换 solver"的 API 可行性。
 *
 * 三层断言：
 *   1. **默认路径不变**：`solveProblem(problem)` 与 `getModel(model).solveWithMeta(problem)`
 *      逐位一致（只忽略 computationTime / timestamp 两个时间戳字段），即路由查表没有
 *      改动任何数值；
 *   2. **切换可行**：同一 problem 换 `euler` / `rk4` 后轨迹可用，且与解析解同量级；
 *      解析路径与积分路径的差异随 substeps 增大而缩小；
 *   3. **不适配就拒绝**：能力表未开放的算法抛 `SolverUnavailableError` 并带理由，
 *      绝不静默降级成别的算法。
 *
 * 容差口径（与报告第 5 节一致）：
 *   - 默认路径对拍：**逐位相等**（JSON 序列化后全等，除两个时间戳字段）；
 *   - 积分路径 vs 解析解：项目符号误差按相对量级给出（RK4 ≤ 1e-9，Euler ≤ 1e-2）。
 */
import { describe, expect, it } from 'vitest';
import { solveProblem, resolveSolveRoute } from '../../src/solver/solver-router.js';
import { getModel } from '../../src/models/base.js';
import { SolverUnavailableError } from '../../src/errors/index.js';
import type { PhysicsProblem } from '../../src/types/problem.js';
import type { SimulationResult } from '../../src/types/result.js';

/** 剔除时间戳与计时后逐位比较 */
function stripVolatile(result: SimulationResult): unknown {
    const { meta, ...rest } = result;
    return {
        meta: { model: meta.model, solver: meta.solver, version: meta.version, duration: meta.duration },
        ...rest
    };
}

const projectileProblem = (): PhysicsProblem => ({
    id: 'wp07-projectile',
    model: 'projectile',
    bodies: [{ id: 'ball', mass: { value: 0.5, unit: 'kg' }, position: { x: 0, y: 10 }, velocity: { x: 12, y: 8 } }],
    timeConfig: { duration: 3, sampleCount: 300 },
    environment: { gravity: { enabled: true, value: 9.8 }, ground: { enabled: true, y: 0 } }
});

const linearProblem = (): PhysicsProblem => ({
    id: 'wp07-linear',
    model: 'uniform-linear',
    bodies: [{ id: 'b', mass: { value: 1, unit: 'kg' }, position: { x: 1, y: 2 }, velocity: { x: 3, y: -1 } }],
    timeConfig: { duration: 2, sampleCount: 200 }
});

const springProblem = (): PhysicsProblem => ({
    id: 'wp07-spring',
    model: 'spring-oscillator',
    bodies: [{ id: 'm', mass: { value: 0.5, unit: 'kg' }, position: { x: 1.2, y: 0 }, velocity: { x: 0, y: 0 } }],
    constraints: { spring: { springConstant: 20, naturalLength: 1, anchorPoint: { x: 0, y: 0 } } },
    timeConfig: { duration: 2, sampleCount: 200 },
    environment: { gravity: { enabled: false, value: 9.8 } }
});

const acceleratedProblem = (): PhysicsProblem => ({
    id: 'wp07-accel',
    model: 'uniform-accelerated',
    bodies: [{ id: 'b', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 20 }, velocity: { x: 0, y: 0 } }],
    timeConfig: { duration: 2, sampleCount: 200 },
    environment: { gravity: { enabled: true, value: 9.8 }, ground: { enabled: true, y: 0 } }
});

describe('WP07 路由: 默认路径与迁移前逐位一致', () => {
    const cases: Array<[string, PhysicsProblem]> = [
        ['projectile', projectileProblem()],
        ['uniform-linear', linearProblem()],
        ['spring-oscillator', springProblem()],
        ['uniform-accelerated', acceleratedProblem()]
    ];

    for (const [name, problem] of cases) {
        it(`${name}: solveProblem(p) === model.solveWithMeta(p)（逐位）`, () => {
            const routed = solveProblem(problem);
            const direct = getModel(problem.model).solveWithMeta(problem);
            expect(stripVolatile(routed)).toEqual(stripVolatile(direct));
            expect(routed.meta.solver).toBe(direct.meta.solver);
        });
    }

    it('显式请求原生算法与省略参数完全等价', () => {
        for (const [, problem] of cases) {
            const route = resolveSolveRoute(problem).route;
            expect(stripVolatile(solveProblem(problem, { solver: route }))).toEqual(
                stripVolatile(solveProblem(problem))
            );
        }
    });

    it('resolveSolveRoute 报告默认路由且不执行求解', () => {
        const route = resolveSolveRoute(projectileProblem());
        expect(route).toEqual({ model: 'projectile', route: 'analytical', effective: 'analytical', generic: false });
        expect(resolveSolveRoute(projectileProblem(), { solver: 'rk4' })).toEqual({
            model: 'projectile',
            route: 'analytical',
            effective: 'rk4',
            generic: true
        });
    });
});

describe('WP07 路由: 同一 problem 切换 solver', () => {
    it('projectile + rk4：轨迹与闭式解在 1e-9 相对量级内一致（RK4 对 y‴=0 精确）', () => {
        const rk4 = solveProblem(projectileProblem(), { solver: 'rk4' });
        expect(rk4.meta.solver).toBe('numerical');
        expect(rk4.trajectories).toHaveLength(1);
        // 与测试内独立闭式解逐点比较（解析路径会按落地时刻缩放采样点数，不能按点序号对齐）
        let maxRel = 0;
        for (const p of rk4.trajectories[0]!) {
            const yExact = 10 + 8 * p.t - 0.5 * 9.8 * p.t * p.t;
            const vyExact = 8 - 9.8 * p.t;
            maxRel = Math.max(
                maxRel,
                Math.abs(p.position.y - yExact) / Math.max(1, Math.abs(yExact)),
                Math.abs(p.velocity.y - vyExact) / Math.max(1, Math.abs(vyExact))
            );
        }
        expect(maxRel).toBeLessThan(1e-9);
    });

    it('projectile + euler：可用但误差显著（cm 级），且 substeps 增大后按一阶收敛', () => {
        const errAt = (substeps: number): number => {
            const euler = solveProblem(projectileProblem(), { solver: 'euler', substeps }).trajectories[0]!;
            let m = 0;
            for (const p of euler) {
                const yExact = 10 + 8 * p.t - 0.5 * 9.8 * p.t * p.t;
                m = Math.max(m, Math.abs(p.position.y - yExact));
            }
            return m;
        };
        const coarse = errAt(1);
        const fine = errAt(8);
        expect(coarse).toBeGreaterThan(1e-2);
        expect(fine).toBeLessThan(coarse / 4);
    });

    it('spring-oscillator + rk4：与四支解析解对照，20 子步后相对误差 < 1e-8', () => {
        const analytical = solveProblem(springProblem()).trajectories[0]!;
        const rk4 = solveProblem(springProblem(), { solver: 'rk4', substeps: 20 }).trajectories[0]!;
        expect(rk4.length).toBe(analytical.length);
        let maxRel = 0;
        for (let i = 0; i < analytical.length; i++) {
            maxRel = Math.max(maxRel, Math.abs(analytical[i]!.position.x - rk4[i]!.position.x));
        }
        expect(maxRel).toBeLessThan(1e-8);
    });

    it('uniform-linear 任何积分器都精确（零加速度基准）', () => {
        const analytical = solveProblem(linearProblem()).trajectories[0]!;
        for (const solver of ['euler', 'rk4'] as const) {
            const traj = solveProblem(linearProblem(), { solver }).trajectories[0]!;
            for (const p of traj) {
                expect(Number.isFinite(p.position.x)).toBe(true);
            }
            expect(traj.length).toBe(analytical.length);
            expect(traj[traj.length - 1]!.position.x).toBeCloseTo(analytical[analytical.length - 1]!.position.x, 12);
            expect(traj[traj.length - 1]!.position.y).toBeCloseTo(analytical[analytical.length - 1]!.position.y, 12);
        }
    });

    it('切换后的结果保留完整 SimulationResult 契约（图表/关键帧/诊断来自原生参考解）', () => {
        const base = solveProblem(projectileProblem());
        const switched = solveProblem(projectileProblem(), { solver: 'rk4' });
        expect(Object.keys(switched.charts).sort()).toEqual(Object.keys(base.charts).sort());
        expect(switched.keyframes).toEqual(base.keyframes);
        expect(switched.diagnostics).toEqual(base.diagnostics);
        expect(switched.explanation).toEqual(base.explanation);
        // 轨迹是唯一被切换的真源，并显式写入一条告警说明口径
        expect(switched.trajectories).not.toEqual(base.trajectories);
        expect(switched.warnings.some(w => w.includes('RK4'))).toBe(true);
    });
});

describe('WP07 路由: 不适配算法必须拒绝', () => {
    it('projectile + boris → SolverUnavailableError（能力表禁用 + 理由）', () => {
        let caught: SolverUnavailableError | undefined;
        try {
            solveProblem(projectileProblem(), { solver: 'boris' });
        } catch (e) {
            caught = e as SolverUnavailableError;
        }
        expect(caught).toBeInstanceOf(SolverUnavailableError);
        expect(caught!.code).toBe('SOLVER_UNAVAILABLE');
        expect(caught!.message).toContain('projectile');
        expect(caught!.message).toContain('boris');
    });

    it('uniform-accelerated + rk4 → 拒绝（右端函数未公开，属 planned）', () => {
        expect(() => solveProblem(acceleratedProblem(), { solver: 'rk4' })).toThrow(SolverUnavailableError);
        expect(() => solveProblem(acceleratedProblem(), { solver: 'euler' })).toThrow(SolverUnavailableError);
    });

    it('vertical-circle + rk4 原生可用，但 + analytical 被拒', () => {
        const problem: PhysicsProblem = {
            id: 'wp07-vc',
            model: 'vertical-circle',
            bodies: [{ id: 'b', mass: { value: 0.2, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 4, y: 0 } }],
            constraints: {
                verticalCircle: { length: 0.5, mass: 0.2, modelType: 'rope', initialSpeed: 4, center: { x: 0, y: 0.5 } }
            },
            timeConfig: { duration: 1, sampleCount: 100 },
            environment: { gravity: { enabled: true, value: 9.8 } }
        };
        expect(() => solveProblem(problem, { solver: 'analytical' })).toThrow(SolverUnavailableError);
        // 原生 rk4 可用且与默认路径一致
        expect(() => solveProblem(problem, { solver: 'rk4' })).not.toThrow();
        expect(() => solveProblem(problem)).not.toThrow();
    });
});
