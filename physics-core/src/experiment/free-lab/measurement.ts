import type {
    ExperimentSimulation,
    MeasurementContext,
    MeasurementSystem,
    MeasurementTool,
    MeasurementValue
} from '../types.js';
import type { FreeLabConfig } from './config.js';
import { freeLabVec } from './config.js';
import { kineticEnergyOf, momentumOf, potentialEnergyOf } from './dynamics.js';
import type { FreeLabState } from './dynamics.js';
import { sampleBodiesAt } from './simulation.js';

/**
 * WP07 增量 2 — 测量工具层（`MeasurementSystem` 层）
 *
 * 测量工具是**纯函数**：`(config, 该时刻各体状态) → 读数`。不允许回写轨迹、
 * 不允许重新求解 —— 否则"读数与轨迹不一致"这类缺陷无法在结构上排除。
 *
 * 读数来源优先级（与 AGENTS 的渲染真源口径一致）：
 *   1. 该时刻各体状态由 `sampleBodiesAt` 在**已有轨迹**上插值（唯一轨迹真源）；
 *   2. 读数公式只用配置参数与这些状态，不重新积分、不查表。
 */

function toState(context: MeasurementContext<FreeLabConfig>): FreeLabState {
    return {
        positions: context.bodies.map(body => body.position),
        velocities: context.bodies.map(body => body.velocity)
    };
}

/** 该物体此刻是否被支撑（贴地或被导轨/支座固定） */
function supported(context: MeasurementContext<FreeLabConfig>, bodyId: string): boolean {
    const { config } = context;
    const constraint = config.constraints.find(c => c.body === bodyId);
    if (constraint) return true;
    if (!config.environment.ground.enabled) return false;
    const body = config.bodies.find(b => b.id === bodyId);
    const index = context.bodies.findIndex(b => b.bodyId === bodyId);
    if (!body || index < 0) return false;
    return context.bodies[index].position.y - body.radius - config.environment.ground.y <= 1e-9;
}

const positionTool: MeasurementTool<FreeLabConfig> = {
    id: 'position',
    label: '坐标尺',
    unit: 'm',
    description: '各物体的水平位移与高度（相对坐标原点，y 轴向上为正）',
    read: context =>
        context.bodies.flatMap<MeasurementValue>(body => [
            {
                quantity: 'position-x',
                label: `${body.bodyId} 水平位移`,
                symbol: 'x',
                value: body.position.x,
                unit: 'm',
                time: context.time,
                bodyId: body.bodyId
            },
            {
                quantity: 'position-y',
                label: `${body.bodyId} 高度`,
                symbol: 'y',
                value: body.position.y,
                unit: 'm',
                time: context.time,
                bodyId: body.bodyId
            }
        ])
};

const speedTool: MeasurementTool<FreeLabConfig> = {
    id: 'speedometer',
    label: '速度计',
    unit: 'm/s',
    description: '各物体的速率与速度分量',
    read: context =>
        context.bodies.flatMap<MeasurementValue>(body => [
            {
                quantity: 'speed',
                label: `${body.bodyId} 速率`,
                symbol: 'v',
                value: freeLabVec.norm(body.velocity),
                unit: 'm/s',
                time: context.time,
                bodyId: body.bodyId
            },
            {
                quantity: 'velocity-x',
                label: `${body.bodyId} 水平速度`,
                symbol: 'vx',
                value: body.velocity.x,
                unit: 'm/s',
                time: context.time,
                bodyId: body.bodyId
            },
            {
                quantity: 'velocity-y',
                label: `${body.bodyId} 竖直速度`,
                symbol: 'vy',
                value: body.velocity.y,
                unit: 'm/s',
                time: context.time,
                bodyId: body.bodyId
            }
        ])
};

const stopwatchTool: MeasurementTool<FreeLabConfig> = {
    id: 'stopwatch',
    label: '秒表',
    unit: 's',
    description: '当前回放时刻',
    read: context => [
        {
            quantity: 'time',
            label: '当前时刻',
            symbol: 't',
            value: context.time,
            unit: 's',
            time: context.time
        }
    ]
};

const springScaleTool: MeasurementTool<FreeLabConfig> = {
    id: 'spring-scale',
    label: '弹簧测力计',
    unit: 'N',
    description: '弹簧弹力 F = k·Δx（拉伸为正、压缩为负）',
    read: context => {
        const state = toState(context);
        return context.config.springs.map<MeasurementValue>(spring => {
            const index = context.bodies.findIndex(body => body.bodyId === spring.body);
            if (index < 0) {
                return {
                    quantity: 'spring-force',
                    label: `${spring.label} 弹力`,
                    symbol: 'F',
                    value: 0,
                    unit: 'N',
                    time: context.time
                };
            }
            const extension =
                freeLabVec.norm(freeLabVec.sub(state.positions[index], spring.anchor)) - spring.naturalLength;
            return {
                quantity: 'spring-force',
                label: `${spring.label} 弹力`,
                symbol: 'F',
                value: spring.stiffness * extension,
                unit: 'N',
                time: context.time,
                bodyId: spring.body
            };
        });
    }
};

