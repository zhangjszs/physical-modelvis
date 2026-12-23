/**
 * 力学场景渲染模块 — 第五章 曲线运动
 *
 * 场景列表：
 *   - drawCurveConditionScene
 *   - drawMotionCompositionScene
 *   - drawCurveVelocityDirectionScene
 *   - drawProjectileCollisionScene
 *   - drawVerticalCircleScene
 *   - drawCentrifugalScene
 *   - drawTransmissionBeltScene
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import { G_ACCELERATION } from './constants';
import {
    roundRectPath,
    shadeColor,
    textColor,
    mutedColor,
    panelFill,
    clamp,
    drawTitle,
    drawHud,
    drawInfoBar,
    drawEmptyState,
    drawArrow,
    drawBlock,
    drawGround,
    getFrame
} from './renderingUtils';

export interface MechanicsSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

const BLUE = '#3b82f6';
const GREEN = '#22c55e';
const ORANGE = '#f59e0b';
const RED = '#ef4444';
const PURPLE = '#a855f7';

/**
 * 从引擎读竖直圆临界值与通过性判定。
 *
 * 引擎 vertical-circle 模型按约束类型区分临界值
 * (rope/ring: vMin=√(g·r), rod: vMin=0), 输出
 * `maxValues.vMin` 与 `flags.passesTop` 为真源;
 * 无引擎结果或数值非法时对应项返回 null, 由调用方回退模型相关的本地公式。
 *
 * 单一真源契约 (#34) 由 single-source-contract.test.ts 锁定。
 */
export function readEngineVerticalCircle(result: SimulationResult | null): {
    vMin: number | null;
    passesTop: boolean | null;
} {
    const maxValues = result?.diagnostics?.maxValues as Record<string, number> | undefined;
    const flags = result?.diagnostics?.flags as Record<string, boolean> | undefined;
    const vMinRaw = maxValues?.['vMin'];
    const vMin = typeof vMinRaw === 'number' && Number.isFinite(vMinRaw) && vMinRaw >= 0 ? vMinRaw : null;
    const passesRaw = flags?.['passesTop'];
    const passesTop = typeof passesRaw === 'boolean' ? passesRaw : null;
    return { vMin, passesTop };
}

