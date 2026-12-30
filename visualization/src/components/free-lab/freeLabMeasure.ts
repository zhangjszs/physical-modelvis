import { FREE_LAB_MEASUREMENT } from 'physics-core';
import type { ExperimentSimulation, FreeLabConfig, MeasurementValue } from 'physics-core';

/**
 * 自由实验台（WP07 增量 3）— 读数取"最近帧"。
 *
 * 为什么必须显式取整到帧：
 *   回放的时间轴是连续的（渲染按 `sampleBodiesAt` 线性插值，轨迹点之间也平滑），
 *   但**测量读数**不能跟着插值 —— 一旦读数用了插值，"读数与轨迹点不一致"就无法
 *   定位到具体采样点，课堂上也说不清"这个数读的是哪一帧"。因此这里把回放时刻
 *   投影到最近的输出采样帧（`round(t/dt)`），读数、单位与帧时刻一起给出。
 *
 * 读数本身仍只来自 `FREE_LAB_MEASUREMENT.measure`（引擎的测量层），
 * 本模块不重算任何物理量，只做"取哪一帧"和"怎么分组显示"。
 */

export interface NearestFrameReading {
    /** 最近的输出采样帧下标（0..sampleCount） */
    readonly frameIndex: number;
    /** 该帧对应的时刻 (s) */
    readonly frameTime: number;
    readonly values: readonly MeasurementValue[];
}

/** 回放时刻 → 最近采样帧下标（越界夹到 [0, 末帧]） */
export function nearestFrameIndex(simulation: ExperimentSimulation, time: number): number {
    const dt = simulation.meta.dt;
    const lastIndex = (simulation.tracks[0]?.points.length ?? 1) - 1;
    if (!(dt > 0) || lastIndex < 0) return 0;
    if (!Number.isFinite(time)) return 0;
    return Math.min(Math.max(Math.round(time / dt), 0), lastIndex);
}

/** 在最近帧上读全部（或指定）测量工具 */
export function readAtNearestFrame(
    config: FreeLabConfig,
    simulation: ExperimentSimulation,
    time: number,
    toolIds?: readonly string[]
): NearestFrameReading {
    const frameIndex = nearestFrameIndex(simulation, time);
    const frameTime = frameIndex * simulation.meta.dt;
    return {
        frameIndex,
        frameTime,
        values: FREE_LAB_MEASUREMENT.measure(config, simulation, frameTime, toolIds)
    };
}

/** 画布/面板共用的读数分组：按体挂的读数贴在物体旁，系统级读数进角落 HUD */
export interface GroupedReadings {
    readonly perBody: readonly { readonly bodyId: string; readonly lines: readonly string[] }[];
    readonly system: readonly string[];
}

/** 单条读数的紧凑文本（画布浮层用；面板另有带单位的表格行） */
export function formatMeasurement(value: MeasurementValue): string {
    const magnitude = Math.abs(value.value);
    const text =
        magnitude !== 0 && magnitude < 1e-3
            ? value.value.toExponential(2)
            : value.value.toFixed(3).replace('-0.000', '0.000');
    return `${value.symbol ?? value.quantity} = ${text} ${value.unit}`;
}

/** 把读数按「挂在物体上 / 系统级」分组（顺序沿用测量工具返回顺序，稳定可断言） */
export function groupReadings(values: readonly MeasurementValue[]): GroupedReadings {
    const bodyOrder: string[] = [];
    const byBody = new Map<string, string[]>();
    const system: string[] = [];
    for (const value of values) {
        const line = formatMeasurement(value);
        if (value.bodyId === undefined) {
            system.push(line);
            continue;
        }
        if (!byBody.has(value.bodyId)) {
            byBody.set(value.bodyId, []);
            bodyOrder.push(value.bodyId);
        }
        byBody.get(value.bodyId)!.push(line);
    }
    return {
        perBody: bodyOrder.map(bodyId => ({ bodyId, lines: byBody.get(bodyId)! })),
        system
    };
}

/** 测量工具面板的显示顺序与中文名（引擎是唯一真源，这里只做投影） */
export const FREE_LAB_TOOL_LIST = FREE_LAB_MEASUREMENT.tools.map(tool => ({
    id: tool.id,
    label: tool.label,
    unit: tool.unit,
    description: tool.description
}));
