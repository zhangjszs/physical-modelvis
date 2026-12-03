import { create } from 'zustand';
import type { FieldSource, Vector3D, CompositionParticle, CompositionSimResult, ValidationResult } from 'physics-core';
import { simulateComposition, validateComposition } from 'physics-core';
import { snapVector } from '../utils/compositionCoords';
import { FIELD_LINE_DENSITY, clampFieldLineDensity } from '../components/composition/fieldLineSeeds';
import { getCompositionTemplate } from '../components/composition/compositionTemplates';
import { autoSlot, sourceAt, sourcePosition, validateDrop } from '../components/composition/placement';
/**
 * 组合实验台状态 (L4) — 器材布置 + 粒子 + 自动重仿真。
 *
 * 重仿真时机: add / remove / 参数修改 / 粒子修改 / commit (拖拽松手)。
 * 拖拽进行中 (moveSource) **不**重仿真 — 强磁场源每步要算 96 段毕奥-萨伐尔,
 * 逐帧重算会卡顿; 拖拽中轨迹短暂滞留旧值, 松手即刷新。
 *
 * 场线 (L5): 场线只依赖 sources, 与粒子/轨迹无关。任何 sources 变化 (含拖拽
 * 中的 moveSource) 自增 fieldLineRevision, 渲染层订阅它并按 100ms 节流重建 —
 * 于是拖拽中场线实时跟手, 而昂贵的轨迹仿真仍只在松手后重算。
 */

export type SourceKind = FieldSource['kind'];

/** 已放置的器材 — id 稳定, 供 3D 选中/拖拽与检查器定位 */
export interface PlacedSource {
    readonly id: string;
    readonly source: FieldSource;
}

/** 各类器材的新建默认参数与默认摆放高度 (物理 z, m) */
export const SOURCE_DEFAULTS: Record<SourceKind, { source: FieldSource; height: number }> = {
    'point-charge': { source: { kind: 'point-charge', charge: 2e-6, position: { x: 0, y: 0, z: 0.15 } }, height: 0.15 },
    'charged-plate': {
        source: { kind: 'charged-plate', sigma: 2e-6, center: { x: 0, y: 0, z: 0.4 }, normal: { x: 0, y: 1, z: 0 } },
        height: 0.4
    },
    'straight-wire': {
        source: { kind: 'straight-wire', current: 10, point: { x: 0, y: 0, z: 0.2 }, direction: { x: 0, y: 1, z: 0 } },
        height: 0.2
    },
    'circular-coil': {
        source: {
            kind: 'circular-coil',
            current: 5,
            turns: 20,
            radius: 0.15,
            center: { x: 0, y: 0, z: 0.15 },
            axis: { x: 0, y: 1, z: 0 }
        },
        height: 0.15
    },
    'bar-magnet': {
        source: {
            kind: 'bar-magnet',
            magneticMoment: 5,
            center: { x: 0, y: 0, z: 0.15 },
            direction: { x: 0, y: 1, z: 0 },
            length: 0.2
        },
        height: 0.15
    },
    /**
     * 匀强磁场区默认: B = 1mT 沿 +y (朝向固定, #114), 盒 0.4×0.3×0.3m。
     * 1mT 为演示量级 — 显著大于导线/线圈在盒尺度上的杂散场 (μT 级),
     * 粒子偏转与场线走向肉眼可辨, 又不至于让 Boris 步数爆炸。
     */
    'uniform-field-zone': {
        source: {
            kind: 'uniform-field-zone',
            field: { x: 0, y: 1e-3, z: 0 },
            center: { x: 0, y: 0, z: 0.15 },
            size: { x: 0.4, y: 0.3, z: 0.3 }
        },
        height: 0.15
    }
};

const PARTICLE_DEFAULT: CompositionParticle = {
    charge: 5e-7,
    mass: 2e-7,
    position: { x: 0.6, y: 0, z: 0.3 },
    velocity: { x: -0.8, y: 0, z: 0 }
};

const DURATION_DEFAULT = 2;
const SAMPLE_COUNT_DEFAULT = 800;

let nextId = 1;

