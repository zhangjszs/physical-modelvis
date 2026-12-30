/**
 * WP07 增量 1 — 求解器能力表契约。
 *
 * 目标：能力表是"哪个模型能用哪种算法"的**唯一声明**。本测试逐条枚举
 * 114 个模型 × 8 种 SolverKind，确保：
 *   - 每个模型都有且仅有一条能力记录（新增模型忘记登记 → 直接红）；
 *   - `native` / `available` / `planned` / `disabled` 自洽（不出现"既可用又禁用"）；
 *   - 每个未开放的算法都能取到**非空禁用理由**（不允许静默缺口）；
 *   - 默认路由 = 能力表 native[0]（覆盖"路由表与能力表两套真源"的漂移）；
 *   - `meta.solver` 既有标签口径被登记，且例外（vertical-circle / mechanical-wave）锁定为白名单。
 */
import { describe, expect, it } from 'vitest';

import { MODELS } from '../../src/models/index.js';
import {
    CAPABILITIES,
    MODEL_SOLVER_ROUTES,
    disabledReason,
    getCapability,
    getSolverRoute,
    isSolverSelectable,
    assertSolverSelectable
} from '../../src/solver/capabilities.js';
import { SOLVER_KINDS, type SolverKind } from '../../src/types/solver.js';
import { SolverUnavailableError } from '../../src/errors/index.js';

const MODEL_TYPES = MODELS.map(m => m.modelType);

describe('WP07 能力表: 覆盖性', () => {
    it('114 个注册模型各有一条能力记录（无遗漏 / 无重复 / 无多余）', () => {
        expect(MODEL_TYPES).toHaveLength(114);
        expect(new Set(MODEL_TYPES).size).toBe(114);
        expect(CAPABILITIES).toHaveLength(114);
        const declared = CAPABILITIES.map(c => c.model);
        expect(new Set(declared).size).toBe(114);
        for (const model of MODEL_TYPES) {
            expect(declared, `模型 ${model} 未在能力表登记`).toContain(model);
        }
    });

    it('每条记录都给出非空 rationale，且 native 非空', () => {
        for (const cap of CAPABILITIES) {
            expect(cap.rationale.length, `${cap.model} 缺迁移理由`).toBeGreaterThan(8);
            expect(cap.native.length, `${cap.model} 缺 native`).toBeGreaterThan(0);
            for (const kind of cap.native) expect(SOLVER_KINDS).toContain(kind);
        }
    });

    it('算法种类分布锁定（防止无意改表）', () => {
        const counts: Record<string, number> = {};
        for (const cap of CAPABILITIES) counts[cap.native[0]!] = (counts[cap.native[0]!] ?? 0) + 1;
        expect(counts).toEqual({
            analytical: 104,
            boris: 1,
            rk4: 1,
            symplectic: 3,
            adaptive: 1,
            euler: 2,
            'discrete-event': 2
        });
    });
});

describe('WP07 能力表: 自洽性', () => {
    it('available 含 native[0]，且 planned / disabled 与 available 不相交', () => {
        for (const cap of CAPABILITIES) {
            expect(cap.available, `${cap.model}`).toContain(cap.native[0]);
            expect(new Set(cap.available).size, `${cap.model} available 有重复`).toBe(cap.available.length);
            expect(new Set(cap.planned).size, `${cap.model} planned 有重复`).toBe(cap.planned.length);
            for (const kind of cap.available) expect(SOLVER_KINDS).toContain(kind);
            for (const kind of cap.planned) expect(SOLVER_KINDS).toContain(kind);
            for (const kind of Object.keys(cap.disabled) as SolverKind[]) {
                expect(cap.available, `${cap.model}: ${kind} 既 available 又 disabled`).not.toContain(kind);
                expect(cap.planned, `${cap.model}: ${kind} 既 planned 又 disabled`).not.toContain(kind);
            }
        }
    });

    it('每个未开放的算法都有非空禁用理由（114 × 8 全枚举，无静默缺口）', () => {
        const missing: string[] = [];
        for (const cap of CAPABILITIES) {
            for (const kind of SOLVER_KINDS) {
                if (cap.available.includes(kind)) continue;
                const reason = disabledReason(cap.model, kind);
                if (!reason || reason.trim().length < 4) missing.push(`${cap.model}/${kind}`);
            }
        }
        expect(missing).toEqual([]);
    });

    it('planned 里的算法不得同时出现在 disabled（"可做但没做" vs "不能做"）', () => {
        for (const cap of CAPABILITIES) {
            for (const kind of cap.planned) {
                expect(cap.disabled[kind], `${cap.model}/${kind} 既 planned 又 disabled`).toBeUndefined();
            }
        }
    });

    it('禁用理由说的是物理/数值不可适用，而不是"没实现"式敷衍', () => {
        // 抽样检查 8 种 kind 各至少一条理由包含机理关键词
        const keywords: Record<string, RegExp> = {
            euler: /欧拉|一阶|截断|漂移|步进|随机/,
            rk4: /RK4|右端函数|确定性|非辛|步长/,
            boris: /电磁|带电|磁场|回旋/,
            adaptive: /自适应|步长|采样/,
            symplectic: /辛|能量|保结构/,
            verlet: /Verlet|约束|近邻/,
            'discrete-event': /事件|随机|抽样/,
            analytical: /闭式|解析|无初等解|无.*解/
        };
        for (const kind of SOLVER_KINDS) {
            const sample = CAPABILITIES.filter(c => !c.available.includes(kind)).slice(0, 20);
            const reasons = sample.map(c => disabledReason(c.model, kind) ?? '');
            expect(reasons.every(r => r.length > 0)).toBe(true);
            expect(
                reasons.some(r => keywords[kind]!.test(r)),
                `kind=${kind} 的禁用理由缺少机理关键词`
            ).toBe(true);
        }
    });
});

