/**
 * WP07 增量 2 — 实验定义契约与自由实验台的公开入口
 *
 * 导出面按"层"分组，便于调用方按需引用，也便于审计"谁依赖谁"：
 *   - 契约：`types.ts`（八层接口，纯类型 + 契约版本号）
 *   - 配置：`free-lab/config.ts`（JSON 往返 + 校验 + 指纹）
 *   - 物理：`free-lab/dynamics.ts`（状态 / 加速度 / 守恒量）
 *   - 求解：`free-lab/analytical.ts`、`free-lab/numerical.ts`、`free-lab/simulation.ts`
 *   - 回放 / 渲染 / 测量 / 教学：`free-lab/{playback,rendering,measurement,teaching}.ts`
 *   - 装配：`free-lab/definition.ts`
 *   - 算法对比：`compare.ts`
 *
 * 注意：本模块**不进入** `models/index.ts` 的模型注册表，`ModelType` 不变，
 * 因此 123 个既有实验与 114 条能力表记录完全不受影响。
 */
export * from './types.js';
export * from './free-lab/config.js';
export * from './free-lab/dynamics.js';
export * from './free-lab/sampling.js';
export * from './free-lab/analytical.js';
export * from './free-lab/numerical.js';
export * from './free-lab/simulation.js';
export * from './free-lab/playback.js';
export * from './free-lab/rendering.js';
export * from './free-lab/measurement.js';
export * from './free-lab/teaching.js';
export * from './free-lab/model.js';
export * from './free-lab/definition.js';
export * from './compare.js';