type Layout = Pick<
    CompositionState,
    | 'sources'
    | 'selectedId'
    | 'particle'
    | 'duration'
    | 'sampleCount'
    | 'showElectricFieldLines'
    | 'showMagneticFieldLines'
    | 'fieldLineDensity'
    | 'activeTemplateId'
>;

const HISTORY_LIMIT = 50;

function layoutOf(s: CompositionState): Layout {
    const {
        sources,
        selectedId,
        particle,
        duration,
        sampleCount,
        showElectricFieldLines,
        showMagneticFieldLines,
        fieldLineDensity,
        activeTemplateId
    } = s;
    return {
        sources,
        selectedId,
        particle,
        duration,
        sampleCount,
        showElectricFieldLines,
        showMagneticFieldLines,
        fieldLineDensity,
        activeTemplateId
    };
}

function remember(s: CompositionState): Pick<CompositionState, 'undoStack' | 'redoStack'> {
    return { undoStack: [...s.undoStack.slice(1 - HISTORY_LIMIT), layoutOf(s)], redoStack: [] };
}

interface CompositionState {
    sources: PlacedSource[];
    selectedId: string | null;
    /**
     * 悬停器材 id (#166 P0 S-6): 3D hover 与器材列表行 hover 的双向联动字段。
     * 纯 UI 状态 — 写入不触发重仿真、不自增 fieldLineRevision (规格 §6.1)。
     */
    hoverId: string | null;
    /** 当前激活的预设实验模板 ID (null = 空白台或已自定义) */
    activeTemplateId: string | null;
    particle: CompositionParticle;
    duration: number;
    sampleCount: number;
    /** 最近一次重仿真的结果 (校验或求解失败时清空为 null) */
    result: CompositionSimResult | null;
    /** 校验/求解的当前问题 (null = 状态健康) */
    validationMessage: string | null;

    /** 显示电场线 (默认开) */
    showElectricFieldLines: boolean;
    /** 显示磁场线 (默认关, 避免默认画面过密) */
    showMagneticFieldLines: boolean;
    /** 场线密度倍率 (#93): 0.5 疏 / 1 标准 / 2 密 (渲染层订阅后即时重建) */
    fieldLineDensity: number;
    /** sources 发生变化即自增 — 渲染层据此节流重建场线 */
    fieldLineRevision: number;

    undoStack: Layout[];
    redoStack: Layout[];
    placementNotice: string | null;
    undo: () => void;
    redo: () => void;
    addSource: (kind: SourceKind, position?: Vector3D) => void;
    placeSource: (id: string, position: Vector3D) => void;
    /** 拖拽中更新位置 (吸附后), 不触发重仿真 */
    moveSource: (id: string, position: Vector3D) => void;
    /** 拖拽结束/外部修改后重仿真 */
    commit: () => void;
    updateSourceParams: (id: string, patch: Record<string, unknown>) => void;
    /** 更新器材的向量型参数 (匀强磁场区的 field/size; 合并式更新 + 重仿真) */
    updateSourceVector: (id: string, key: 'size' | 'field', patch: Partial<Vector3D>) => void;
    removeSource: (id: string) => void;
    select: (id: string | null) => void;
    /** 设置悬停器材 (null = 移出); 纯 UI, 不触发重仿真/场线刷新 */
    setHover: (id: string | null) => void;
    setParticle: (patch: Partial<CompositionParticle>) => void;
    setDuration: (duration: number) => void;
    toggleElectricFieldLines: () => void;
    toggleMagneticFieldLines: () => void;
    /** 设置场线密度倍率 (夹取到档位区间, #93) */
    setFieldLineDensity: (density: number) => void;
    /** 加载预设实验模板 (单次 commit 替换场源/粒子/时长/场线并重仿真) */
    loadTemplate: (id: string) => void;
    resetLab: () => void;
}

function recompute(state: CompositionState): Partial<CompositionState> {
    const experiment = {
        sources: state.sources.map(p => p.source),
        particle: state.particle,
        duration: state.duration,
        sampleCount: state.sampleCount
    };
    const validation: ValidationResult = validateComposition(experiment);
    if (!validation.valid) {
        return { result: null, validationMessage: validation.errors.map(e => e.message).join('; ') };
    }
    try {
        const result = simulateComposition(experiment);
        return { result, validationMessage: null };
    } catch (err) {
        return { result: null, validationMessage: err instanceof Error ? err.message : String(err) };
    }
}

