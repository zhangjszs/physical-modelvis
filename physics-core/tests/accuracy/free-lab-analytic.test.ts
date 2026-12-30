import { describe, it, expect } from 'vitest';
import { FREE_LAB_CONFIG_CODEC, runFreeLab, freeLabAvailability, FREE_LAB_MODEL } from '../../src/index.js';
import type { FreeLabConfig } from '../../src/index.js';
import { SolverUnavailableError } from '../../src/errors/index.js';

/**
 * WP07 增量 2 — 自由实验台解析解与不变量（独立预期值）
 *
 * 全部预期值都是**手写闭式公式**（牛顿定律 / 胡克定律 / 动量守恒 / 能量守恒），
 * 不使用被测求解器的任何输出 —— 否则"解析解正确"就变成自证。
 * 容差口径：解析分支理论上只有浮点舍入，故按 1e-12 相对容差断言。
 */

function expectClose(actual: number, expected: number, tol = 1e-12): void {
    expect(Math.abs(actual - expected), `实际 ${actual} 与预期 ${expected} 的偏差超过 ${tol}`).toBeLessThanOrEqual(
        tol * Math.max(1, Math.abs(expected))
    );
}

/** 取回同步异常（在 try/catch 之外断言，避免断言被空 catch 吞掉，#84 门禁） */
function catchError(run: () => unknown): unknown {
    try {
        run();
    } catch (error) {
        return error;
    }
    return undefined;
}

interface LabOptions {
    readonly bodies: ReadonlyArray<{
        id: string;
        mass: number;
        radius?: number;
        x: number;
        y: number;
        vx?: number;
        vy?: number;
    }>;
    readonly springs?: ReadonlyArray<{
        id?: string;
        body: string;
        ax: number;
        ay: number;
        k: number;
        l0: number;
        b?: number;
    }>;
    readonly constraints?: ReadonlyArray<{ body: string; kind: 'pin' | 'horizontal-guide' }>;
    /** 重力加速度；`null` 表示关闭重力 */
    readonly gravity?: number | null;
    readonly damping?: number;
    /** 地面；`null` 表示关闭地面 */
    readonly ground?: { y?: number; friction?: number; restitution?: number } | null;
    readonly restitution?: number;
    readonly collide?: boolean;
    readonly duration: number;
    readonly sampleCount: number;
}

/** 用"器材清单"构造合法配置（走真实配置层规范化，不绕过校验） */
function lab(options: LabOptions): FreeLabConfig {
    const ground =
        options.ground === null
            ? { enabled: false }
            : {
                  enabled: true,
                  y: options.ground?.y ?? 0,
                  friction: options.ground?.friction ?? 0,
                  restitution: options.ground?.restitution ?? 0
              };
    return FREE_LAB_CONFIG_CODEC.normalize({
        bodies: options.bodies.map(body => ({
            id: body.id,
            mass: body.mass,
            radius: body.radius ?? 0.1,
            position: { x: body.x, y: body.y },
            velocity: { x: body.vx ?? 0, y: body.vy ?? 0 }
        })),
        springs: (options.springs ?? []).map(spring => ({
            id: spring.id ?? `s-${spring.body}`,
            body: spring.body,
            anchor: { x: spring.ax, y: spring.ay },
            stiffness: spring.k,
            naturalLength: spring.l0,
            damping: spring.b ?? 0
        })),
        constraints: options.constraints ?? [],
        environment: {
            gravity:
                options.gravity === null
                    ? { enabled: false, value: 0 }
                    : { enabled: true, value: options.gravity ?? 9.8 },
            damping: { enabled: (options.damping ?? 0) > 0, coefficient: options.damping ?? 0 },
            ground
        },
        collisions: { enabled: options.collide ?? true, restitution: options.restitution ?? 0 },
        time: { duration: options.duration, sampleCount: options.sampleCount }
    });
}

