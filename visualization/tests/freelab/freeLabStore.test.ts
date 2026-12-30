import { beforeEach, describe, expect, it } from 'vitest';
import { FREE_LAB_CONFIG_CODEC, FREE_LAB_MEASUREMENT } from 'physics-core';
import { FREE_LAB_HISTORY_LIMIT, freeLabDefaultConfig, useFreeLabStore } from '../../src/store/freeLabStore';

/**
 * 自由实验台状态层（WP07 增量 3）单元测试。
 *
 * 这些用例锁定的都是"能被证伪"的行为，而不是"跑通不报错"：
 *   - 解析解不可用时**必须**自动降级并说明，且配置一个字节不变；
 *   - 切换算法只重算，配置文本逐字节相同（结构保证，不靠自觉）；
 *   - 非法参数被拒绝后，落库值保持旧值且有字段路径；
 *   - 撤销/重做深度 ≥50 步，且覆盖创建/删除/参数/约束/拖拽五类编辑；
 *   - JSON 严格模式拒绝未知字段并列出路径，ignore 模式原样报出 ignoredPaths；
 *   - 误差对比的参考解只能是解析解，且 Euler 实测阶 ≈ 1、RK4 误差显著更小。
 */

function resetStore(): void {
    const store = useFreeLabStore.getState();
    store.resetLab();
    useFreeLabStore.setState({
        undoStack: [],
        redoStack: [],
        comparison: null,
        comparisonError: null,
        notice: null,
        selectedBodyId: useFreeLabStore.getState().config.bodies[0]?.id ?? null
    });
    useFreeLabStore.getState().setSolver('analytical');
    useFreeLabStore.getState().setSubsteps(1);
    useFreeLabStore.setState({ undoStack: [], redoStack: [], notice: null });
}

const state = () => useFreeLabStore.getState();

describe('freeLabStore · 默认配置与求解', () => {
    beforeEach(resetStore);

    it('空白实验台用解析解求解，8 件测量工具都产出带单位的读数', () => {
        expect(state().simulation).not.toBeNull();
        expect(state().simulation?.meta.solver).toBe('analytical');
        expect(state().tools).toHaveLength(8);

        const values = state().readings;
        expect(values.length).toBeGreaterThan(0);
        const units = new Set(values.map(value => value.unit));
        for (const unit of ['m', 'm/s', 's', 'N', 'J', 'kg·m/s']) {
            expect(units.has(unit)).toBe(true);
        }
        // 读数来自最近帧：帧时刻与 index × dt 一致（不是任意插值时刻）
        const dt = state().simulation!.meta.dt;
        expect(state().readTime).toBeCloseTo(state().frameIndex * dt, 12);
    });

    it('打开地面后解析解不可用 → 自动降级 RK4 并给出理由，配置只多了这一项改动', () => {
        const before = state().config;
        state().setGround({ enabled: true });

        expect(state().solver).toBe('rk4');
        expect(state().solveNotice).toContain('解析解不适用');
        expect(state().solveNotice).toContain('未改动');
        expect(state().simulation?.meta.solver).toBe('rk4');
        // 除地面开关外，其余配置字段与改动前完全一致
        expect({ ...state().config, environment: before.environment }).toEqual(before);
        expect(state().config.environment.ground.enabled).toBe(true);
    });

    it('切换算法只重算，配置文本逐字节不变', () => {
        const before = state().config;
        const beforeJson = state().exportJson();

        state().setSolver('euler');
        expect(state().simulation?.meta.solver).toBe('euler');
        expect(state().config).toBe(before);
        expect(state().exportJson()).toBe(beforeJson);

        state().setSolver('rk4');
        expect(state().simulation?.meta.solver).toBe('rk4');
        expect(state().exportJson()).toBe(beforeJson);
    });

    it('子步数只影响数值解，且非法子步数被拒绝', () => {
        const beforeJson = state().exportJson();
        state().setSolver('rk4');
        state().setSubsteps(4);
        expect(state().simulation?.meta.substeps).toBe(4);
        expect(state().exportJson()).toBe(beforeJson);

        state().setSubsteps(0);
        expect(state().substeps).toBe(4);
        expect(state().notice?.kind).toBe('error');
    });
});

