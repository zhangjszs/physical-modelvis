import { describe, expect, it } from 'vitest';
import { compareSolvers, defaultFreeLabConfig } from 'physics-core';
import type { FreeLabConfig } from 'physics-core';
import { MACHINE_PRECISION_ERROR, describeObservedOrder } from '../../src/components/free-lab/freeLabComparison';

/**
 * 误差表"实测阶"的展示口径（WP07 增量 3 修正 D3）。
 *
 * 背景：自由落体是多项式解，RK4 与解析解只差舍入误差（实测 3.5e-14 m），此时
 * `observedOrder` 是两次舍入噪声相除，会算出负数。表格必须把这种情况标成
 * 「机器精度」，而不是显示 −2.988 让人以为 RK4 掉到了一阶以下。
 *
 * 可证伪点：
 *   - 自由落体配置下，RK4 行必须全部 `numeric === false`；
 *   - 阻尼弹簧配置下（截断误差主导），Euler 实测阶 ≈1、RK4 ≈4，必须给出数字。
 */

/** 自由落体：无地面、无阻尼 */
function freeFallConfig(): FreeLabConfig {
    const base = defaultFreeLabConfig();
    return {
        ...base,
        environment: {
            ...base.environment,
            ground: { ...base.environment.ground, enabled: false }
        }
    };
}

/** 阻尼弹簧（水平/竖直一维振动）：截断误差主导，阶数有意义 */
function dampedSpringConfig(): FreeLabConfig {
    const base = defaultFreeLabConfig();
    return {
        ...base,
        title: '阻尼弹簧',
        bodies: [{ ...base.bodies[0]!, position: { x: 0, y: 0.2 }, velocity: { x: 0, y: 0 } }],
        springs: [
            {
                id: 's1',
                label: '弹簧 1',
                body: base.bodies[0]!.id,
                anchor: { x: 0, y: 0.8 },
                stiffness: 20,
                naturalLength: 0.8,
                damping: 0
            }
        ],
        environment: {
            ...base.environment,
            gravity: { ...base.environment.gravity, enabled: false },
            ground: { ...base.environment.ground, enabled: false },
            damping: { enabled: true, coefficient: 0.05 }
        }
    };
}

describe('describeObservedOrder · 机器精度', () => {
    it('自由落体：RK4 每一档都标「机器精度」且不显示数字阶', () => {
        const comparison = compareSolvers(freeFallConfig(), { substeps: [1, 2, 4, 8, 16] });
        expect(comparison.reference.branch).toBe('free-2d');
        const rk4 = comparison.cases.filter(item => item.solver === 'rk4');
        expect(rk4).toHaveLength(5);
        for (const row of rk4) {
            expect(row.maxPositionError).toBeLessThan(MACHINE_PRECISION_ERROR);
            const view = describeObservedOrder(row);
            expect(view.numeric).toBe(false);
            expect(view.text).toBe('机器精度');
            expect(view.hint).toContain('双精度');
        }
    });

    it('阻尼弹簧：Euler 实测阶 ≈1、RK4 ≈4 时正常显示数字', () => {
        const comparison = compareSolvers(dampedSpringConfig(), { substeps: [1, 2, 4, 8, 16] });
        expect(comparison.reference.branch).toBe('axis-1d');
        const euler = comparison.cases.filter(item => item.solver === 'euler');
        const rk4 = comparison.cases.filter(item => item.solver === 'rk4');
        const eulerOrder = describeObservedOrder(euler[2]!);
        const rk4Order = describeObservedOrder(rk4[2]!);
        expect(eulerOrder.numeric).toBe(true);
        expect(rk4Order.numeric).toBe(true);
        expect(Math.abs(Number(eulerOrder.text) - 1)).toBeLessThan(0.2);
        expect(Math.abs(Number(rk4Order.text) - 4)).toBeLessThan(0.2);
        expect(eulerOrder.hint).toBeNull();
    });

    it('observedOrder 为 null 显示破折号；负阶但误差不小 → 标为无意义', () => {
        expect(describeObservedOrder({ maxPositionError: 1e-3, observedOrder: null })).toEqual({
            text: '—',
            hint: null,
            numeric: false
        });
        const negative = describeObservedOrder({ maxPositionError: 2e-9, observedOrder: -2.988 });
        expect(negative.numeric).toBe(false);
        expect(negative.text).toBe('—');
        expect(negative.hint).toContain('无意义');
        // 阈值边界：恰好 1e-12 视为机器精度，略大则按数字处理
        expect(describeObservedOrder({ maxPositionError: 1e-12, observedOrder: 3.9 }).numeric).toBe(false);
        expect(describeObservedOrder({ maxPositionError: 2e-12, observedOrder: 3.9 }).numeric).toBe(true);
    });
});