describe('WP07 能力表: 路由与既有 meta 标签', () => {
    it('MODEL_SOLVER_ROUTES 与 native[0] 完全一致（单一真源）', () => {
        for (const cap of CAPABILITIES) {
            expect(MODEL_SOLVER_ROUTES[cap.model]).toBe(cap.native[0]);
            expect(getSolverRoute(cap.model)).toBe(cap.native[0]);
        }
    });

    it('metaLabel=numerical 的模型不得声明纯解析 native', () => {
        for (const cap of CAPABILITIES) {
            if (cap.metaLabel !== 'numerical') continue;
            expect(cap.native[0], `${cap.model} 标 numerical 却声明解析原生算法`).not.toBe('analytical');
        }
    });

    it('metaLabel=analytical 但 native 非解析 = 仅限已文档化的 2 个历史标签差异', () => {
        const exceptions = CAPABILITIES.filter(c => c.metaLabel === 'analytical' && c.native[0] !== 'analytical');
        expect(exceptions.map(c => c.model).sort()).toEqual(['mechanical-wave', 'vertical-circle']);
        for (const cap of exceptions) expect(cap.notes && cap.notes.length > 10).toBe(true);
    });

    it('em-combined-field 是唯一 metaLabel=computed 的模型，且 native 两个取值都登记', () => {
        const computed = CAPABILITIES.filter(c => c.metaLabel === 'computed');
        expect(computed.map(c => c.model)).toEqual(['em-combined-field']);
        expect(computed[0]!.native).toEqual(['boris', 'analytical']);
    });
});

describe('WP07 能力表: 选择守卫', () => {
    it('原生算法始终可选', () => {
        for (const cap of CAPABILITIES) {
            expect(isSolverSelectable(cap.model, cap.native[0]!)).toBe(true);
            expect(() => assertSolverSelectable(cap.model, cap.native[0]!)).not.toThrow();
        }
    });

    it('只有 projectile / uniform-linear / spring-oscillator 开放多算法切换', () => {
        const switchable = CAPABILITIES.filter(c => c.available.length > 1);
        expect(switchable.map(c => c.model).sort()).toEqual(['projectile', 'spring-oscillator', 'uniform-linear']);
        for (const cap of switchable) expect(cap.available).toEqual(['analytical', 'euler', 'rk4']);
    });

    it('brownian-motion / heat-transfer 的原生算法即 euler（不可再切）', () => {
        for (const model of ['brownian-motion', 'heat-transfer'] as const) {
            expect(getCapability(model).native).toEqual(['euler']);
            expect(getCapability(model).available).toEqual(['euler']);
        }
    });

    it('禁用算法抛出 SolverUnavailableError 且消息带理由', () => {
        let caught: SolverUnavailableError | undefined;
        try {
            assertSolverSelectable('projectile', 'boris');
        } catch (e) {
            caught = e as SolverUnavailableError;
        }
        expect(caught).toBeInstanceOf(SolverUnavailableError);
        expect(caught!.code).toBe('SOLVER_UNAVAILABLE');
        expect(caught!.message).toContain('电磁');
        expect(caught!.details.solver).toBe('boris');
        expect(String(caught!.details.reason).length).toBeGreaterThan(8);
    });

    it('planned 算法同样被拒，理由指向"原理可行但未实现"', () => {
        const cap = getCapability('uniform-accelerated');
        expect(cap.available).toEqual(['analytical']);
        expect(cap.planned).toEqual(['euler', 'rk4']);
        expect(cap.notes).toContain('extractAcceleration');
        expect(disabledReason('uniform-accelerated', 'rk4')).toContain('未实现');
        expect(() => assertSolverSelectable('uniform-accelerated', 'rk4')).toThrow(SolverUnavailableError);
    });

    it('未登记模型直接报错而不是静默返回默认值', () => {
        expect(() => getCapability('not-a-model' as never)).toThrow(SolverUnavailableError);
    });
});
