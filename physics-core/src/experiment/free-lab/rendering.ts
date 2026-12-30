import type { Vector2D } from '../../types/common.js';
import type { ExperimentSimulation, PlaybackFrame, RenderPrimitive, RenderScene, RenderStyle } from '../types.js';
import type { FreeLabConfig } from './config.js';
import { constraintOf, freeLabVec } from './config.js';
import { sampleBodiesAt } from './simulation.js';

/**
 * WP07 增量 2 — 渲染适配层（`RenderingAdapter` 层）
 *
 * 输出**与框架无关的图元**：Canvas 2D 画 `circle/line/polyline`、Three.js 把
 * `marker/arrow` 换成 3D 器材、截图/导出直接消费同一份 `RenderScene`。
 * 因此本层不 `import` React / Canvas / Three，也不读写 DOM —— 引擎包保持零运行时依赖。
 *
 * 分工边界：
 *   - 静态几何（地面、导轨、锚点、支座）只依赖**配置**，与时间无关；
 *   - 动态图元（物体、弹簧、速度箭头）依赖**当前帧**，缺省取 t=0；
 *   - 样式只给语义角色（`role`），具体颜色由主题层决定，物理层不写死调色板。
 */

const STYLE: Readonly<Record<RenderStyle['role'], RenderStyle>> = {
    body: { role: 'body', color: '#2563eb', lineWidth: 2 },
    ground: { role: 'ground', color: '#475569', lineWidth: 2 },
    spring: { role: 'spring', color: '#f59e0b', lineWidth: 2 },
    force: { role: 'force', color: '#dc2626', lineWidth: 2 },
    guide: { role: 'guide', color: '#94a3b8', lineWidth: 1, dashed: true },
    measure: { role: 'measure', color: '#0ea5e9', lineWidth: 1, dashed: true },
    label: { role: 'label', color: '#0f172a' }
};

/** 弹簧折线（视觉用；不参与物理） */
function springPolyline(from: Vector2D, to: Vector2D): Vector2D[] {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) return [from, to];
    const ux = dx / length;
    const uy = dy / length;
    const amplitude = Math.min(0.08, length / 6);
    const coils = 8;
    const points: Vector2D[] = [from];
    for (let i = 1; i < coils; i++) {
        const fraction = i / coils;
        const offset = (i % 2 === 0 ? 1 : -1) * amplitude;
        points.push({
            x: from.x + dx * fraction - uy * offset,
            y: from.y + dy * fraction + ux * offset
        });
    }
    points.push(to);
    return points;
}

/** 视口：把全部轨迹、地面与锚点框进来，留 15% 边距（纯配置+结果推导，可复现） */
function computeViewport(config: FreeLabConfig, simulation: ExperimentSimulation): RenderScene['viewport'] {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    const extend = (x: number, y: number): void => {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
    };
    for (const track of simulation.tracks) {
        for (const point of track.points) extend(point.position.x, point.position.y);
    }
    for (const spring of config.springs) extend(spring.anchor.x, spring.anchor.y);
    if (config.environment.ground.enabled) {
        extend(minX, config.environment.ground.y);
        extend(maxX, config.environment.ground.y);
    }
    if (!Number.isFinite(minX)) {
        minX = -1;
        maxX = 1;
        minY = -1;
        maxY = 1;
    }
    const marginX = Math.max(0.5, (maxX - minX) * 0.15);
    const marginY = Math.max(0.5, (maxY - minY) * 0.15);
    return { minX: minX - marginX, maxX: maxX + marginX, minY: minY - marginY, maxY: maxY + marginY };
}

/**
 * 生成场景图元。
 *
 * **不读 `simulation.meta.solver`**：解析 / Euler / RK4 的结果都是合法输入，
 * 适配器只消费 `tracks`（经 `sampleBodiesAt`）与 `frame`，因此"换算法后画面画不出来"
 * 这类回归在类型层与测试层都被挡住。可证伪用例见
 * `tests/unit/free-lab-boundaries.test.ts`（把本函数改成只接受 `analytical`
 * 会让该测试立刻变红）。
 *
 * @param frame 当前回放帧；缺省取轨迹起点（便于"参数面板改配置即时预览"）
 */
export function buildFreeLabScene(
    config: FreeLabConfig,
    simulation: ExperimentSimulation,
    frame?: PlaybackFrame
): RenderScene {
    const viewport = computeViewport(config, simulation);
    const geometry: RenderPrimitive[] = [];

    if (config.environment.ground.enabled) {
        geometry.push({
            kind: 'line',
            id: 'ground',
            from: { x: viewport.minX, y: config.environment.ground.y },
            to: { x: viewport.maxX, y: config.environment.ground.y },
            style: STYLE.ground
        });
    }

    for (const body of config.bodies) {
        const constraint = constraintOf(config, body.id);
        if (!constraint) continue;
        if (constraint.kind === 'horizontal-guide') {
            geometry.push({
                kind: 'line',
                id: `guide:${body.id}`,
                from: { x: viewport.minX, y: body.position.y },
                to: { x: viewport.maxX, y: body.position.y },
                style: STYLE.guide
            });
        } else {
            geometry.push({
                kind: 'marker',
                id: `pin:${body.id}`,
                at: { ...body.position },
                label: constraint.label,
                style: STYLE.measure
            });
        }
    }

    for (const spring of config.springs) {
        geometry.push({
            kind: 'marker',
            id: `anchor:${spring.id}`,
            at: { ...spring.anchor },
            label: '弹簧锚点',
            style: STYLE.measure
        });
    }

    const bodies =
        frame?.bodies ??
        sampleBodiesAt(config, simulation, 0).map(body => ({
            bodyId: body.bodyId,
            position: body.position,
            velocity: body.velocity
        }));

    const dynamic: RenderPrimitive[] = [];
    config.bodies.forEach((body, index) => {
        const current = bodies[index];
        dynamic.push({
            kind: 'circle',
            id: `body:${body.id}`,
            center: { ...current.position },
            radius: body.radius > 0 ? body.radius : 0.08,
            style: { ...STYLE.body, color: body.color }
        });
        dynamic.push({
            kind: 'text',
            id: `label:${body.id}`,
            at: { x: current.position.x, y: current.position.y + (body.radius > 0 ? body.radius : 0.08) + 0.06 },
            text: body.label,
            style: STYLE.label
        });
        const speed = freeLabVec.norm(current.velocity);
        if (speed > 1e-9) {
            // 速度箭头长度按 0.15 s 的位移画（纯视觉比例，不参与物理）
            dynamic.push({
                kind: 'arrow',
                id: `velocity:${body.id}`,
                from: { ...current.position },
                to: {
                    x: current.position.x + current.velocity.x * 0.15,
                    y: current.position.y + current.velocity.y * 0.15
                },
                label: `v=${speed.toFixed(3)} m/s`,
                style: STYLE.force
            });
        }
    });

    for (const spring of config.springs) {
        const bodyIndex = config.bodies.findIndex(body => body.id === spring.body);
        if (bodyIndex < 0) continue;
        dynamic.push({
            kind: 'polyline',
            id: `spring:${spring.id}`,
            points: springPolyline(spring.anchor, bodies[bodyIndex].position),
            style: STYLE.spring
        });
    }

    return { viewport, geometry, dynamic };
}