describe('freeLabStore · 参数编辑与非法值', () => {
    beforeEach(resetStore);

    it('质量/半径/位置/初速可编辑并落到配置里', () => {
        state().updateBody('b1', { mass: 2.5 });
        state().updateBody('b1', { radius: 0.2 });
        state().updateBody('b1', { position: { x: 1.5, y: 1.5 } });
        state().updateBody('b1', { velocity: { x: 3, y: 0 } });

        const body = state().config.bodies[0]!;
        expect(body.mass).toBe(2.5);
        expect(body.radius).toBe(0.2);
        expect(body.position).toEqual({ x: 1.5, y: 1.5 });
        expect(body.velocity).toEqual({ x: 3, y: 0 });
    });

    it('质量 0 被拒绝：落库值不变且提示带字段路径', () => {
        state().updateBody('b1', { mass: 0 });
        expect(state().config.bodies[0]!.mass).toBe(1);
        expect(state().notice?.kind).toBe('error');
        expect(state().notice?.paths?.some(path => path.startsWith('bodies[0].mass'))).toBe(true);
    });

    it('重力开启却把 g 调成 0 被拒绝（跨字段矛盾），关闭重力则合法', () => {
        state().setGravity({ value: 0 });
        expect(state().config.environment.gravity.value).toBeGreaterThan(0);
        expect(state().notice?.paths?.some(path => path.startsWith('environment.gravity.value'))).toBe(true);

        useFreeLabStore.setState({ notice: null });
        state().setGravity({ enabled: false });
        expect(state().config.environment.gravity.enabled).toBe(false);
        expect(state().notice).toBeNull();
    });
});

describe('freeLabStore · 撤销/重做', () => {
    beforeEach(resetStore);

    it(`连续 55 次参数编辑可逐步撤销并重做（深度 ≥50）`, () => {
        expect(FREE_LAB_HISTORY_LIMIT).toBeGreaterThanOrEqual(50);
        for (let i = 1; i <= 55; i += 1) {
            state().updateBody('b1', { mass: Number((1 + i * 0.01).toFixed(2)) });
        }
        expect(state().config.bodies[0]!.mass).toBeCloseTo(1.55, 10);
        expect(state().undoStack).toHaveLength(55);

        for (let i = 0; i < 55; i += 1) state().undo();
        expect(state().config.bodies[0]!.mass).toBe(1);
        expect(state().undoStack).toHaveLength(0);

        for (let i = 0; i < 55; i += 1) state().redo();
        expect(state().config.bodies[0]!.mass).toBeCloseTo(1.55, 10);
    });

    it('创建 / 删除 / 约束三类编辑各留一步历史', () => {
        state().addBody();
        expect(state().config.bodies).toHaveLength(2);
        const added = state().config.bodies[1]!.id;

        state().removeBody(added);
        expect(state().config.bodies).toHaveLength(1);

        state().addConstraint('b1', 'horizontal-guide');
        expect(state().config.constraints).toHaveLength(1);

        expect(state().undoStack).toHaveLength(3);
        state().undo();
        expect(state().config.constraints).toHaveLength(0);
        state().undo();
        expect(state().config.bodies).toHaveLength(2);
        state().undo();
        expect(state().config.bodies).toHaveLength(1);
    });

    it('拖拽（连续手势）只压一步历史：撤销回到拖动前的初始位置', () => {
        state().beginGesture();
        for (let step = 1; step <= 6; step += 1) {
            state().moveBodyLive('b1', { x: step * 0.1, y: 1 });
        }
        state().endGesture();

        expect(state().undoStack).toHaveLength(1);
        expect(state().config.bodies[0]!.position.x).toBeCloseTo(0.6, 10);

        state().undo();
        expect(state().config.bodies[0]!.position.x).toBe(0);
    });

    it('拖回原处松手不产生空历史步', () => {
        state().beginGesture();
        state().moveBodyLive('b1', { x: 0.5, y: 1 });
        state().moveBodyLive('b1', { x: 0, y: 1 });
        state().endGesture();
        expect(state().undoStack).toHaveLength(0);
    });
});