export const useCompositionStore = create<CompositionState>((set, get) => ({
    sources: [],
    selectedId: null,
    hoverId: null,
    particle: { ...PARTICLE_DEFAULT },
    duration: DURATION_DEFAULT,
    sampleCount: SAMPLE_COUNT_DEFAULT,
    result: null,
    validationMessage: null,
    showElectricFieldLines: true,
    showMagneticFieldLines: false,
    fieldLineDensity: FIELD_LINE_DENSITY.default,
    fieldLineRevision: 0,
    activeTemplateId: null,
    undoStack: [],
    redoStack: [],
    placementNotice: null,

    undo: () =>
        set(s => {
            const layout = s.undoStack.at(-1);
            if (!layout) return s;
            return {
                ...layout,
                undoStack: s.undoStack.slice(0, -1),
                redoStack: [...s.redoStack, layoutOf(s)],
                hoverId: null,
                placementNotice: null,
                fieldLineRevision: s.fieldLineRevision + 1,
                ...recompute({ ...s, ...layout })
            };
        }),

    redo: () =>
        set(s => {
            const layout = s.redoStack.at(-1);
            if (!layout) return s;
            return {
                ...layout,
                redoStack: s.redoStack.slice(0, -1),
                undoStack: [...s.undoStack.slice(1 - HISTORY_LIMIT), layoutOf(s)],
                hoverId: null,
                placementNotice: null,
                fieldLineRevision: s.fieldLineRevision + 1,
                ...recompute({ ...s, ...layout })
            };
        }),

    addSource: (kind, position) => {
        set(s => {
            const source = SOURCE_DEFAULTS[kind].source;
            const others = s.sources.map(p => p.source);
            const drop = position ? validateDrop(sourceAt(source, position), others) : autoSlot(source, others);
            if (!drop || drop.level === 'invalid')
                return { placementNotice: drop?.reason ?? '附近没有可用位置，请拖入空位' };
            let id: string;
            do {
                id = `${kind}-${nextId++}`;
            } while (s.sources.some(p => p.id === id));
            const next = {
                ...remember(s),
                sources: [...s.sources, { id, source: sourceAt(source, drop.position) }],
                selectedId: id,
                activeTemplateId: null,
                fieldLineRevision: s.fieldLineRevision + 1,
                placementNotice: drop.level === 'warning' ? drop.reason : null
            };
            return { ...next, ...recompute({ ...s, ...next }) };
        });
    },

    placeSource: (id, position) =>
        set(s => {
            const placed = s.sources.find(p => p.id === id);
            if (!placed) return s;
            const cur = sourcePosition(placed.source);
            const nextPos = position;
            if (cur.x === nextPos.x && cur.y === nextPos.y && cur.z === nextPos.z) return s;
            const source = sourceAt(placed.source, nextPos);
            const drop = validateDrop(
                source,
                s.sources.filter(p => p.id !== id).map(p => p.source)
            );
            if (drop.level === 'invalid') return { placementNotice: drop.reason };
            const next = {
                ...remember(s),
                sources: s.sources.map(p => (p.id === id ? { id, source } : p)),
                activeTemplateId: null,
                fieldLineRevision: s.fieldLineRevision + 1,
                placementNotice: drop.level === 'warning' ? drop.reason : null
            };
            return { ...next, ...recompute({ ...s, ...next }) };
        }),

    moveSource: (id, position) => {
        set(s => {
            const nextPos = snapVector(position);
            let changed = false;
            const sources = s.sources.map(p => {
                if (p.id !== id) return p;
                const cur = sourcePosition(p.source);
                if (cur.x === nextPos.x && cur.y === nextPos.y && cur.z === nextPos.z) return p;
                changed = true;
                return { ...p, source: sourceAt(p.source, nextPos) };
            });
            if (!changed) return s;
            return {
                sources,
                activeTemplateId: null,
                fieldLineRevision: s.fieldLineRevision + 1
            };
        });
    },

    commit: () => set(s => ({ activeTemplateId: null, ...recompute(s) })),

    updateSourceParams: (id, patch) => {
        set(s => {
            if (!s.sources.some(p => p.id === id)) return s;
            const orientation = ['axis', 'normal', 'direction'].some(key => key in patch);
            const next: Partial<CompositionState> = {
                ...(orientation ? remember(s) : { redoStack: [] }),
                sources: s.sources.map(p =>
                    p.id === id ? { ...p, source: { ...p.source, ...patch } as FieldSource } : p
                ),
                activeTemplateId: null,
                fieldLineRevision: s.fieldLineRevision + 1
            };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    updateSourceVector: (id, key, patch) => {
        set(s => {
            const next: Partial<CompositionState> = {
                sources: s.sources.map(p => {
                    if (p.id !== id || p.source.kind !== 'uniform-field-zone') return p;
                    return { ...p, source: { ...p.source, [key]: { ...p.source[key], ...patch } } as FieldSource };
                }),
                activeTemplateId: null,
                redoStack: [],
                fieldLineRevision: s.fieldLineRevision + 1
            };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    removeSource: id => {
        set(s => {
            if (!s.sources.some(p => p.id === id)) return s;
            const next: Partial<CompositionState> = {
                ...remember(s),
                sources: s.sources.filter(p => p.id !== id),
                selectedId: s.selectedId === id ? null : s.selectedId,
                hoverId: s.hoverId === id ? null : s.hoverId,
                activeTemplateId: null,
                fieldLineRevision: s.fieldLineRevision + 1
            };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    select: id => set({ selectedId: id }),
    setHover: id => set({ hoverId: id }),

    setParticle: patch => {
        set(s => {
            const next: Partial<CompositionState> = {
                particle: { ...s.particle, ...patch },
                activeTemplateId: null,
                redoStack: []
            };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    setDuration: duration => {
        if (!Number.isFinite(duration) || duration <= 0) {
            set({
                activeTemplateId: null,
                result: null,
                redoStack: [],
                validationMessage: '仿真时长必须为大于 0 的有限数值'
            });
            return;
        }
        set(() => {
            const next: Partial<CompositionState> = { duration, activeTemplateId: null, redoStack: [] };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    toggleElectricFieldLines: () => set(s => ({ showElectricFieldLines: !s.showElectricFieldLines, redoStack: [] })),
    toggleMagneticFieldLines: () => set(s => ({ showMagneticFieldLines: !s.showMagneticFieldLines, redoStack: [] })),
    setFieldLineDensity: density => set({ fieldLineDensity: clampFieldLineDensity(density), redoStack: [] }),

    loadTemplate: id => {
        const template = getCompositionTemplate(id);
        if (!template) return;
        set(s => {
            const placedSources: PlacedSource[] = template.sources.map(src => ({
                id: `${src.kind}-${nextId++}`,
                source: JSON.parse(JSON.stringify(src))
            }));
            const next: Partial<CompositionState> = {
                ...remember(s),
                sources: placedSources,
                selectedId: null,
                activeTemplateId: template.id,
                particle: {
                    ...template.particle,
                    position: { ...template.particle.position },
                    velocity: { ...template.particle.velocity }
                },
                duration: template.duration,
                sampleCount: template.sampleCount ?? SAMPLE_COUNT_DEFAULT,
                showElectricFieldLines: template.showElectricFieldLines ?? true,
                showMagneticFieldLines: template.showMagneticFieldLines ?? false,
                fieldLineRevision: s.fieldLineRevision + 1
            };
            return { ...next, ...recompute({ ...get(), ...next } as CompositionState) };
        });
    },

    resetLab: () => {
        nextId = 1;
        set(s => ({
            ...(s.sources.length > 0 ? remember(s) : {}),
            placementNotice: null,
            sources: [],
            selectedId: null,
            hoverId: null,
            activeTemplateId: null,
            particle: { ...PARTICLE_DEFAULT },
            duration: DURATION_DEFAULT,
            result: null,
            validationMessage: null,
            fieldLineRevision: s.fieldLineRevision + 1
        }));
    }
}));
