/**
 * 匀速圆周运动 2D 板书（WP04）。
 *
 * 位置、速度、向心加速度全部来自 physics-core 的 `uniform-circular-motion`
 * 轨迹与 maxValues；本文件只负责把引擎数据排进统一板书版面。
 */

import type { SimulationResult } from 'physics-core';
import { getFrame } from '../utils/frameUtils';
import { getThemeTokens } from '../utils/themeTokens';
import { clearScene } from './renderingUtils';
import { createBoardLayout } from './boardLayout';
import { createLabelPlacer, drawTracePath, drawVector, drawReferenceLine, drawKeyMoment } from './boardKit';

export interface CircularMotionSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

export function drawCircularMotionScene(opts: CircularMotionSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    clearScene(ctx, width, height, isDark);
    const tokens = getThemeTokens(isDark);
    const mv = simulationResult?.diagnostics?.maxValues;
    const radius = (typeof mv?.['radius'] === 'number' ? mv['radius'] : undefined) ?? params['radius'] ?? 1;
    const omega = params['angularVelocity'] ?? params['omega'] ?? 3;
    const mass = params['mass'] ?? 0.2;
    const speed = typeof mv?.['maxSpeed'] === 'number' ? mv['maxSpeed'] : omega * radius;
    const force = typeof mv?.['centripetalForce'] === 'number' ? mv['centripetalForce'] : mass * omega * omega * radius;
    const accel = typeof mv?.['maxAcceleration'] === 'number' ? mv['maxAcceleration'] : omega * omega * radius;
    const period = omega > 1e-9 ? (2 * Math.PI) / omega : 0;
    const frame = getFrame(simulationResult, currentTime);
    const traj = simulationResult?.trajectories?.[0] ?? [];
    const angle = frame ? Math.atan2(frame.position.y, frame.position.x) : omega * currentTime;

    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '匀速圆周运动：向心力与线速度',
        subtitle: `r = ${radius.toFixed(2)} m · ω = ${omega.toFixed(2)} rad/s · m = ${mass} kg`,
        readouts: [
            { label: 't', value: `${currentTime.toFixed(2)} s` },
            { label: 'θ', value: `${(((angle * 180) / Math.PI) % 360).toFixed(0)}°` },
            { label: 'v', value: `${speed.toFixed(2)} m/s`, color: tokens.ok },
            { label: 'a', value: `${accel.toFixed(2)} m/s²` },
            { label: 'T', value: `${period.toFixed(3)} s` },
            { label: 'f', value: `${force.toFixed(2)} N`, color: tokens.err }
        ],
        legend: [
            { label: '已发生轨迹', color: tokens.ok, style: 'solid' },
            { label: '预测轨道', color: tokens.text3, style: 'dashed' },
            { label: '线速度 v', color: tokens.ok, style: 'solid' },
            { label: '向心力 F', color: tokens.err, style: 'dashdot' }
        ],
        formula: 'v = ωr    a = v²/r = ω²r    F = mω²r',
        conclusion: `向心力始终指向圆心、只改变速度方向，速率 ${speed.toFixed(2)} m/s 保持不变；周期 T = 2π/ω = ${period.toFixed(3)} s。`
    });
    board.drawChrome();

    const plot = board.plot;
    const cx = plot.x + plot.w / 2;
    const cy = plot.y + plot.h / 2;
    const rPx = Math.max(30, Math.min(plot.w * 0.3, plot.h * 0.4));
    const scale = radius > 0 ? rPx / radius : 1;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 轨道
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = tokens.text3;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 引擎轨迹：预测虚线 + 已发生实线
    const points = traj.map(p => ({ x: cx + p.position.x * scale, y: cy - p.position.y * scale }));
    if (points.length > 1) {
        drawTracePath(ctx, points, 'dashed', tokens.text3, { width: 1.3 });
        let played = 0;
        while (played + 1 < traj.length && traj[played + 1]!.t <= currentTime + 1e-9) played += 1;
        if (played > 0) drawTracePath(ctx, points, 'solid', tokens.ok, { to: played });
        // 等时点：每 1/8 周期
        if (period > 0) {
            const step = Math.max(1, Math.round(traj.length / 8));
            const dots = traj
                .filter((_, i) => i % step === 0)
                .map(p => ({
                    x: cx + p.position.x * scale,
                    y: cy - p.position.y * scale
                }));
            dots.forEach(dot => {
                ctx.save();
                ctx.fillStyle = tokens.text3;
                ctx.beginPath();
                ctx.arc(dot.x, dot.y, 2.2, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            });
        }
    }

    // 圆心与半径
    drawKeyMoment(ctx, {
        at: { x: cx, y: cy },
        color: tokens.text3,
        label: '圆心 O',
        placer,
        side: 'below',
        radius: 3
    });
    const px = cx + (frame ? frame.position.x * scale : rPx * Math.cos(angle));
    const py = cy - (frame ? frame.position.y * scale : rPx * Math.sin(angle));
    drawReferenceLine(ctx, {
        from: { x: cx, y: cy },
        to: { x: px, y: py },
        color: tokens.text3,
        dash: [3, 4],
        placer,
        label: `r = ${radius.toFixed(2)} m`,
        labelSide: 'above',
        labelFont: '10px sans-serif'
    });

    // 速度（切线）与向心力（指向圆心）
    const vx = frame ? frame.velocity.x : -omega * radius * Math.sin(angle);
    const vy = frame ? frame.velocity.y : omega * radius * Math.cos(angle);
    const vMag = Math.hypot(vx, vy);
    if (vMag > 1e-9) {
        drawVector(ctx, {
            from: { x: px, y: py },
            to: { x: px + (vx / vMag) * 46, y: py - (vy / vMag) * 46 },
            color: tokens.ok,
            label: 'v',
            placer,
            labelSide: 'right'
        });
    }
    const toCx = cx - px;
    const toCy = cy - py;
    const toCLen = Math.hypot(toCx, toCy);
    if (toCLen > 1e-6) {
        drawVector(ctx, {
            from: { x: px, y: py },
            to: { x: px + (toCx / toCLen) * 40, y: py + (toCy / toCLen) * 40 },
            color: tokens.err,
            dash: [8, 3, 1, 3],
            label: 'F = mω²r',
            placer,
            labelSide: 'below'
        });
    }
    ctx.save();
    ctx.fillStyle = tokens.warn;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = tokens.text3;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成圆周运动数据', cx, cy);
        ctx.restore();
    }
}
