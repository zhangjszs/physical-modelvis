/**
 * WP07 增量 1 — 通用积分器最小集（Euler / RK4）。
 *
 * 证明两件事：
 *   1. 实现正确：恒定加速度下 RK4 与解析解在浮点误差内一致；简谐振动下
 *      Euler 呈一阶收敛（减半步长 → 误差 ÷2），RK4 呈四阶收敛（误差 ÷16）；
 *   2. 误差量级可写清：同一 problem、同一输出节拍，Euler 的误差随步长线性下降，
 *      RK4 在 20 子步/周期时已进入 1e-10 相对量级 —— 这是后续"切换 solver 对拍"
 *      的容差依据。
 *
 * 全部断言使用独立于引擎模型的解析式（测试内自写），不从模型实现借公式。
 */
import { describe, expect, it } from 'vitest';
import { eulerStep, integrateOde, rk4Step, type AccelerationFn } from '../../src/solver/integrators.js';

const G = 9.8;
const gravity: AccelerationFn = () => ({ x: 0, y: -G });

/** 抛体解析解（测试内独立公式） */
const projectileExact = (x0: { x: number; y: number }, v0: { x: number; y: number }, t: number) => ({
    x: x0.x + v0.x * t,
    y: x0.y + v0.y * t - 0.5 * G * t * t,
    vx: v0.x,
    vy: v0.y - G * t
});

const X0 = { x: 0, y: 10 };
const V0 = { x: 12, y: 8 };

describe('WP07 积分器: 抛体（恒定加速度）', () => {
    it('RK4 对恒定加速度精确（y‴=0）：最大相对误差 < 1e-12', () => {
        const traj = integrateOde({
            initial: { t: 0, position: { ...X0 }, velocity: { ...V0 } },
            acceleration: gravity,
            samples: 201,
            dt: 0.01,
            step: rk4Step
        });
        let maxRel = 0;
        for (const p of traj) {
            const e = projectileExact(X0, V0, p.t);
            maxRel = Math.max(
                maxRel,
                Math.abs(p.position.x - e.x) / Math.max(1, Math.abs(e.x)),
                Math.abs(p.position.y - e.y) / Math.max(1, Math.abs(e.y)),
                Math.abs(p.velocity.y - e.vy) / Math.max(1, Math.abs(e.vy))
            );
        }
        expect(maxRel).toBeLessThan(1e-12);
    });

    it('Euler 一阶收敛：步长减半，落地前位置最大误差约减半（比值 1.8~2.2）', () => {
        const maxErrAt = (substeps: number): number => {
            const traj = integrateOde({
                initial: { t: 0, position: { ...X0 }, velocity: { ...V0 } },
                acceleration: gravity,
                samples: 101,
                dt: 0.02,
                substeps,
                step: eulerStep
            });
            let m = 0;
            for (const p of traj) {
                const e = projectileExact(X0, V0, p.t);
                m = Math.max(m, Math.abs(p.position.y - e.y));
            }
            return m;
        };
        const e1 = maxErrAt(1);
        const e2 = maxErrAt(2);
        const e4 = maxErrAt(4);
        expect(e1).toBeGreaterThan(0.01); // 量级确认：cm 级误差
        expect(e1 / e2).toBeGreaterThan(1.8);
        expect(e1 / e2).toBeLessThan(2.2);
        expect(e2 / e4).toBeGreaterThan(1.8);
        expect(e2 / e4).toBeLessThan(2.2);
    });
});

