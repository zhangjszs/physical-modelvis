import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as physicsCore from 'physics-core';
import { useCompositionStore, SOURCE_DEFAULTS } from '../../src/store/compositionStore';

/**
 * compositionStore 行为测试 — 器材增删改 / 自动重仿真时机 / 校验反馈
 * (store 为全局单例, 每例前 resetLab 清场)
 */
describe('compositionStore 组合实验台状态', () => {
    beforeEach(() => {
        useCompositionStore.getState().resetLab();
    });

    it('addSource 后自动重仿真: 得到完整引擎轨迹', () => {
        useCompositionStore.getState().addSource('point-charge');
        const { sources, result, validationMessage } = useCompositionStore.getState();
        expect(sources).toHaveLength(1);
        expect(sources[0]!.source.kind).toBe('point-charge');
        expect(validationMessage).toBeNull();
        expect(result).not.toBeNull();
        // 默认 sampleCount=800 → 轨迹 801 帧
        expect(result!.trajectory).toHaveLength(801);
        expect(result!.completed).toBe(true);
    });

    it('moveSource 只更新位置, 不触发重仿真 (拖拽性能约定)', () => {
        useCompositionStore.getState().addSource('point-charge');
        const before = useCompositionStore.getState().result;
        const id = useCompositionStore.getState().sources[0]!.id;
        useCompositionStore.getState().moveSource(id, { x: 0.2, y: 0.05, z: 0.15 });
        const after = useCompositionStore.getState().result;
        expect(after).toBe(before); // 同一引用 = 未重算
        // 位置已吸附到网格并写入 position 字段
        expect(useCompositionStore.getState().sources[0]!.source).toMatchObject({
            position: { x: 0.2, y: 0.05, z: 0.15 }
        });
    });

    it('commit 拖拽松手后重仿真, 结果引用更新', () => {
        useCompositionStore.getState().addSource('point-charge');
        const before = useCompositionStore.getState().result;
        useCompositionStore.getState().commit();
        expect(useCompositionStore.getState().result).not.toBe(before);
    });

    it('updateSourceParams 重仿真; 非法参数清除旧结果并给红牌', () => {
        useCompositionStore.getState().addSource('circular-coil');
        const good = useCompositionStore.getState().result;
        expect(good).not.toBeNull();
        const id = useCompositionStore.getState().sources[0]!.id;
        useCompositionStore.getState().updateSourceParams(id, { radius: -1 });
        const { sources, result, validationMessage } = useCompositionStore.getState();
        expect(sources[0]!.source).toMatchObject({ radius: -1 });
        expect(validationMessage).toContain('半径');
        expect(result).toBeNull();
    });

    it('updateSourceParams 支持方向类字段 (线圈 axis / 极板 normal / 导线与磁铁 direction) 且触发重仿真与场线刷新', () => {
        // 线圈 axis
        useCompositionStore.getState().addSource('circular-coil');
        const coilId = useCompositionStore.getState().sources[0]!.id;
        const res1 = useCompositionStore.getState().result;
        const rev1 = useCompositionStore.getState().fieldLineRevision;

        useCompositionStore.getState().updateSourceParams(coilId, { axis: { x: 1, y: 0, z: 0 } });
        expect(useCompositionStore.getState().sources[0]!.source).toMatchObject({
            axis: { x: 1, y: 0, z: 0 }
        });
        expect(useCompositionStore.getState().result).not.toBe(res1);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(rev1 + 1);

        // 极板 normal
        useCompositionStore.getState().addSource('charged-plate');
        const plateId = useCompositionStore.getState().sources[1]!.id;
        useCompositionStore.getState().updateSourceParams(plateId, { normal: { x: 0, y: 0, z: 1 } });
        expect(useCompositionStore.getState().sources[1]!.source).toMatchObject({
            normal: { x: 0, y: 0, z: 1 }
        });

        // 导线 direction
        useCompositionStore.getState().addSource('straight-wire');
        const wireId = useCompositionStore.getState().sources[2]!.id;
        useCompositionStore.getState().updateSourceParams(wireId, { direction: { x: 1, y: 0, z: 0 } });
        expect(useCompositionStore.getState().sources[2]!.source).toMatchObject({
            direction: { x: 1, y: 0, z: 0 }
        });

        // 条形磁铁 direction
        useCompositionStore.getState().addSource('bar-magnet');
        const magnetId = useCompositionStore.getState().sources[3]!.id;
        useCompositionStore.getState().updateSourceParams(magnetId, { direction: { x: 0, y: 0, z: 1 } });
        expect(useCompositionStore.getState().sources[3]!.source).toMatchObject({
            direction: { x: 0, y: 0, z: 1 }
        });

        expect(useCompositionStore.getState().validationMessage).toBeNull();
    });

    it('粒子参数非法 → validationMessage; 合法后恢复', () => {
        useCompositionStore.getState().addSource('point-charge');
        useCompositionStore.getState().setParticle({ mass: 0 });
        expect(useCompositionStore.getState().validationMessage).toContain('质量');
        useCompositionStore.getState().setParticle({ mass: 2e-7 });
        expect(useCompositionStore.getState().validationMessage).toBeNull();
    });

    it('removeSource 同步清选中态并重仿真', () => {
        useCompositionStore.getState().addSource('straight-wire');
        const id = useCompositionStore.getState().sources[0]!.id;
        expect(useCompositionStore.getState().selectedId).toBe(id);
        useCompositionStore.getState().removeSource(id);
        const { sources, selectedId } = useCompositionStore.getState();
        expect(sources).toHaveLength(0);
        expect(selectedId).toBeNull();
    });

    it('select 纯选中 (#166 S-5): 不动 sources/result 引用/fieldLineRevision (A-4 store 面)', () => {
        useCompositionStore.getState().addSource('point-charge');
        const id = useCompositionStore.getState().sources[0]!.id;
        const before = useCompositionStore.getState().result;
        const revision = useCompositionStore.getState().fieldLineRevision;
        useCompositionStore.getState().select(id);
        expect(useCompositionStore.getState().selectedId).toBe(id);
        useCompositionStore.getState().select(null);
        expect(useCompositionStore.getState().selectedId).toBeNull();
        // 纯选中/取消选中: 位置不变、结果引用不变、场线版本不变
        expect(useCompositionStore.getState().result).toBe(before);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(revision);
    });

    it('hover 纯 UI (#166 S-6): setHover 不重仿真、不自增 fieldLineRevision; 悬停被删器材时自动清空', () => {
        useCompositionStore.getState().addSource('point-charge');
        useCompositionStore.getState().addSource('straight-wire');
        const q1 = useCompositionStore.getState().sources[0]!.id;
        const w1 = useCompositionStore.getState().sources[1]!.id;
        const before = useCompositionStore.getState().result;
        const revision = useCompositionStore.getState().fieldLineRevision;

        useCompositionStore.getState().setHover(w1);
        expect(useCompositionStore.getState().hoverId).toBe(w1);
        useCompositionStore.getState().setHover(null);
        expect(useCompositionStore.getState().hoverId).toBeNull();
        expect(useCompositionStore.getState().result).toBe(before);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(revision);

        // 删除正被悬停的器材 → 悬停指向自动清空 (不残留失效 id)
        useCompositionStore.getState().setHover(q1);
        useCompositionStore.getState().removeSource(q1);
        expect(useCompositionStore.getState().hoverId).toBeNull();
    });

    it('各类器材默认参数全部通过引擎校验 (可添加即可用)', () => {
        const kinds = Object.keys(SOURCE_DEFAULTS) as Array<keyof typeof SOURCE_DEFAULTS>;
        for (const kind of kinds) {
            useCompositionStore.getState().addSource(kind);
        }
        const { sources, validationMessage, result } = useCompositionStore.getState();
        expect(sources).toHaveLength(kinds.length);
        expect(validationMessage).toBeNull();
        expect(result).not.toBeNull();
    });

    it('updateSourceVector 合并式更新向量参数并重仿真 (匀强磁场区三轴尺寸)', () => {
        useCompositionStore.getState().addSource('uniform-field-zone');
        const id = useCompositionStore.getState().sources[0]!.id;
        useCompositionStore.getState().updateSourceVector(id, 'size', { x: 0.5 });
        const source = useCompositionStore.getState().sources[0]!.source;
        expect(source.kind).toBe('uniform-field-zone');
        if (source.kind === 'uniform-field-zone') {
            expect(source.size).toMatchObject({ x: 0.5, y: 0.3, z: 0.3 });
        }
        expect(useCompositionStore.getState().validationMessage).toBeNull();
        expect(useCompositionStore.getState().result).not.toBeNull();
    });

    it('场线开关默认 E 开 / B 关, toggle 可翻转', () => {
        const initial = useCompositionStore.getState();
        expect(initial.showElectricFieldLines).toBe(true);
        expect(initial.showMagneticFieldLines).toBe(false);
        initial.toggleElectricFieldLines();
        initial.toggleMagneticFieldLines();
        expect(useCompositionStore.getState().showElectricFieldLines).toBe(false);
        expect(useCompositionStore.getState().showMagneticFieldLines).toBe(true);
    });

    it('fieldLineRevision 时机: 拖拽 moveSource 自增而轨迹不重算; 粒子/时长变化不自增', () => {
        useCompositionStore.getState().addSource('point-charge');
        const id = useCompositionStore.getState().sources[0]!.id;
        const revisionBeforeDrag = useCompositionStore.getState().fieldLineRevision;
        const resultBeforeDrag = useCompositionStore.getState().result;

        // 拖拽中: 场线版本号自增 (渲染层据此节流重建, 实时跟手), 但昂贵的轨迹不重算
        useCompositionStore.getState().moveSource(id, { x: 0.2, y: 0.1, z: 0.15 });
        expect(useCompositionStore.getState().result).toBe(resultBeforeDrag);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(revisionBeforeDrag + 1);

        // 粒子/时长变化不涉及 sources, 版本号保持 → 不触发场线重建
        const revisionAfterDrag = useCompositionStore.getState().fieldLineRevision;
        useCompositionStore.getState().setParticle({ charge: 1e-6 });
        useCompositionStore.getState().setDuration(3);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(revisionAfterDrag);
    });

    it('fieldLineRevision 时机: 增删器材 / 改参数均自增', () => {
        const r0 = useCompositionStore.getState().fieldLineRevision;
        useCompositionStore.getState().addSource('straight-wire');
        const r1 = useCompositionStore.getState().fieldLineRevision;
        expect(r1).toBe(r0 + 1);
        const id = useCompositionStore.getState().sources[0]!.id;
        useCompositionStore.getState().updateSourceParams(id, { current: 12 });
        expect(useCompositionStore.getState().fieldLineRevision).toBe(r1 + 1);
        useCompositionStore.getState().removeSource(id);
        expect(useCompositionStore.getState().fieldLineRevision).toBe(r1 + 2);
    });

    it('场线密度 (#93): 默认 1, 夹取到 [0.5, 2], 非有限回落 1; 不触发 revision', () => {
        const s0 = useCompositionStore.getState();
        expect(s0.fieldLineDensity).toBe(1);
        const revision0 = s0.fieldLineRevision;

        s0.setFieldLineDensity(2);
        expect(useCompositionStore.getState().fieldLineDensity).toBe(2);

        useCompositionStore.getState().setFieldLineDensity(0);
        expect(useCompositionStore.getState().fieldLineDensity).toBe(0.5); // 越界夹取到 min

        useCompositionStore.getState().setFieldLineDensity(100);
        expect(useCompositionStore.getState().fieldLineDensity).toBe(2); // 越界夹取到 max

        useCompositionStore.getState().setFieldLineDensity(Number.NaN);
        expect(useCompositionStore.getState().fieldLineDensity).toBe(1); // 非有限回落默认

        // 密度由渲染层直接订阅 (与 E/B 开关同款即时重画), 不走 sources 版本号
        expect(useCompositionStore.getState().fieldLineRevision).toBe(revision0);
    });
    it('loadTemplate 针对每个模板成功加载且 result.completed 为 true，场源数量精确匹配 3/3/2/1 与激活 ID 正确', () => {
        const store = useCompositionStore.getState();
        const expectedSourceCounts: ReadonlyArray<{ id: string; count: number }> = [
            { id: 'velocity-selector', count: 3 },
            { id: 'mass-spectrometer', count: 3 },
            { id: 'electric-deflection', count: 2 },
            { id: 'magnetic-focusing', count: 1 }
        ];

        for (const { id: tid, count } of expectedSourceCounts) {
            store.resetLab();
            expect(useCompositionStore.getState().sources).toHaveLength(0);

            store.loadTemplate(tid);
            const s = useCompositionStore.getState();
            expect(s.activeTemplateId).toBe(tid);
            expect(s.sources).toHaveLength(count);
            expect(s.result).not.toBeNull();
            expect(s.result!.completed).toBe(true);
            expect(s.result!.trajectory.length).toBeGreaterThan(50);
            expect(s.validationMessage).toBeNull();
        }
    });

    it('loadTemplate 走单次 commit: 一次性替换并重仿真，fieldLineRevision 仅自增 1', () => {
        const store = useCompositionStore.getState();
        store.resetLab();
        const rev0 = useCompositionStore.getState().fieldLineRevision;

        // 加载包含 3 个场源的模板
        store.loadTemplate('velocity-selector');
        const s = useCompositionStore.getState();
        expect(s.sources).toHaveLength(3);
        // fieldLineRevision 仅自增 1 (单次 commit 约定，绝非逐器材累加)
        expect(s.fieldLineRevision).toBe(rev0 + 1);
        expect(s.result?.completed).toBe(true);
    });

    it('loadTemplate 后仅选中器材保持激活；实际拖动移动 + commit / 添加器材 / 修改参数 / 清空实验台均清除 activeTemplateId', () => {
        const store = useCompositionStore.getState();
        store.loadTemplate('magnetic-focusing');
        expect(useCompositionStore.getState().activeTemplateId).toBe('magnetic-focusing');
        const coilId = useCompositionStore.getState().sources[0]!.id;

        // 仅选中器材或取消选中，保持模板激活
        store.select(coilId);
        expect(useCompositionStore.getState().selectedId).toBe(coilId);
        expect(useCompositionStore.getState().activeTemplateId).toBe('magnetic-focusing');
        store.select(null);
        expect(useCompositionStore.getState().activeTemplateId).toBe('magnetic-focusing');

        // 传相同坐标 (未发生真实位移) 保持模板激活
        store.moveSource(coilId, { x: 0, y: 0, z: 0.25 });
        expect(useCompositionStore.getState().activeTemplateId).toBe('magnetic-focusing');

        // 真实拖动移动 + commit 松手后清除 activeTemplateId 并触发重仿真
        const prevResult = useCompositionStore.getState().result;
        store.moveSource(coilId, { x: 0.25, y: 0.1, z: 0.25 });
        expect(useCompositionStore.getState().activeTemplateId).toBeNull();
        store.commit();
        expect(useCompositionStore.getState().activeTemplateId).toBeNull();
        expect(useCompositionStore.getState().result).not.toBe(prevResult);

        // 改粒子参数
        store.loadTemplate('velocity-selector');
        expect(useCompositionStore.getState().activeTemplateId).toBe('velocity-selector');
        store.setParticle({ charge: 2e-4 });
        expect(useCompositionStore.getState().activeTemplateId).toBeNull();

        // 加器材
        store.loadTemplate('velocity-selector');
        store.addSource('point-charge');
        expect(useCompositionStore.getState().activeTemplateId).toBeNull();

        // 清空
        store.loadTemplate('velocity-selector');
        store.resetLab();
        expect(useCompositionStore.getState().activeTemplateId).toBeNull();
    });

    it('loadTemplate 传入非法 ID 时静默忽略，不破坏现有状态', () => {
        const store = useCompositionStore.getState();
        store.resetLab();
        store.addSource('bar-magnet');
        const sBefore = useCompositionStore.getState();

        store.loadTemplate('non-existent-template-id');
        const sAfter = useCompositionStore.getState();
        expect(sAfter.sources).toHaveLength(sBefore.sources.length);
        expect(sAfter.activeTemplateId).toBeNull();
    });

    it('resetLab 重置器材序号计数器: 加载模板与增删后清空再添加仍从 #1 起编', () => {
        const store = useCompositionStore.getState();
        store.loadTemplate('velocity-selector'); // 消耗 3 个序号
        store.addSource('point-charge'); // 消耗第 4 个序号
        const fourthId = useCompositionStore.getState().sources[3]!.id;
        store.removeSource(fourthId);

        store.resetLab();
        store.addSource('point-charge');
        const placed = useCompositionStore.getState().sources[0]!;
        expect(placed.id).toBe('point-charge-1');
        expect(placed.source.kind).toBe('point-charge');
        if (placed.source.kind === 'point-charge') {
            expect(placed.source.position).toEqual({ x: 0, y: 0, z: 0.15 });
        }
    });

    it('合法 → mass=0 清空旧 result → 恢复质量重出新结果 (#190)', () => {
        const store = useCompositionStore.getState();
        store.loadTemplate('velocity-selector');
        const firstResult = useCompositionStore.getState().result;
        expect(firstResult).not.toBeNull();

        store.setParticle({ mass: 0 });
        expect(useCompositionStore.getState().validationMessage).toContain('质量');
        expect(useCompositionStore.getState().result).toBeNull();

        store.setParticle({ mass: 2e-7 });
        const recovered = useCompositionStore.getState();
        expect(recovered.validationMessage).toBeNull();
        expect(recovered.result).not.toBeNull();
        expect(recovered.result).not.toBe(firstResult);
    });

    it('场源零向量 / 负尺寸等非法参数清空旧 result, 恢复合法后重新生成 (#190)', () => {
        const store = useCompositionStore.getState();
        store.addSource('uniform-field-zone');
        const id = useCompositionStore.getState().sources[0]!.id;
        expect(useCompositionStore.getState().result).not.toBeNull();

        store.updateSourceVector(id, 'size', { x: -0.2 });
        expect(useCompositionStore.getState().result).toBeNull();
        expect(useCompositionStore.getState().validationMessage).not.toBeNull();

        store.updateSourceVector(id, 'size', { x: 0.4 });
        expect(useCompositionStore.getState().validationMessage).toBeNull();
        expect(useCompositionStore.getState().result).not.toBeNull();
    });

    it('setDuration 非法值 (0 / 负数 / NaN) 清空 result 并写入 validationMessage, 恢复后重算 (#190)', () => {
        const store = useCompositionStore.getState();
        store.addSource('point-charge');
        expect(useCompositionStore.getState().result).not.toBeNull();

        for (const bad of [0, -1, Number.NaN]) {
            store.setDuration(2);
            expect(useCompositionStore.getState().result).not.toBeNull();
            store.setDuration(bad);
            expect(useCompositionStore.getState().result).toBeNull();
            expect(useCompositionStore.getState().validationMessage).toContain('时长');
        }

        store.setDuration(1.5);
        expect(useCompositionStore.getState().validationMessage).toBeNull();
        expect(useCompositionStore.getState().result).not.toBeNull();
    });

    it('simulateComposition 抛出异常时清空旧 result 并反馈错误 (#190)', () => {
        const store = useCompositionStore.getState();
        store.addSource('point-charge');
        expect(useCompositionStore.getState().result).not.toBeNull();

        const spy = vi.spyOn(physicsCore, 'simulateComposition').mockImplementationOnce(() => {
            throw new Error('模拟求解数值发散');
        });
        try {
            store.commit();
            expect(useCompositionStore.getState().result).toBeNull();
            expect(useCompositionStore.getState().validationMessage).toBe('模拟求解数值发散');
        } finally {
            spy.mockRestore();
        }
    });
});