const normalForceTool: MeasurementTool<FreeLabConfig> = {
    id: 'normal-force',
    label: '支持力传感器',
    unit: 'N',
    description: '支撑面对物体的法向支持力 N（贴地/导轨时为 mg，腾空时为 0）',
    read: context => {
        const g = context.config.environment.gravity.enabled ? context.config.environment.gravity.value : 0;
        return context.bodies.map<MeasurementValue>(body => ({
            quantity: 'normal-force',
            label: `${body.bodyId} 支持力`,
            symbol: 'N',
            value: supported(context, body.bodyId) ? body.mass * g : 0,
            unit: 'N',
            time: context.time,
            bodyId: body.bodyId
        }));
    }
};

const frictionForceTool: MeasurementTool<FreeLabConfig> = {
    id: 'friction-force',
    label: '摩擦力传感器',
    unit: 'N',
    description: '地面动摩擦力 f = μN（仅当物体贴地且正在滑动时非零）',
    read: context => {
        const ground = context.config.environment.ground;
        const g = context.config.environment.gravity.enabled ? context.config.environment.gravity.value : 0;
        return context.bodies.map<MeasurementValue>(body => {
            const sliding = Math.abs(body.velocity.x) > 1e-9;
            const inContact = supported(context, body.bodyId) && ground.enabled;
            const normal = inContact ? body.mass * g : 0;
            const magnitude = inContact && sliding ? ground.friction * normal : 0;
            return {
                quantity: 'friction-force',
                label: `${body.bodyId} 摩擦力`,
                symbol: 'f',
                // 静止时显式给 0，避免 −0 出现在读数里（−0 与 0 在断言/序列化上都不等价）
                value: magnitude === 0 ? 0 : -Math.sign(body.velocity.x) * magnitude,
                unit: 'N',
                time: context.time,
                bodyId: body.bodyId
            };
        });
    }
};

const energyTool: MeasurementTool<FreeLabConfig> = {
    id: 'energy-meter',
    label: '能量表',
    unit: 'J',
    description: '系统动能、势能与总机械能（势能基准：地面；无地面时为 y=0）',
    read: context => {
        const state = toState(context);
        const kinetic = kineticEnergyOf(context.config, state);
        const potential = potentialEnergyOf(context.config, state);
        return [
            {
                quantity: 'kinetic-energy',
                label: '系统动能',
                symbol: 'Ek',
                value: kinetic,
                unit: 'J',
                time: context.time
            },
            {
                quantity: 'potential-energy',
                label: '系统势能',
                symbol: 'Ep',
                value: potential,
                unit: 'J',
                time: context.time
            },
            {
                quantity: 'mechanical-energy',
                label: '总机械能',
                symbol: 'E',
                value: kinetic + potential,
                unit: 'J',
                time: context.time
            }
        ];
    }
};

const momentumTool: MeasurementTool<FreeLabConfig> = {
    id: 'momentum-meter',
    label: '动量计',
    unit: 'kg·m/s',
    description: '系统总动量的两个分量',
    read: context => {
        const momentum = momentumOf(context.config, toState(context));
        return [
            {
                quantity: 'momentum-x',
                label: '总动量（x）',
                symbol: 'px',
                value: momentum.x,
                unit: 'kg·m/s',
                time: context.time
            },
            {
                quantity: 'momentum-y',
                label: '总动量（y）',
                symbol: 'py',
                value: momentum.y,
                unit: 'kg·m/s',
                time: context.time
            }
        ];
    }
};

/** 全部测量工具（顺序即面板顺序，稳定可断言） */
export const FREE_LAB_MEASUREMENT_TOOLS: readonly MeasurementTool<FreeLabConfig>[] = [
    positionTool,
    speedTool,
    stopwatchTool,
    springScaleTool,
    normalForceTool,
    frictionForceTool,
    energyTool,
    momentumTool
];

/** 构造某时刻的测量上下文（唯一插值入口） */
export function buildMeasurementContext(
    config: FreeLabConfig,
    simulation: ExperimentSimulation,
    time: number
): MeasurementContext<FreeLabConfig> {
    return {
        config,
        simulation,
        time,
        bodies: sampleBodiesAt(config, simulation, time)
    };
}

/** 测量系统实现（`ExperimentDefinition.measurement`） */
export const FREE_LAB_MEASUREMENT: MeasurementSystem<FreeLabConfig> = {
    tools: FREE_LAB_MEASUREMENT_TOOLS,
    defaults: ['position', 'speedometer', 'energy-meter', 'momentum-meter'],
    measure: (config, simulation, time, toolIds) => {
        const context = buildMeasurementContext(config, simulation, time);
        const selected = toolIds
            ? FREE_LAB_MEASUREMENT_TOOLS.filter(tool => toolIds.includes(tool.id))
            : FREE_LAB_MEASUREMENT_TOOLS;
        return selected.flatMap(tool => tool.read(context));
    }
};