export function drawCurveConditionScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const forceAngle = params['forceAngle'] ?? 45;
    const v0 = params['initialSpeed'] ?? 5;
    const m = params['mass'] ?? 1;
    const F = m * 2;
    const thetaRad = (forceAngle * Math.PI) / 180;
    const ax = (F * Math.cos(thetaRad)) / m;
    const ay = (F * Math.sin(thetaRad)) / m;

    const frame = getFrame(simulationResult, currentTime);
    const t = frame ? frame.t : currentTime;
    const px = v0 * t + 0.5 * ax * t * t;
    const py = 0.5 * ay * t * t;
    const vxNow = v0 + ax * t;
    const vyNow = ay * t;

    // 坐标系布局
    const originX = width * 0.15;
    const originY = height * 0.65;
    const maxExtent = Math.max(Math.abs(px), Math.abs(py), v0 * (params['duration'] ?? 3), 1);
    const scale = Math.min((width * 0.7) / maxExtent, (height * 0.5) / maxExtent, 40);

    const screenX = originX + px * scale;
    const screenY = originY - py * scale;

    drawTitle(ctx, '曲线运动条件: F 与 v₀ 不共线 → 曲线', width, isDark);

    // 坐标轴
    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(width - 30, originY);
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX, 50);
    ctx.stroke();
    drawArrow(ctx, width - 50, originY, width - 30, originY, mutedColor(isDark), 'x');
    drawArrow(ctx, originX, 70, originX, 50, mutedColor(isDark), 'y');

    // 轨迹（从 simulationResult 或解析计算）
    if (simulationResult) {
        const traj = simulationResult.trajectories[0];
        if (traj && traj.length > 1) {
            ctx.strokeStyle = BLUE;
            ctx.lineWidth = 2;
            ctx.beginPath();
            let started = false;
            for (const p of traj) {
                const sx = originX + p.position.x * scale;
                const sy = originY - p.position.y * scale;
                if (sx < 10 || sx > width - 10 || sy < 40 || sy > height - 40) continue;
                if (!started) {
                    ctx.moveTo(sx, sy);
                    started = true;
                } else ctx.lineTo(sx, sy);
                if (p.t > currentTime) break;
            }
            ctx.stroke();
        }
    }

    // 物体
    const grad = ctx.createRadialGradient(screenX - 4, screenY - 5, 2, screenX, screenY, 14);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.5, ORANGE);
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(screenX, screenY, 14, 0, Math.PI * 2);
    ctx.fill();

    // v₀ 箭头（初始速度，水平向右）
    const v0ArrowLen = Math.min(v0 * 12, width * 0.25);
    drawArrow(ctx, originX, originY - 30, originX + v0ArrowLen, originY - 30, GREEN, 'v₀');

    // F 箭头
    const fArrowLen = Math.min(F * 18, width * 0.2);
    drawArrow(
        ctx,
        originX + 20,
        originY + 20,
        originX + 20 + fArrowLen * Math.cos(-thetaRad),
        originY + 20 + fArrowLen * Math.sin(-thetaRad),
        RED,
        'F'
    );

    // 速度箭头（当前）
    const vScale = 10;
    drawArrow(ctx, screenX, screenY, screenX + vxNow * vScale, screenY - vyNow * vScale, GREEN, 'v');

    // 角度标注
    const isLinear = forceAngle === 0 || forceAngle === 180;
    ctx.fillStyle = isLinear ? GREEN : RED;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isLinear ? 'F ∥ v₀ → 直线运动' : `F 与 v₀ 成 ${forceAngle}° → 曲线运动`, width / 2, height * 0.16);

    drawHud(ctx, isDark, [
        { label: 't', value: `${t.toFixed(3)} s` },
        { label: 'x', value: `${px.toFixed(2)} m` },
        { label: 'y', value: `${py.toFixed(2)} m` },
        { label: 'v', value: `${Math.hypot(vxNow, vyNow).toFixed(2)} m/s` }
    ]);
    drawInfoBar(
        ctx,
        width,
        height,
        `v₀=${v0}m/s  F=${F.toFixed(1)}N  θ=${forceAngle}°  ${isLinear ? '直线' : '抛物线'}`,
        isDark
    );
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawMotionCompositionScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const vxConst = params['vxConst'] ?? 2;
    const vyAccel = params['vyAccel'] ?? 2;
    const duration = params['duration'] ?? 3;

    const frame = getFrame(simulationResult, currentTime);
    const t = frame ? frame.t : currentTime;
    const px = vxConst * t;
    const py = 0.5 * vyAccel * t * t;
    const vyNow = vyAccel * t;

    // 坐标系布局
    const originX = width * 0.12;
    const originY = height * 0.78;
    const maxX = vxConst * duration;
    const maxY = 0.5 * vyAccel * duration * duration;
    const maxExtent = Math.max(maxX, maxY, 1);
    const scaleX = (width * 0.75) / maxExtent;
    const scaleY = (height * 0.6) / maxExtent;
    const sc = Math.min(scaleX, scaleY, 60);

    const screenX = originX + px * sc;
    const screenY = originY - py * sc;

    drawTitle(ctx, '运动的合成与分解: x=vₓt, y=½aᵧt²', width, isDark);

    // 坐标轴
    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(width - 20, originY);
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX, 50);
    ctx.stroke();
    drawArrow(ctx, width - 40, originY, width - 20, originY, mutedColor(isDark), 'x');
    drawArrow(ctx, originX, 70, originX, 50, mutedColor(isDark), 'y');

    // 水平分运动虚线
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX + maxX * sc, originY);
    ctx.stroke();

    // 竖直分运动虚线
    ctx.strokeStyle = RED;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX, originY - maxY * sc);
    ctx.stroke();
    ctx.setLineDash([]);

    // 当前位置到轴的投影虚线
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(screenX, screenY);
    ctx.lineTo(screenX, originY);
    ctx.moveTo(screenX, screenY);
    ctx.lineTo(originX, screenY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 合运动轨迹
    if (simulationResult) {
        const traj = simulationResult.trajectories[0];
        if (traj && traj.length > 1) {
            ctx.strokeStyle = BLUE;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            let started = false;
            for (const p of traj) {
                const sx = originX + p.position.x * sc;
                const sy = originY - p.position.y * sc;
                if (!started) {
                    ctx.moveTo(sx, sy);
                    started = true;
                } else ctx.lineTo(sx, sy);
                if (p.t > currentTime) break;
            }
            ctx.stroke();
        }
    }

    // 物体
    const grad = ctx.createRadialGradient(screenX - 4, screenY - 5, 2, screenX, screenY, 14);
    grad.addColorStop(0, '#bbf7d0');
    grad.addColorStop(0.5, GREEN);
    grad.addColorStop(1, '#166534');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(screenX, screenY, 14, 0, Math.PI * 2);
    ctx.fill();

    // 分速度箭头
    const vxArrowLen = vxConst * 15;
    drawArrow(ctx, screenX, screenY + 22, screenX + vxArrowLen, screenY + 22, GREEN, 'vₓ');
    const vyArrowLen = vyNow * 10;
    drawArrow(ctx, screenX - 22, screenY, screenX - 22, screenY - vyArrowLen, RED, 'vᵧ');

    // 合速度箭头
    const vTotal = Math.hypot(vxConst, vyNow);
    const vAngle = Math.atan2(vyNow, vxConst);
    const vArrowLen = vTotal * 10;
    drawArrow(
        ctx,
        screenX,
        screenY,
        screenX + vArrowLen * Math.cos(-vAngle),
        screenY + vArrowLen * Math.sin(-vAngle),
        PURPLE,
        'v'
    );

    // 分运动标注
    ctx.fillStyle = GREEN;
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('匀速分运动 x=vₓt', originX + maxX * sc * 0.5, originY + 22);
    ctx.fillStyle = RED;
    ctx.fillText('匀加速分运动 y=½aᵧt²', originX - 60, originY - maxY * sc * 0.5);

    drawHud(ctx, isDark, [
        { label: 't', value: `${t.toFixed(3)} s` },
        { label: 'x', value: `${px.toFixed(2)} m` },
        { label: 'y', value: `${py.toFixed(2)} m` },
        { label: 'v', value: `${Math.hypot(vxConst, vyNow).toFixed(2)} m/s` }
    ]);
    drawInfoBar(ctx, width, height, `vₓ=${vxConst}m/s  aᵧ=${vyAccel}m/s²  合运动: y=(aᵧ/2vₓ²)x²`, isDark);
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawCurveVelocityDirectionScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const trackShape = Math.round(params['trackShape'] ?? 0);
    const angularSpeed = params['angularSpeed'] ?? 1;
    const releaseIndex = Math.round(params['releaseIndex'] ?? 1);

    const shapeNames = ['圆形', '抛物线', '螺旋'];
    const cx = width * 0.45;
    const cy = height * 0.5;
    const R = Math.min(width, height) * 0.22;

    drawTitle(ctx, '曲线运动速度方向: 脱离后沿切线飞出', width, isDark);

    // 画曲线轨道
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (trackShape === 0) {
        // 圆形轨道
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
    } else if (trackShape === 1) {
        // 抛物线 y = 0.005 * x^2
        for (let i = 0; i <= 200; i++) {
            const xp = (i / 200) * width * 0.7;
            const xm = xp - width * 0.35;
            const yp = 0.003 * xm * xm;
            if (i === 0)
                ctx.moveTo(width * 0.15 + xp * 0, cy - R + yp); // simplified
            else
                ctx.lineTo(
                    width * 0.15 + (i / 200) * width * 0.7,
                    cy - R + 0.003 * Math.pow((i / 200 - 0.5) * width * 0.7, 2)
                );
        }
    } else {
        // 螺旋
        for (let i = 0; i <= 300; i++) {
            const angle = (i / 300) * Math.PI * 4;
            const r = R * 0.3 + (R * 0.7 * i) / 300;
            const x = cx + r * Math.cos(angle);
            const y = cy + r * Math.sin(angle);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
    }
    ctx.stroke();

    // 脱离点计算
    const releaseAngle = (releaseIndex / 4) * Math.PI * 2;
    let relX: number, relY: number, tanDx: number, tanDy: number;
    if (trackShape === 0) {
        relX = cx + R * Math.cos(releaseAngle);
        relY = cy + R * Math.sin(releaseAngle);
        tanDx = -Math.sin(releaseAngle);
        tanDy = Math.cos(releaseAngle);
    } else if (trackShape === 1) {
        const xp = width * 0.15 + (releaseIndex / 3) * width * 0.7;
        const xm = xp - width * 0.35;
        relX = xp;
        relY = cy - R + 0.003 * xm * xm;
        const slope = 0.006 * xm;
        const norm = Math.hypot(1, slope);
        tanDx = 1 / norm;
        tanDy = slope / norm;
    } else {
        const angle = (releaseIndex / 3) * Math.PI * 4;
        const r = R * 0.3 + (R * 0.7 * releaseIndex) / 3;
        relX = cx + r * Math.cos(angle);
        relY = cy + r * Math.sin(angle);
        tanDx = -Math.sin(angle);
        tanDy = Math.cos(angle);
    }

    // 脱离点标注
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.arc(relX, relY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = RED;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`脱离点${releaseIndex + 1}`, relX, relY - 14);

    // 切线方向箭头
    const tanLen = 100;
    drawArrow(ctx, relX, relY, relX + tanDx * tanLen, relY + tanDy * tanLen, GREEN, '切线方向 v');

    // 动画中的运动物体
    if (simulationResult) {
        const traj = simulationResult.trajectories[0];
        if (traj && traj.length > 0) {
            const f = getFrame(simulationResult, currentTime);
            if (f) {
                // 从物理坐标映射到屏幕坐标（此场景物理坐标在曲线附近）
                const progress = clamp(currentTime / (params['duration'] ?? 1), 0, 1);
                const angle = releaseAngle * progress * 2; // 沿轨道运动
                let bx: number, by: number;
                if (trackShape === 0) {
                    bx = cx + R * Math.cos(angle);
                    by = cy + R * Math.sin(angle);
                } else {
                    bx = relX + (f.position.x - relX) * 0.5;
                    by = relY + (f.position.y - relY) * 0.5;
                }

                const bGrad = ctx.createRadialGradient(bx - 3, by - 4, 2, bx, by, 12);
                bGrad.addColorStop(0, '#fef3c7');
                bGrad.addColorStop(0.5, ORANGE);
                bGrad.addColorStop(1, '#b45309');
                ctx.fillStyle = bGrad;
                ctx.beginPath();
                ctx.arc(bx, by, 12, 0, Math.PI * 2);
                ctx.fill();

                // 速度方向箭头
                const vMag = Math.hypot(f.velocity.x, f.velocity.y);
                if (vMag > 0.01) {
                    const vNorm = { x: f.velocity.x / vMag, y: f.velocity.y / vMag };
                    drawArrow(ctx, bx, by, bx + vNorm.x * 60, by - vNorm.y * 60, GREEN, 'v');
                }
            }
        }
    }

    // 额外标注几条切线（教学演示）
    for (let i = 0; i < 4; i++) {
        if (i === releaseIndex) continue;
        const a = (i / 4) * Math.PI * 2;
        let px2: number, py2: number, tdx: number, tdy: number;
        if (trackShape === 0) {
            px2 = cx + R * Math.cos(a);
            py2 = cy + R * Math.sin(a);
            tdx = -Math.sin(a);
            tdy = Math.cos(a);
        } else {
            continue;
        }
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isDark ? 'rgba(34,197,94,0.3)' : 'rgba(22,163,74,0.25)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px2, py2);
        ctx.lineTo(px2 + tdx * 60, py2 + tdy * 60);
        ctx.stroke();
        ctx.setLineDash([]);
        // 小圆点
        ctx.fillStyle = isDark ? 'rgba(34,197,94,0.5)' : 'rgba(22,163,74,0.4)';
        ctx.beginPath();
        ctx.arc(px2, py2, 3, 0, Math.PI * 2);
        ctx.fill();
    }

    drawHud(ctx, isDark, [
        { label: 'shape', value: shapeNames[trackShape] ?? '圆形' },
        { label: 'ω', value: `${angularSpeed.toFixed(1)} rad/s` },
        { label: 't', value: `${currentTime.toFixed(3)} s` }
    ]);
    drawInfoBar(
        ctx,
        width,
        height,
        `轨道: ${shapeNames[trackShape]}  脱离点: 第${releaseIndex + 1}个  切线方向 = 瞬时速度方向`,
        isDark
    );
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export interface ProjectileCollisionReadouts {
    tFall: number;
    v1After: number;
    v2After: number;
    OP: number;
    OM: number;
    ON: number;
    OM_signed: number;
    ON_signed: number;
    pBefore: number;
    pAfter: number;
    source: 'engine' | 'fallback';
}

function finiteMax(result: SimulationResult | null, key: string): number | undefined {
    const raw = result?.diagnostics?.maxValues?.[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

/** 平抛碰撞读数: 优先引擎 maxValues, 缺测时回退解析式. */
export function readEngineProjectileCollision(
    params: Record<string, number>,
    result: SimulationResult | null
): ProjectileCollisionReadouts {
    const m1 = params['m1'] ?? 0.1;
    const m2 = params['m2'] ?? 0.1;
    const v1 = params['v1Initial'] ?? 2;
    const tableH = params['tableHeight'] ?? 0.8;
    const e = params['restitution'] ?? 1;
    const g = params['gravity'] ?? G_ACCELERATION;
    const tFallFallback = Math.sqrt((2 * tableH) / Math.max(1e-9, g));
    const v1AfterFallback = ((m1 - e * m2) * v1) / (m1 + m2);
    const v2AfterFallback = ((1 + e) * m1 * v1) / (m1 + m2);

    const tFall = finiteMax(result, 'tFall') ?? tFallFallback;
    const v1After = finiteMax(result, 'v1After') ?? v1AfterFallback;
    const v2After = finiteMax(result, 'v2After') ?? v2AfterFallback;
    const OP = finiteMax(result, 'OP') ?? v1 * tFall;
    const OM_signed = finiteMax(result, 'OM_signed') ?? v1After * tFall;
    const ON_signed = finiteMax(result, 'ON_signed') ?? v2After * tFall;
    const OM = finiteMax(result, 'OM') ?? Math.abs(OM_signed);
    const ON = finiteMax(result, 'ON') ?? Math.abs(ON_signed);
    const pBefore = finiteMax(result, 'pBefore') ?? m1 * v1;
    const pAfter = finiteMax(result, 'pAfter') ?? m1 * v1After + m2 * v2After;
    const source =
        finiteMax(result, 'tFall') !== undefined && finiteMax(result, 'OM_signed') !== undefined
            ? 'engine'
            : 'fallback';

    return { tFall, v1After, v2After, OP, OM, ON, OM_signed, ON_signed, pBefore, pAfter, source };
}

export interface ProjectileCollisionLayout {
    scale: number;
    groundY: number;
    collisionX: number;
    tableTop: number;
    tableLeft: number;
    tableRight: number;
}

/** 2D 板书布局: 水平/竖直共用同一 px/m, 桌沿为碰撞原点. */
export function projectileCollisionLayout(
    width: number,
    height: number,
    tableH: number,
    readouts: Pick<ProjectileCollisionReadouts, 'OP' | 'OM_signed' | 'ON_signed'>
): ProjectileCollisionLayout {
    const groundY = height - 86;
    const minX = Math.min(-1.1, readouts.OM_signed, readouts.ON_signed, 0);
    const maxX = Math.max(1.1, readouts.OP, readouts.OM_signed, readouts.ON_signed);
    const xSpan = Math.max(0.4, maxX - minX);
    const ySpan = Math.max(0.2, tableH);
    const scale = Math.min((width * 0.52) / xSpan, (groundY - 88) / ySpan, 220);
    const collisionX = width * 0.18 + (0 - minX) * scale;
    const tableTop = groundY - tableH * scale;
    const tableRight = collisionX;
    const tableLeft = Math.max(24, collisionX - Math.max(1.2, -minX + 0.35) * scale);
    return { scale, groundY, collisionX, tableTop, tableLeft, tableRight };
}

function drawProjectileBall(ctx: CanvasRenderingContext2D, x: number, y: number, inner: string, outer: string): void {
    const grad = ctx.createRadialGradient(x - 3, y - 3, 2, x, y, 10);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
}

function drawEngineFlightPath(
    ctx: CanvasRenderingContext2D,
    result: SimulationResult | null,
    trajectoryIndex: number,
    layout: ProjectileCollisionLayout,
    color: string
): void {
    const points = result?.trajectories[trajectoryIndex];
    if (!points?.length) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    points.forEach((point, i) => {
        const x = layout.collisionX + point.position.x * layout.scale;
        const y = layout.groundY - point.position.y * layout.scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.stroke();
}

export function drawProjectileCollisionScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const m1 = params['m1'] ?? 0.1;
    const m2 = params['m2'] ?? 0.1;
    const v1 = params['v1Initial'] ?? 2;
    const tableH = params['tableHeight'] ?? 0.8;
    const e = params['restitution'] ?? 1;
    const g = params['gravity'] ?? G_ACCELERATION;
    const readouts = readEngineProjectileCollision(params, simulationResult);
    const { tFall: engT, v1After: engV1After, v2After: engV2After, OP, OM, ON, OM_signed, ON_signed } = readouts;
    const layout = projectileCollisionLayout(width, height, tableH, readouts);
    const { scale, groundY, collisionX, tableTop, tableLeft, tableRight } = layout;

    if (width >= 560) drawTitle(ctx, '平抛碰撞 (验证动量守恒)', width, isDark);
    drawGround(ctx, groundY, width, isDark);

    ctx.fillStyle = isDark ? '#334155' : '#cbd5e1';
    ctx.fillRect(tableLeft, tableTop, tableRight - tableLeft, 8);
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tableLeft + 18, tableTop + 8);
    ctx.lineTo(tableLeft + 18, groundY);
    ctx.moveTo(tableRight - 10, tableTop + 8);
    ctx.lineTo(tableRight - 10, groundY);
    ctx.stroke();

    ctx.strokeStyle = isDark ? '#64748b' : '#475569';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tableLeft, tableTop - 52);
    ctx.quadraticCurveTo(tableLeft + 36, tableTop, tableLeft + 72, tableTop);
    ctx.stroke();

    drawEngineFlightPath(ctx, simulationResult, 0, layout, 'rgba(37,99,235,0.55)');
    drawEngineFlightPath(ctx, simulationResult, 1, layout, 'rgba(220,38,38,0.55)');

    const frameA = getFrame(simulationResult, currentTime, 0);
    const frameB = getFrame(simulationResult, currentTime, 1);
    const tClamped = Math.min(Math.max(0, currentTime), engT);
    const fallbackA = {
        x: engV1After * tClamped,
        y: Math.max(0, tableH - 0.5 * g * tClamped * tClamped)
    };
    const fallbackB = {
        x: engV2After * tClamped,
        y: Math.max(0, tableH - 0.5 * g * tClamped * tClamped)
    };
    const posA = frameA?.position ?? fallbackA;
    const posB = frameB?.position ?? fallbackB;
    drawProjectileBall(ctx, collisionX + posA.x * scale, groundY - posA.y * scale, '#93c5fd', '#1d4ed8');
    drawProjectileBall(ctx, collisionX + posB.x * scale, groundY - posB.y * scale, '#fca5a5', '#b91c1c');

    const marks = [
        { x: collisionX + OP * scale, label: 'OP', color: PURPLE },
        { x: collisionX + OM_signed * scale, label: OM_signed < 0 ? 'OM(反)' : 'OM', color: BLUE },
        { x: collisionX + ON_signed * scale, label: 'ON', color: RED }
    ];
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.3)' : 'rgba(100,116,139,0.2)';
    ctx.lineWidth = 1;
    marks.forEach((mark, i) => {
        ctx.beginPath();
        ctx.moveTo(mark.x, groundY - 5);
        ctx.lineTo(mark.x, groundY + 5);
        ctx.stroke();
        const stacked = marks.slice(0, i).filter(prev => Math.abs(prev.x - mark.x) < 18).length;
        ctx.fillStyle = mark.color;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(mark.label, mark.x, groundY + 16 + stacked * 13);
    });
    ctx.setLineDash([]);

    if (width >= 640) {
        ctx.fillStyle = panelFill(isDark);
        roundRectPath(ctx, width * 0.62, height * 0.18, 230, 80, 8);
        ctx.fill();
        ctx.fillStyle = textColor(isDark);
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`碰前: p = m₁v₁ = ${readouts.pBefore.toFixed(4)}`, width * 0.62 + 10, height * 0.18 + 25);
        ctx.fillText(`碰后: p' = m₁v₁' + m₂v₂' = ${readouts.pAfter.toFixed(4)}`, width * 0.62 + 10, height * 0.18 + 48);
        ctx.fillText(
            `守恒验证: |Δp| = ${Math.abs(readouts.pBefore - readouts.pAfter).toFixed(6)}`,
            width * 0.62 + 10,
            height * 0.18 + 71
        );
    }

    drawHud(ctx, isDark, [
        { label: 'v₁', value: `${v1} m/s` },
        { label: "v₁'", value: `${engV1After.toFixed(2)} m/s` },
        { label: "v₂'", value: `${engV2After.toFixed(2)} m/s` },
        { label: 't_fall', value: `${engT.toFixed(3)} s` }
    ]);
    drawInfoBar(
        ctx,
        width,
        height,
        width < 640
            ? `OP=${OP.toFixed(2)}m  OM=${OM_signed.toFixed(2)}m  ON=${ON_signed.toFixed(2)}m`
            : `m₁=${m1}kg m₂=${m2}kg v₁=${v1}m/s e=${e} h=${tableH}m | OP=${OP.toFixed(2)}m Δx₁=${OM_signed.toFixed(2)}m(|OM|=${OM.toFixed(2)}) Δx₂=${ON_signed.toFixed(2)}m(|ON|=${ON.toFixed(2)})`,
        isDark
    );
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// ======================= Task 5: 波动场景 =======================

export function drawVerticalCircleScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const length = params['length'] ?? 1;
    const safeLen = Math.max(0.1, length);
    const mass = params['mass'] ?? 0.2;
    const v0 = params['initialSpeed'] ?? 5;
    const g = G_ACCELERATION;
    const r = Math.min(width, height) * 0.27;
    const cx = width * 0.52;
    const cy = height * 0.5;
    const omega = v0 / safeLen;
    /**
     * 临界值与通过性: 优先读引擎 (maxValues.vMin / flags.passesTop),
     * 无引擎结果回退模型相关的本地公式 (杆底端需 √(4gL), 绳/环底端需 √(5gL) 且最高点 √(gL))。
     * 回退 g=9.8 与引擎默认值一致 (场景无 gravity 参数, 见 #34)。
     */
    const modelTypeIdx = Math.round(params['modelType'] ?? 0);
    const isRod = modelTypeIdx === 1;
    const engineVC = readEngineVerticalCircle(simulationResult);
    const critical = engineVC.vMin ?? (isRod ? 0 : Math.sqrt(g * safeLen));
    const v0MinFallback = Math.sqrt((isRod ? 4 : 5) * g * safeLen);
    const topOk = engineVC.passesTop ?? v0 >= v0MinFallback - 1e-9;

    // 物体位置: 优先用引擎轨迹 (RK4 + 脱轨斜抛, 机械能守恒)
    // 引擎圆心在 (0,r), θ=0 为最低点 (0,0); Canvas y 向下为正, 直接线性映射
    const frame = getFrame(simulationResult, currentTime);
    /**
     * 回退角 angle=π/2 - ω·t (最低点出发逆时针) 仅在无引擎结果时使用, 豁免单一真源 (见 #20)。
     * 有引擎时位置/速度均取 frame (含脱轨抛体); 回退为教学占位,
     * 与引擎变速轨迹不等价已有 HUD 速度 (frame.velocity) 作区分。
     */
    const angle = Math.PI / 2 - omega * currentTime;
    let x: number;
    let y: number;
    let speed = v0;
    let normalForce: number | null = null;
    let detached = false;
    if (frame) {
        x = cx + (frame.position.x / safeLen) * r;
        y = cy - ((frame.position.y - safeLen) / safeLen) * r;
        speed = Math.hypot(frame.velocity.x, frame.velocity.y);
        if (frame.acceleration) {
            const fcX = mass * frame.acceleration.x;
            const fcY = mass * (frame.acceleration.y + g);
            const rx = frame.position.x;
            const ry = frame.position.y - safeLen;
            const distPhys = Math.hypot(rx, ry);
            detached = !isRod && Math.hypot(fcX, fcY) < 1e-4 && distPhys < safeLen - 1e-3;
            if (distPhys > 1e-6) {
                normalForce = (-fcX * rx - fcY * ry) / distPhys;
                if (!isRod && (detached || normalForce < 0)) {
                    normalForce = 0;
                }
            } else {
                normalForce = 0;
            }
        }
    } else {
        x = cx + r * Math.cos(angle);
        y = cy + r * Math.sin(angle);
    }

    drawTitle(ctx, '竖直圆周运动: 最高点临界条件', width, isDark);
    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = topOk ? GREEN : RED;
    ctx.beginPath();
    ctx.arc(cx, cy - r, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = topOk ? GREEN : RED;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(topOk ? '可通过最高点' : '最高点速度不足', cx, cy - r - 30);
    if (modelTypeIdx !== 2) {
        if (detached) ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    drawBlock(ctx, x, y, 30, 30, ORANGE, isDark, `${mass}kg`);
    const dxCenter = cx - x;
    const dyCenter = cy - y;
    const distScreen = Math.hypot(dxCenter, dyCenter);
    const forceLabel = modelTypeIdx === 0 ? 'T' : 'Fn';
    if (normalForce !== null) {
        if (Math.abs(normalForce) > 1e-4 && distScreen > 1e-4) {
            const sign = normalForce >= 0 ? 1 : -1;
            const arrowLen = Math.min(r * 0.9, Math.max(24, (Math.abs(normalForce) / Math.max(0.05, mass * g)) * 36));
            const ux = (dxCenter / distScreen) * sign;
            const uy = (dyCenter / distScreen) * sign;
            drawArrow(ctx, x, y, x + ux * arrowLen, y + uy * arrowLen, BLUE, forceLabel);
        }
    } else {
        drawArrow(ctx, x, y, cx, cy, BLUE, forceLabel);
    }
    drawArrow(ctx, x + 26, y - 10, x + 26, y + 50, RED, 'mg');
    drawHud(ctx, isDark, [
        { label: 'v', value: `${speed.toFixed(2)} m/s` },
        { label: 'v0', value: `${v0.toFixed(2)} m/s` },
        { label: 'v_top_min', value: `${critical.toFixed(2)} m/s` },
        { label: 'L', value: `${length.toFixed(2)} m` }
    ]);
    const infoMsg = isRod
        ? `最高点轻杆模型: 最低点 v₀ ≥ √(4gR) = ${Math.sqrt(4 * g * safeLen).toFixed(2)}m/s, 最高点 v_min = 0 m/s`
        : `${modelTypeIdx === 2 ? '圆环轨道模型' : '最高点轻绳模型'}: 最低点 v₀ ≥ √(5gR), 最高点 v ≥ √(gR) = ${critical.toFixed(2)}m/s`;
    drawInfoBar(ctx, width, height, infoMsg, isDark);
}

export function drawCentrifugalScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const mass = params['mass'] ?? 1;
    const radius = params['radius'] ?? 0.3;
    const omega = params['angularSpeed'] ?? 5;
    const mu = params['frictionCoeff'] ?? 0.5;
    const g = G_ACCELERATION;

    const diagnostics = simulationResult?.diagnostics?.maxValues;
    const omegaCrit = diagnostics?.omegaCrit ?? Math.sqrt((mu * g) / Math.max(0.01, radius));
    const isSliding = diagnostics?.slipStartT === undefined ? omega > omegaCrit : diagnostics.slipStartT >= 0;
    const Fneeded = diagnostics?.F_required ?? mass * omega * omega * radius;
    const Fmax = diagnostics?.F_fricMax ?? mu * mass * g;

    // 布局：俯视图转盘
    const cx = width * 0.45;
    const cy = height * 0.38;
    const endpoint = simulationResult?.trajectories[0]?.at(-1)?.position;
    // 以同一比例绘制半径为 1 m 的转盘与物块，留足切线行程。
    const R = Math.min(Math.min(width, height) * 0.25, (height * 0.43) / Math.max(1, endpoint?.y ?? 0));

    drawTitle(ctx, `离心现象: F需=mω²r vs F实=μmg`, width, isDark);

    // 转盘
    const diskGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    diskGrad.addColorStop(0, isDark ? '#334155' : '#e2e8f0');
    diskGrad.addColorStop(0.8, isDark ? '#1e293b' : '#cbd5e1');
    diskGrad.addColorStop(1, isDark ? '#0f172a' : '#94a3b8');
    ctx.fillStyle = diskGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#475569' : '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 转盘旋转标记线
    const phase = omega * currentTime;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
        const a = phase + (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9);
        ctx.stroke();
    }

    // 中心点
    ctx.fillStyle = isDark ? '#64748b' : '#334155';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    // 物块位置采用引擎帧，空结果时保留转盘示意。
    const frame = getFrame(simulationResult, currentTime);
    const bx = cx + (frame?.position.x ?? radius * Math.cos(phase)) * R;
    const by = cy + (frame?.position.y ?? radius * Math.sin(phase)) * R;

    // 物块
    drawBlock(ctx, bx, by, 30, 30, isSliding ? RED : BLUE, isDark, `${mass}kg`);

    // 向心力箭头
    if (!isSliding && Fneeded > 0) {
        const distance = Math.hypot(cx - bx, cy - by);
        if (distance > 0)
            drawArrow(ctx, bx, by, bx + ((cx - bx) / distance) * 50, by + ((cy - by) / distance) * 50, GREEN, 'fₛ');
    }

    // 临界条件标注
    ctx.fillStyle = isSliding ? RED : GREEN;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
        isSliding
            ? `ω=${omega.toFixed(1)} > ω临界=${omegaCrit.toFixed(1)} → 离心滑出！`
            : `ω=${omega.toFixed(1)} ≤ ω临界=${omegaCrit.toFixed(1)} → 随盘转动`,
        width / 2,
        height * 0.14
    );

    drawHud(ctx, isDark, [
        { label: 'ω', value: `${omega.toFixed(1)} rad/s` },
        { label: 'ωcrit', value: `${omegaCrit.toFixed(1)} rad/s` },
        { label: 'F需', value: `${Fneeded.toFixed(2)} N` },
        { label: 'Fmax', value: `${Fmax.toFixed(2)} N` }
    ]);
    drawInfoBar(
        ctx,
        width,
        height,
        `m=${mass}kg  r=${radius}m  μ=${mu}  ωcrit=√(μg/r)=${omegaCrit.toFixed(1)}rad/s`,
        isDark
    );
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawTransmissionBeltScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, currentTime, simulationResult } = opts;
    const mode = Math.round(params['mode'] ?? 0);
    const r1 = params['r1'] ?? 0.2;
    const r2 = params['r2'] ?? 0.4;
    const omega1 = params['omega1'] ?? 10;

    const mv = simulationResult?.diagnostics?.maxValues;
    const readMv = (key: string): number | undefined => {
        const v = mv?.[key];
        return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };

    const fallbackDir = mode === 1 || mode === 2 ? -1 : 1;
    const direction = readMv('direction') ?? fallbackDir;
    const omega2Signed =
        readMv('omega2Signed') ?? (mode === 3 ? omega1 : direction * ((omega1 * r1) / Math.max(0.001, r2)));
    const vEdge = readMv('vSurface') ?? Math.abs(omega1 * r1);
    const dirLabel = direction < 0 ? '反向' : '同向';

    const rr1 = 34 + r1 * 55;
    const rr2 = 34 + r2 * 55;
    const isContactMode = mode === 1 || mode === 2;
    const isCoax = mode === 3;
    const centerY = height * 0.52;
    const left = isCoax
        ? { x: width * 0.5, y: centerY }
        : isContactMode
          ? { x: width * 0.5 - rr1, y: centerY }
          : { x: width * 0.32, y: centerY };
    const right = isCoax
        ? { x: width * 0.5, y: centerY }
        : isContactMode
          ? { x: width * 0.5 + rr2, y: centerY }
          : { x: width * 0.68, y: centerY };

    drawTitle(ctx, '传动装置: v = ωr', width, isDark);

    // 仅开口皮带模式绘制连接皮带; 外切齿轮/摩擦轮紧密接触; 同轴模式共心
    if (mode === 0) {
        ctx.strokeStyle = isDark ? '#64748b' : '#475569';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y - rr1);
        ctx.lineTo(right.x, right.y - rr2);
        ctx.moveTo(left.x, left.y + rr1);
        ctx.lineTo(right.x, right.y + rr2);
        ctx.stroke();
    }

    const phase1 = omega1 * currentTime;
    const phase2 = (direction < 0 ? Math.PI : 0) + omega2Signed * currentTime;
    if (isCoax && rr2 > rr1) {
        drawWheel(ctx, right.x, right.y, rr2, phase2, RED, isDark, '2');
        drawWheel(ctx, left.x, left.y, rr1, phase1, BLUE, isDark, '1');
    } else {
        drawWheel(ctx, left.x, left.y, rr1, phase1, BLUE, isDark, '1');
        drawWheel(ctx, right.x, right.y, rr2, phase2, RED, isDark, '2');
    }

    // 顶部切向速度箭头方向严格对齐各自转向 (canvas y 向下: ω>0 为顺时针, 顶部向右)
    const sign1 = omega1 >= 0 ? 1 : -1;
    const sign2 = omega2Signed >= 0 ? 1 : -1;
    drawArrow(ctx, left.x, left.y - rr1 - 24, left.x + 70 * sign1, left.y - rr1 - 24, GREEN, 'v₁');
    if (!isCoax) {
        drawArrow(ctx, right.x, right.y - rr2 - 24, right.x + 70 * sign2, right.y - rr2 - 24, GREEN, 'v₂');
    }
    if (isContactMode) {
        // 外切接触点共同切向速度矢量 (两轮在此处同向无打滑)
        const contactX = left.x + rr1;
        drawArrow(ctx, contactX, centerY - 26 * sign1, contactX, centerY + 26 * sign1, ORANGE, 'v接触');
    }

    const modeLabel = ['皮带传动', '齿轮传动', '摩擦轮传动', '同轴转动'][mode] ?? '传动';
    drawHud(ctx, isDark, [
        { label: 'mode', value: `${modeLabel} (${dirLabel})` },
        { label: 'ω1', value: `${omega1.toFixed(2)} rad/s` },
        { label: 'ω2', value: `${omega2Signed.toFixed(2)} rad/s` },
        { label: '|v|', value: `${vEdge.toFixed(2)} m/s` }
    ]);
    drawInfoBar(
        ctx,
        width,
        height,
        `r1=${r1}m  r2=${r2}m  ${isCoax ? '同轴: ω1=ω2 (同向)' : `无打滑: |ω1r1|=|ω2r2| (${dirLabel})`}`,
        isDark
    );
}

function drawWheel(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    phase: number,
    color: string,
    isDark: boolean,
    label: string
): void {
    const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 5, cx, cy, r);
    grad.addColorStop(0, shadeColor(color, 40));
    grad.addColorStop(0.7, color);
    grad.addColorStop(1, shadeColor(color, -40));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
        const a = phase + (i * Math.PI) / 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
        ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy);
    ctx.textBaseline = 'alphabetic';
}