describe('freeLabStore · JSON 导入导出', () => {
    beforeEach(resetStore);

    it('严格模式拒绝未知字段并列出全部路径', () => {
        const parsed = JSON.parse(state().exportJson()) as Record<string, unknown>;
        parsed.legacyField = 1;
        (parsed.bodies as Record<string, unknown>[])[0]!.bogus = true;

        state().importJson(JSON.stringify(parsed), 'reject');
        expect(state().notice?.kind).toBe('error');
        expect(state().notice?.paths?.some(path => path.startsWith('legacyField：'))).toBe(true);
        expect(state().notice?.paths?.some(path => path.startsWith('bodies[0].bogus：'))).toBe(true);
        // 被拒绝的配置不落库
        expect((state().config as unknown as Record<string, unknown>).legacyField).toBeUndefined();
    });

    it('ignore 模式忽略未知字段并原样报出 ignoredPaths', () => {
        const parsed = JSON.parse(state().exportJson()) as Record<string, unknown>;
        parsed.legacyField = 1;

        state().importJson(JSON.stringify(parsed), 'ignore');
        expect(state().ignoredPaths).toEqual(['legacyField']);
        expect(state().notice?.kind).toBe('info');
        expect(state().notice?.message).toContain('忽略 1 个未建模字段');
        expect((state().config as unknown as Record<string, unknown>).legacyField).toBeUndefined();
    });

    it('导入合法配置后轨迹随之重算（配置指纹变化）', () => {
        const parsed = JSON.parse(state().exportJson()) as Record<string, unknown>;
        (parsed.bodies as Record<string, unknown>[])[0]!.mass = 4;
        const hashBefore = state().configHash;
        state().importJson(JSON.stringify(parsed), 'reject');
        expect(state().config.bodies[0]!.mass).toBe(4);
        expect(state().configHash).not.toBe(hashBefore);
        expect(state().simulation).not.toBeNull();
    });

    it('非 JSON 文本被拒绝且不改变配置', () => {
        const before = state().exportJson();
        state().importJson('{不是 JSON}', 'reject');
        expect(state().notice?.kind).toBe('error');
        expect(state().exportJson()).toBe(before);
    });
});

describe('freeLabStore · 误差对比', () => {
    beforeEach(resetStore);

    it('参考解为解析解；RK4 误差显著小于 Euler；Euler 实测阶 ≈ 1', () => {
        state().runComparison();
        const comparison = state().comparison;
        expect(comparison).not.toBeNull();
        expect(comparison!.reference.solver).toBe('analytical');
        expect(comparison!.reference.branch).toBe('free-2d');

        const rankOne = comparison!.ranking[0]!;
        const rankLast = comparison!.ranking.at(-1)!;
        expect(rankOne.solver).toBe('rk4');
        expect(rankOne.rank).toBe(1);
        expect(rankLast.solver).toBe('euler');
        expect(rankOne.maxPositionError).toBeLessThan(rankLast.maxPositionError);

        const euler = comparison!.cases.filter(item => item.solver === 'euler');
        // substeps=2 → 相对 1 的实测阶接近 1（一阶方法）；容差 0.2 足以排除"阶数揭示错"
        expect(euler[1]!.observedOrder).toBeCloseTo(1, 1);
        expect(Math.abs(euler[1]!.observedOrder! - 1)).toBeLessThan(0.2);
        expect(euler[0]!.observedOrder).toBeNull();
    });

    it('解析解不可用时禁用误差对比并给出理由（不拿数值解自证）', () => {
        state().setGround({ enabled: true });
        state().runComparison();
        expect(state().comparison).toBeNull();
        expect(state().comparisonError).toContain('无法提供独立参考解');
    });
});

describe('freeLabStore · 同配置可复现', () => {
    beforeEach(resetStore);

    it('同一配置重解后逐点轨迹完全相同（解析解确定性）', () => {
        const sample = (): number[][] =>
            state().simulation!.tracks[0]!.points.map(point => [point.t, point.position.x, point.position.y]);

        const first = sample();
        state().updateBody('b1', { mass: 2 });
        state().updateBody('b1', { mass: 1 });
        expect(state().configHash).toBe(FREE_LAB_CONFIG_CODEC.hash(freeLabDefaultConfig()));
        expect(sample()).toEqual(first);
    });

    it('解析解在 RK4 往返切换后仍逐点一致（切换不改配置也不改基准）', () => {
        const sample = (): number[][] =>
            state().simulation!.tracks[0]!.points.map(point => [point.t, point.position.x, point.position.y]);
        const analytical = sample();
        state().setSolver('rk4');
        state().setSolver('analytical');
        expect(sample()).toEqual(analytical);
        expect(state().simulation!.meta.sampleCount).toBe(freeLabDefaultConfig().time.sampleCount);
    });
});