describe('WP07-2 自由实验台：解析解（闭式公式逐点核对）', () => {
    it('自由落体：y = y₀ − ½gt²，v = −gt（无地面时不受"触地"截断影响）', () => {
        const g = 9.8;
        const y0 = 20;
        const config = lab({
            bodies: [{ id: 'b1', mass: 2, x: 0, y: y0 }],
            gravity: g,
            ground: null,
            duration: 1,
            sampleCount: 100
        });
        const result = runFreeLab(config);
        expect(result.meta.solver).toBe('analytical');
        expect(result.tracks).toHaveLength(1);

        for (const index of [0, 25, 50, 100]) {
            const point = result.tracks[0].points[index];
            const t = point.t;
            expectClose(point.position.y, y0 - 0.5 * g * t * t);
            expectClose(point.position.x, 0);
            expectClose(point.velocity.y, -g * t);
            // 动能 + 重力势能守恒（只有重力做功）
            const energy = (point.kineticEnergy ?? 0) + (point.potentialEnergy ?? 0);
            expectClose(energy, 2 * g * y0);
        }
    });

    it('抛体：x = v₀ₓt、y = v₀ᵧt − ½gt²，最高点高度 v₀ᵧ²/(2g)', () => {
        const g = 9.8;
        const v0x = 10;
        const v0y = 10;
        const config = lab({
            bodies: [{ id: 'b1', mass: 1, x: 0, y: 0, vx: v0x, vy: v0y }],
            gravity: g,
            ground: null,
            duration: 2,
            sampleCount: 200
        });
        const result = runFreeLab(config);
        const points = result.tracks[0].points;

        for (const index of [0, 40, 100, 200]) {
            const point = points[index];
            expectClose(point.position.x, v0x * point.t);
            expectClose(point.position.y, v0y * point.t - 0.5 * g * point.t * point.t);
            expectClose(point.velocity.x, v0x);
            expectClose(point.velocity.y, v0y - g * point.t);
        }

        // 离散采样只能逼近顶点：高度误差 ≲ ½g(dt/2)²，时间误差 ≲ dt/2
        const dt = 2 / 200;
        const apexHeight = Math.max(...points.map(point => point.position.y));
        expect(Math.abs(apexHeight - (v0y * v0y) / (2 * g))).toBeLessThan(0.5 * g * (dt / 2) * (dt / 2) * 1.001);
        const apexTime = points[points.findIndex(point => point.position.y === apexHeight)].t;
        expect(Math.abs(apexTime - v0y / g)).toBeLessThanOrEqual(dt / 2 + 1e-12);
    });

    it('弹簧振子（简谐）：x = L₀ + A·cos(ωt)，ω = √(k/m)，机械能 ½kA² 恒定', () => {
        const k = 4;
        const mass = 1;
        const l0 = 0.3;
        const x0 = 0.5;
        const amplitude = x0 - l0; // 0.2 m
        const omega = Math.sqrt(k / mass); // 2 rad/s
        const config = lab({
            bodies: [{ id: 'b1', mass, radius: 0.02, x: x0, y: 0 }],
            springs: [{ body: 'b1', ax: 0, ay: 0, k, l0 }],
            gravity: null,
            ground: null,
            duration: Math.PI,
            sampleCount: 120
        });
        const result = runFreeLab(config);
        expect(result.warnings[0]).toContain('axis-1d');

        for (const index of [0, 30, 60, 90, 120]) {
            const point = result.tracks[0].points[index];
            expectClose(point.position.x, l0 + amplitude * Math.cos(omega * point.t));
            expectClose(point.velocity.x, -amplitude * omega * Math.sin(omega * point.t));
            expectClose(point.kineticEnergy ?? 0, 0.5 * mass * (point.velocity.x * point.velocity.x));
            expectClose(point.potentialEnergy ?? 0, 0.5 * k * Math.pow(point.position.x - l0, 2));
        }

        // 机械能守恒：½kA² = 0.08 J（诊断层与轨迹层同源）
        const total = result.diagnostics.energy;
        expectClose(total.initial, 0.5 * k * amplitude * amplitude);
        expect(total.maxDrift).toBeLessThanOrEqual(1e-12);
        const energyQuantity = result.diagnostics.conservedQuantities.find(q => q.name === '系统总机械能');
        expect(energyQuantity?.conserved).toBe(true);
        // 周期 T = 2π/ω = π：半周期后回到另一侧，位移反号
        const halfPeriod = result.tracks[0].points[60];
        expectClose(halfPeriod.position.x, l0 - amplitude);
    });

    it('阻尼振动：u(t) = e^(−γt)[u₀cos(ω_d t) + (γu₀/ω_d)sin(ω_d t)]，振幅按 e^(−γt) 衰减', () => {
        const k = 4;
        const mass = 1;
        const l0 = 0.3;
        const x0 = 0.5;
        const b = 0.4;
        const u0 = x0 - l0;
        const gamma = b / (2 * mass); // 0.2 s⁻¹
        const omega0 = Math.sqrt(k / mass); // 2 rad/s
        const omegaD = Math.sqrt(omega0 * omega0 - gamma * gamma);
        const config = lab({
            bodies: [{ id: 'b1', mass, radius: 0.02, x: x0, y: 0 }],
            springs: [{ body: 'b1', ax: 0, ay: 0, k, l0, b }],
            gravity: null,
            ground: null,
            duration: 8,
            sampleCount: 800
        });
        const result = runFreeLab(config);

        for (const index of [0, 100, 300, 600, 800]) {
            const point = result.tracks[0].points[index];
            const t = point.t;
            const decay = Math.exp(-gamma * t);
            const expected = l0 + decay * (u0 * Math.cos(omegaD * t) + ((gamma * u0) / omegaD) * Math.sin(omegaD * t));
            expectClose(point.position.x, expected);
        }

        // 相邻峰值的包络比 ≈ e^(−γT)，T = 2π/ω_d
        const period = (2 * Math.PI) / omegaD;
        const peaks: number[] = [];
        for (let index = 1; index < result.tracks[0].points.length - 1; index++) {
            const [previous, current, next] = [
                result.tracks[0].points[index - 1].position.x,
                result.tracks[0].points[index].position.x,
                result.tracks[0].points[index + 1].position.x
            ];
            if (current > previous && current > next) peaks.push(current - l0);
        }
        expect(peaks.length).toBeGreaterThanOrEqual(2);
        const ratio = peaks[1] / peaks[0];
        expect(Math.abs(ratio - Math.exp(-gamma * period))).toBeLessThan(5e-4);

        // 阻尼是耗散过程：总机械能单调不增，且末值显著小于初值
        const energies = result.tracks[0].points.map(
            point => (point.kineticEnergy ?? 0) + (point.potentialEnergy ?? 0)
        );
        for (let index = 1; index < energies.length; index++) {
            expect(energies[index]).toBeLessThanOrEqual(energies[index - 1] + 1e-12);
        }
        expect(energies[energies.length - 1]).toBeLessThan(energies[0] * 0.05);
        expect(result.diagnostics.energy.dissipative).toBe(true);
    });

    it('摩擦滑行：a = −μg 恒定，t* = v₀/(μg)，s = v₀²/(2μg)，静止后不再移动', () => {
        const mu = 0.2;
        const g = 9.8;
        const mass = 2;
        const v0 = 4;
        const deceleration = mu * g; // 1.96 m/s²
        const stopTime = v0 / deceleration; // 2.0408… s
        const stopDistance = (v0 * v0) / (2 * deceleration); // 4.0816… m
        const config = lab({
            bodies: [{ id: 'b1', mass, radius: 0.1, x: 0, y: 0.1, vx: v0 }],
            gravity: g,
            ground: { friction: mu, restitution: 0 },
            duration: 3,
            sampleCount: 300
        });
        const result = runFreeLab(config);
        expect(result.warnings[0]).toContain('friction-slide');

        const restEvent = result.events.find(event => event.kind === 'rest');
        expect(restEvent).toBeDefined();
        expectClose(restEvent!.t, stopTime);

        for (const point of result.tracks[0].points) {
            if (point.t <= stopTime) {
                expectClose(point.position.x, v0 * point.t - 0.5 * deceleration * point.t * point.t);
                expectClose(point.velocity.x, v0 - deceleration * point.t);
            } else {
                expectClose(point.position.x, stopDistance);
                expectClose(point.velocity.x, 0);
            }
            expectClose(point.position.y, 0.1);
        }

        // 摩擦耗散：机械能下降，且末态动能归零（浮点残差 ~1e-31）
        const last = result.tracks[0].points[result.tracks[0].points.length - 1];
        expect(last.kineticEnergy ?? -1).toBeLessThan(1e-24);
        expect(result.diagnostics.energy.final).toBeLessThan(result.diagnostics.energy.initial);
        // 摩擦是外力：系统动量不守恒（诊断必须如实报 false）
        const momentumX = result.diagnostics.conservedQuantities.find(q => q.name === '总动量 x 分量');
        expect(momentumX?.conserved).toBe(false);
    });

    it('完全弹性碰撞：动量与动能同时守恒，v₁′=−1、v₂′=2（m₁=1, m₂=2）', () => {
        const config = lab({
            bodies: [
                { id: 'a', mass: 1, x: 0, y: 1, vx: 3 },
                { id: 'b', mass: 2, x: 1, y: 1 }
            ],
            constraints: [
                { body: 'a', kind: 'horizontal-guide' },
                { body: 'b', kind: 'horizontal-guide' }
            ],
            gravity: null,
            ground: null,
            collide: true,
            restitution: 1,
            duration: 1,
            sampleCount: 100
        });
        const result = runFreeLab(config);
        expect(result.warnings[0]).toContain('two-body-impulse');

        const collision = result.events.find(event => event.kind === 'collision');
        expect(collision).toBeDefined();
        // 间距 1 − (0.1+0.1) = 0.8 m，相对速度 3 m/s ⇒ t* = 4/15 s
        expectClose(collision!.t, 0.8 / 3);

        const lastA = result.tracks[0].points[result.tracks[0].points.length - 1];
        const lastB = result.tracks[1].points[result.tracks[1].points.length - 1];
        expectClose(lastA.velocity.x, -1);
        expectClose(lastB.velocity.x, 2);
        // 动量守恒：1×3 + 2×0 = 1×(−1) + 2×2 = 3
        expectClose(result.diagnostics.momentum.initial.x, 3);
        expectClose(result.diagnostics.momentum.final.x, 3);
        expect(result.diagnostics.momentum.maxDrift).toBeLessThanOrEqual(1e-12);
        // 弹性碰撞：动能 4.5 J 前后一致
        expectClose(result.diagnostics.energy.initial, 4.5);
        expectClose(result.diagnostics.energy.final, 4.5);
        const energyQuantity = result.diagnostics.conservedQuantities.find(q => q.name === '系统总机械能');
        expect(energyQuantity?.conserved).toBe(true);
    });

    it('非弹性碰撞（e=0.5）：动量守恒、动能减少 1.125 J 转内能', () => {
        const config = lab({
            bodies: [
                { id: 'a', mass: 1, x: 0, y: 1, vx: 3 },
                { id: 'b', mass: 2, x: 1, y: 1 }
            ],
            constraints: [
                { body: 'a', kind: 'horizontal-guide' },
                { body: 'b', kind: 'horizontal-guide' }
            ],
            gravity: null,
            ground: null,
            collide: true,
            restitution: 0.5,
            duration: 1,
            sampleCount: 100
        });
        const result = runFreeLab(config);
        const lastA = result.tracks[0].points[result.tracks[0].points.length - 1];
        const lastB = result.tracks[1].points[result.tracks[1].points.length - 1];
        // 一维恢复系数公式：v₁′=0、v₂′=1.5
        expectClose(lastA.velocity.x, 0);
        expectClose(lastB.velocity.x, 1.5);
        expectClose(result.diagnostics.momentum.final.x, 3);
        // 动能：初 4.5 J，末 ½·2·1.5² = 2.25 J
        expectClose(result.diagnostics.energy.initial, 4.5);
        expectClose(result.diagnostics.energy.final, 2.25);
        expect(result.diagnostics.energy.dissipative).toBe(true);
    });

    it('配置超出解析范围时抛 SolverUnavailableError（三体碰撞无闭式解）', () => {
        const config = lab({
            bodies: [
                { id: 'a', mass: 1, x: 0, y: 1, vx: 1 },
                { id: 'b', mass: 1, x: 1, y: 1 },
                { id: 'c', mass: 1, x: 2, y: 1 }
            ],
            constraints: [
                { body: 'a', kind: 'horizontal-guide' },
                { body: 'b', kind: 'horizontal-guide' },
                { body: 'c', kind: 'horizontal-guide' }
            ],
            gravity: null,
            ground: null,
            collide: true,
            restitution: 1,
            duration: 1,
            sampleCount: 50
        });
        const availability = freeLabAvailability(config, 'analytical');
        expect(availability.available).toBe(false);
        expect(availability.reason).toBeTruthy();

        // 用 helper 取回异常后在 catch 之外断言，避免"try 未抛错时断言空转"（#84 门禁）
        const error = catchError(() => runFreeLab(config));
        expect(error).toBeInstanceOf(SolverUnavailableError);
        expect((error as SolverUnavailableError).code).toBe('SOLVER_UNAVAILABLE');
        expect((error as SolverUnavailableError).details.reason).toContain('两体');
        // 数值解仍可用（同一配置换算法即可求解）
        const numerical = runFreeLab(config, { solver: 'rk4', substeps: 4 });
        expect(numerical.meta.solver).toBe('rk4');
        expect(numerical.tracks[0].points.length).toBe(51);
    });

    it('物理模型声明的三条不变量与诊断输出一一对应', () => {
        const config = lab({
            bodies: [{ id: 'b1', mass: 1, x: 0, y: 5 }],
            gravity: 9.8,
            ground: null,
            duration: 0.5,
            sampleCount: 50
        });
        const result = runFreeLab(config);
        expect(result.diagnostics.conservedQuantities.map(q => q.name)).toEqual(
            FREE_LAB_MODEL.invariants.map(invariant => invariant.name)
        );
        for (const quantity of result.diagnostics.conservedQuantities) {
            expect(Number.isFinite(quantity.initialValue)).toBe(true);
            expect(Number.isFinite(quantity.finalValue)).toBe(true);
            expect(quantity.tolerance).toBeGreaterThan(0);
        }
    });
});
