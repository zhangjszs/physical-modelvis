import type { ExperimentDefinition, ExperimentMeta } from '../types.js';
import { EXPERIMENT_CONTRACT_VERSION } from '../types.js';
import { FREE_LAB_CONFIG_CODEC } from './config.js';
import type { FreeLabConfig } from './config.js';
import { FREE_LAB_MODEL } from './model.js';
import {
    FREE_LAB_CHART_KEYS,
    FREE_LAB_SOLVER_KINDS,
    freeLabAvailability,
    freeLabReference,
    runFreeLab
} from './simulation.js';
import { createFreeLabPlayback } from './playback.js';
import { buildFreeLabScene } from './rendering.js';
import { FREE_LAB_MEASUREMENT } from './measurement.js';
import { FREE_LAB_TEACHING } from './teaching.js';

/**
 * WP07 增量 2 — 自由实验台的 `ExperimentDefinition` 装配
 *
 * 这里是八层**唯一的汇合点**：任何一层都不 `import` 另一层的实现（只依赖 `types.ts`
 * 里的接口），装配处负责把它们串起来。因此：
 *   - 换求解器不动渲染；
 *   - 换渲染框架（Canvas → Three）不动物理；
 *   - 加测量工具不动求解；
 *   - 教学内容可以独立迭代（含文案评审）而不触碰数值代码。
 */

export const FREE_LAB_META: ExperimentMeta = {
    id: FREE_LAB_MODEL.modelId,
    version: FREE_LAB_MODEL.version,
    title: '自由实验台（力学）',
    subtitle: '自己搭器材：物体、重力、弹簧、阻尼、地面、摩擦、碰撞、约束',
    domain: 'mechanics',
    textbook: '必修一 第四章 运动和力的关系 / 选必一 第一章 动量守恒定律',
    tags: ['力学', '自由实验台', '求解器切换', '误差对比', '守恒量']
};

export const FREE_LAB_DEFINITION: ExperimentDefinition<FreeLabConfig> = {
    contractVersion: EXPERIMENT_CONTRACT_VERSION,
    meta: FREE_LAB_META,
    config: FREE_LAB_CONFIG_CODEC,
    model: FREE_LAB_MODEL,
    solver: {
        kinds: FREE_LAB_SOLVER_KINDS,
        defaultKind: 'analytical',
        availability: freeLabAvailability,
        solve: runFreeLab,
        reference: freeLabReference
    },
    result: {
        trajectoryTracks: 'per-body',
        chartKeys: [...FREE_LAB_CHART_KEYS],
        solverLabel: kind => (kind === 'analytical' ? 'analytical' : 'numerical'),
        notes:
            'tracks[i] ↔ SimulationResult.trajectories[i]（同序）；charts 键取自既有 ChartKey 词汇；' +
            'meta.solver 按算法族映射为二元标签；meta.model 不伪造（自由实验台不在 ModelType 中）'
    },
    playback: {
        defaultFps: 60,
        fpsOptions: [24, 30, 60, 120],
        speedOptions: [0.1, 0.25, 0.5, 1, 2, 4],
        loop: false,
        create: createFreeLabPlayback
    },
    rendering: {
        id: 'free-lab-canvas',
        contractVersion: EXPERIMENT_CONTRACT_VERSION,
        coordinateSystem: 'cartesian-y-up',
        entities: [
            { kind: 'body', description: '物体（圆，半径来自配置；颜色可配）' },
            { kind: 'ground', description: '地面（水平线，提供法向支撑与摩擦）' },
            { kind: 'spring', description: '弹簧（连接物体与固定锚点的折线）' },
            { kind: 'guide', description: '水平导轨（虚线，约束 y 恒定）' },
            { kind: 'velocity-arrow', description: '速度矢量箭头（长度按 0.15 s 位移，仅视觉）' }
        ],
        buildScene: buildFreeLabScene
    },
    measurement: FREE_LAB_MEASUREMENT,
    teaching: FREE_LAB_TEACHING
};