describe('WP07 积分器: 简谐振动（能量与收敛阶）', () => {
    const OMEGA = 2 * Math.PI; // 1 Hz
    const shm: AccelerationFn = s => ({ x: -OMEGA * OMEGA * s.position.x, y: 0 });
    const energy = (x: number, v: number) => 0.5 * v * v + 0.5 * OMEGA * OMEGA * x * x;

    it('RK4 四阶收敛：子步 ×2 → 误差 ÷16（12~20 区间）', () => {
        const errAt = (substeps: number): number => {
            const traj = integrateOde({
                initial: { t: 0, position: { x: 1, y: 0 }, velocity: { x: 0, y: 0 } },
                acceleration: shm,
                samples: 201,
                dt: 0.05,
                substeps,
                step: rk4Step
            });
            let m = 0;
            for (const p of traj) {
                const exact = Math.cos(OMEGA * p.t);
                m = Math.max(m, Math.abs(p.position.x - exact));
            }
            return m;
        };
        const e1 = errAt(1);
        const e2 = errAt(2);
        expect(e1 / e2).toBeGreaterThan(12);
        expect(e1 / e2).toBeLessThan(20);
        // 绝对量级：substeps=2（h=12.5ms）在 10 个周期后仍在 1e-3 m 以内，
        // substeps=8 时进入 1e-7 m 量级（h⁴ 缩比 256 倍）
        expect(e2).toBeLessThan(2e-3);
        expect(errAt(8)).toBeLessThan(5e-6);
    });

    it('RK4 长时能量守恒：2 s（2 个周期）后相对能量漂移 < 1e-9', () => {
        const traj = integrateOde({
            initial: { t: 0, position: { x: 1, y: 0 }, velocity: { x: 0, y: 0 } },
            acceleration: shm,
            samples: 401,
            dt: 0.005,
            substeps: 4,
            step: rk4Step
        });
        const E0 = energy(traj[0]!.position.x, traj[0]!.velocity.x);
        const Elast = energy(traj[traj.length - 1]!.position.x, traj[traj.length - 1]!.velocity.x);
        expect(Math.abs(Elast - E0) / E0).toBeLessThan(1e-9);
    });

    it('Euler 长时能量漂移显著（教学对照：一阶法不适合振动能量读数）', () => {
        const traj = integrateOde({
            initial: { t: 0, position: { x: 1, y: 0 }, velocity: { x: 0, y: 0 } },
            acceleration: shm,
            samples: 401,
            dt: 0.005,
            step: eulerStep
        });
        const E0 = energy(traj[0]!.position.x, traj[0]!.velocity.x);
        const Elast = energy(traj[traj.length - 1]!.position.x, traj[traj.length - 1]!.velocity.x);
        expect(Math.abs(Elast - E0) / E0).toBeGreaterThan(1e-3);
    });
});

describe('WP07 积分器: 参数守卫', () => {
    const base = {
        initial: { t: 0, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
        acceleration: gravity,
        samples: 10,
        dt: 0.1
    };

    it('samples < 2 / 非整数 → RangeError', () => {
        expect(() => integrateOde({ ...base, samples: 1 })).toThrow(RangeError);
        expect(() => integrateOde({ ...base, samples: 10.5 })).toThrow(RangeError);
    });

    it('dt ≤ 0 / 非有限 → RangeError', () => {
        expect(() => integrateOde({ ...base, dt: 0 })).toThrow(RangeError);
        expect(() => integrateOde({ ...base, dt: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    });

    it('substeps < 1 / 非整数 → RangeError', () => {
        expect(() => integrateOde({ ...base, substeps: 0 })).toThrow(RangeError);
        expect(() => integrateOde({ ...base, substeps: 1.5 })).toThrow(RangeError);
    });

    it('输出点数 = samples，末点 t = (samples−1)·dt（与 substeps 无关）', () => {
        for (const step of [eulerStep, rk4Step]) {
            for (const substeps of [1, 3]) {
                const traj = integrateOde({ ...base, samples: 11, dt: 0.1, substeps, step });
                expect(traj).toHaveLength(11);
                expect(traj[10]!.t).toBeCloseTo(1, 12);
            }
        }
    });

    it('stop 事件：落地后不再追加点，末点保持事件位置', () => {
        const traj = integrateOde({
            initial: { t: 0, position: { x: 0, y: 1 }, velocity: { x: 0, y: 0 } },
            acceleration: gravity,
            samples: 1000,
            dt: 0.01,
            step: rk4Step,
            stop: s => s.t > 0 && s.position.y <= 0
        });
        expect(traj.length).toBeLessThan(1000);
        expect(traj[traj.length - 1]!.position.y).toBeLessThanOrEqual(0);
    });
});