describe('freeLabStore · 全局阻尼（修正 D1）', () => {
    beforeEach(resetStore);

    it('勾选阻尼自动给有效系数，不再"点了就弹回"', () => {
        expect(state().config.environment.damping.enabled).toBe(false);
        state().setDamping({ enabled: true });
        expect(state().config.environment.damping.enabled).toBe(true);
        expect(state().config.environment.damping.coefficient).toBeGreaterThan(0);
        expect(state().notice).toBeNull();
    });

    it('调系数后播放出现阻尼衰减（机械能下降、诊断标耗散）', () => {
        state().setDamping({ enabled: true });
        state().setDamping({ coefficient: 0.8 });
        const config = state().config;
        const simulation = state().simulation!;
        const energyAt = (t: number): number =>
            FREE_LAB_MEASUREMENT.measure(config, simulation, t, ['energy-meter']).find(
                value => value.quantity === 'mechanical-energy'
            )!.value;
        expect(energyAt(1.5)).toBeLessThan(energyAt(0) - 1);
        expect(simulation.diagnostics.energy.dissipative).toBe(true);
    });

    it('取消再开启不丢系数；系数被清成 0 后开启恢复上次非零值', () => {
        state().setDamping({ enabled: true });
        state().setDamping({ coefficient: 0.8 });
        state().setDamping({ enabled: false });
        state().setDamping({ enabled: true });
        expect(state().config.environment.damping.coefficient).toBeCloseTo(0.8, 12);

        state().setDamping({ enabled: false });
        state().setDamping({ coefficient: 0 });
        state().setDamping({ enabled: true });
        expect(state().config.environment.damping.coefficient).toBeCloseTo(0.8, 12);
        expect(state().notice).toBeNull();
    });

    it('JSON 里 enabled:true + coefficient:0 仍按字段路径拒绝', () => {
        const parsed = JSON.parse(state().exportJson()) as {
            environment: { damping: { enabled: boolean; coefficient: number } };
        };
        parsed.environment.damping = { enabled: true, coefficient: 0 };
        state().importJson(JSON.stringify(parsed), 'reject');
        expect(state().notice?.kind).toBe('error');
        expect(state().notice?.paths?.some(path => path.startsWith('environment.damping.coefficient'))).toBe(true);
        // 被拒绝后落库配置仍是原来的（阻尼关闭）
        expect(state().config.environment.damping.enabled).toBe(false);
    });
});

describe('freeLabStore · 误差表不残留（修正 D2）', () => {
    beforeEach(resetStore);

    it('配置一变即清空误差表，避免误读旧结果', () => {
        state().runComparison();
        expect(state().comparison).not.toBeNull();
        state().setGround({ enabled: true });
        expect(state().comparison).toBeNull();
        expect(state().comparisonError).toBeNull();
    });

    it('切换算法同样清空误差表（表只对产生它的算法组合有效）', () => {
        state().runComparison();
        expect(state().comparison).not.toBeNull();
        state().setSolver('euler');
        expect(state().comparison).toBeNull();
    });

    it('解析解不可用时重新对比给出理由且不产生表', () => {
        state().setGround({ enabled: true });
        state().runComparison();
        expect(state().comparison).toBeNull();
        expect(state().comparisonError).toContain('独立参考解');
    });
});

describe('freeLabStore · 越界提示与取景（修正 D4 / D6）', () => {
    beforeEach(resetStore);

    it('notifyAdjusted 写入可见提示（供数值控件夹取时调用）', () => {
        state().notifyAdjusted('质量 m 已调整到允许范围 0.1–10 kg（输入 0，采用 0.1）');
        expect(state().notice?.kind).toBe('info');
        expect(state().notice?.message).toContain('已调整到允许范围');
    });

    it('fitContent 重新取景：不改配置、回到 t=0、结果仍在', () => {
        state().seek(0.5);
        const before = state().exportJson();
        state().fitContent();
        expect(state().exportJson()).toBe(before);
        expect(state().time).toBe(0);
        expect(state().simulation).not.toBeNull();
    });
});