describe('structural placement history', () => {
    beforeEach(() => {
        useCompositionStore.getState().resetLab();
        useCompositionStore.setState({ undoStack: [], redoStack: [] });
    });

    it('retains 20 distinct placements and restores their ids, selection and positions', () => {
        const store = useCompositionStore.getState;
        for (let i = 0; i < 20; i++) store().addSource('point-charge');
        expect(store().sources).toHaveLength(20);
        const snapshot = store().sources;
        const selected = store().selectedId;
        expect(store().undoStack.every(layout => !('result' in layout))).toBe(true);
        for (let i = 0; i < 20; i++) store().undo();
        expect(store().sources).toEqual([]);
        for (let i = 0; i < 20; i++) store().redo();
        expect(store().sources).toEqual(snapshot);
        expect(store().selectedId).toBe(selected);
    });

    it('commits a height change once, skips no-ops, and restores on undo', () => {
        const store = useCompositionStore.getState;
        store().addSource('point-charge');
        const id = store().selectedId!;
        const previousSources = store().sources;
        const previousResult = store().result;
        const revision = store().fieldLineRevision;
        store().placeSource(id, { x: 0, y: 0, z: 0.5 });
        expect(store().fieldLineRevision).toBe(revision + 1);
        expect(store().result).not.toBe(previousResult);
        store().placeSource(id, { x: 0, y: 0, z: 0.5 });
        expect(store().fieldLineRevision).toBe(revision + 1);
        expect(store().undoStack).toHaveLength(2);
        store().undo();
        expect(store().sources).toEqual(previousSources);
        store().placeSource(id, { x: 0, y: 0, z: 0.6 });
        expect(store().redoStack).toEqual([]);
    });
});

it('does not let redo overwrite a new particle edit', () => {
    const store = useCompositionStore.getState;
    store().resetLab();
    store().addSource('point-charge');
    store().undo();
    store().setParticle({ mass: 1e-7 });
    store().redo();
    expect(store().sources).toHaveLength(0);
    expect(store().particle.mass).toBe(1e-7);
});
