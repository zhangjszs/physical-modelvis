/**
 * 电磁学场景渲染模块 — 选必二 第二章 电磁感应
 *
 * 场景列表：
 *   - drawEmInductionScene
 *   - drawEddyCurrentScene
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import { chartsOf } from 'physics-core';
import {
    COLORS,
    roundRectPath,
    clamp,
    clearScene,
    drawTitle,
    drawHud,
    drawInfoBar,
    drawEmptyState,
    drawArrow,
    drawMeter,
    drawText,
    interpSeries,
    getFrame
} from './renderingUtils';
import { createBoardLayout } from './boardLayout';

export interface ElectromagnetismSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

const BLUE = COLORS.BLUE;
const CYAN = COLORS.CYAN;
const ORANGE = COLORS.ORANGE;
const RED = COLORS.RED;

export function drawEmInductionScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, currentTime, simulationResult } = opts;
    const b = params['Bind'] ?? 0.5;
    const area = params['A'] ?? 0.01;
    const n = params['Nturns'] ?? 100;
    const angle = ((params['angleBind'] ?? 0) * Math.PI) / 180 + Math.sin(currentTime * 2) * 0.35;
    const fluxSelf = n * b * area * Math.cos(angle);

    const engCharts = simulationResult ? chartsOf(simulationResult, 'em-induction') : undefined;
    const engMax = simulationResult?.diagnostics?.maxValues as { emfPeak?: number; fluxTotal?: number } | undefined;
    const periodMs = 20;
    const tMs = (((currentTime % 0.02) + 0.02) % 0.02) * 1000;
    const flux = engCharts?.x_t ? (interpSeries(engCharts.x_t, tMs) / 1000) * n : fluxSelf;
    const emfMv = engCharts?.y_t ? interpSeries(engCharts.y_t, tMs) : null;
    const emfPeakV = engMax?.emfPeak ?? n * b * area * 2 * Math.PI * 50;
    const meterVal = emfMv !== null ? clamp(Math.abs(emfMv / (emfPeakV * 1000)), 0, 1) : 0;

    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '电磁感应：磁通量变化产生感应电动势',
        subtitle: `B = ${b.toFixed(2)} T · S = ${area} m² · N = ${n} 匝 · 线圈匀速转动`,
        readouts: [
            { label: 'B', value: `${b.toFixed(2)} T`, color: CYAN },
            { label: 'S', value: `${area} m²` },
            { label: 'N', value: `${n.toFixed(0)}` },
            { label: 'Φ', value: `${flux.toFixed(3)} Wb`, color: ORANGE },
            {
                label: 'ε',
                value: emfMv === null ? '—' : `${Math.abs(emfMv) < 0.05 ? '0.0' : emfMv.toFixed(1)} mV`,
                color: COLORS.GREEN
            }
        ],
        legend: [
            { label: '磁通量 Φ(t)', color: ORANGE, style: 'solid' },
            { label: '感应电动势 ε(t)', color: COLORS.GREEN, style: 'solid' },
            { label: '磁场 B', color: CYAN, style: 'solid' }
        ],
        formula: 'ε = −N·dΦ/dt    Φ = B·S·cos(ωt)    ε₀ = NBSω',
        conclusion: `线圈平面与磁场平行时磁通量为零、磁通变化率最大，感应电动势达到峰值 ${emfPeakV.toFixed(2)} V；与磁场垂直时磁通最大、电动势为零。`
    });
    board.drawChrome();

    const plot = board.plot;
    const coilW = plot.w * 0.52;
    const cx = plot.x + coilW * 0.52;
    const cy = plot.y + plot.h * 0.55;
    const coilHalfW = Math.min(coilW * 0.28, plot.h * 0.3);
    const coilHalfH = coilHalfW * 0.58;

    // 磁场（左区）
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, coilW, plot.h);
    ctx.clip();
    const fieldTop = plot.y + 10;
    const fieldBottom = plot.y + plot.h - 10;
    const fieldStep = Math.max(34, coilW / 6);
    for (let x = plot.x + 16; x < plot.x + coilW; x += fieldStep) {
        drawArrow(ctx, x, fieldBottom, x, fieldTop, CYAN);
    }
    ctx.restore();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 4;
    roundRectPath(ctx, -coilHalfW, -coilHalfH, coilHalfW * 2, coilHalfH * 2, 10);
    ctx.stroke();
    ctx.fillStyle = isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.12)';
    ctx.fill();
    ctx.restore();
    drawMeter(ctx, plot.x + coilW * 0.82, cy, Math.min(30, plot.h * 0.11), meterVal, isDark, 'G', '感应电流');

    // 右侧 Φ(t)、ε(t) 曲线
    const chartX = plot.x + coilW + 16;
    const chartW = plot.x + plot.w - chartX - 4;
    const chartY = plot.y + 20;
    const chartH = plot.h - 44;
    ctx.save();
    ctx.strokeStyle = board.colors.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY);
    ctx.lineTo(chartX, chartY + chartH);
    ctx.lineTo(chartX + chartW, chartY + chartH);
    ctx.stroke();
    ctx.fillStyle = board.colors.muted;
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('t / ms', chartX + chartW / 2, chartY + chartH + 16);
    ctx.textAlign = 'left';
    ctx.fillText('0', chartX, chartY + chartH + 16);
    ctx.textAlign = 'right';
    ctx.fillText(String(periodMs), chartX + chartW, chartY + chartH + 16);
    ctx.restore();

    const drawSeries = (points: ReadonlyArray<{ x: number; y: number }>, color: string, scaleY: number) => {
        if (points.length < 2) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        points.forEach((p, i) => {
            const x = chartX + (p.x / periodMs) * chartW;
            const y = chartY + chartH / 2 - (p.y / Math.max(1e-9, scaleY)) * (chartH / 2 - 6);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
    };
    const fluxPts = engCharts?.x_t?.points ?? [];
    const emfPts = engCharts?.y_t?.points ?? [];
    drawSeries(fluxPts, ORANGE, Math.max(1e-9, ...fluxPts.map(p => Math.abs(p.y))));
    drawSeries(emfPts, COLORS.GREEN, Math.max(1e-9, ...emfPts.map(p => Math.abs(p.y))));

    // 零线与当前时刻
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = board.colors.border;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + chartH / 2);
    ctx.lineTo(chartX + chartW, chartY + chartH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const nowX = chartX + (tMs / periodMs) * chartW;
    ctx.strokeStyle = board.colors.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(nowX, chartY);
    ctx.lineTo(nowX, chartY + chartH);
    ctx.stroke();
    ctx.restore();

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawEddyCurrentScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, currentTime, simulationResult } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '涡流现象 (阻尼摆动)', width, isDark, { size: 18, y: 28 });
    const magneticField = params['magneticField'] ?? 0.2;
    const frequency = params['frequency'] ?? 50;
    const conductivity = params['conductivity'] ?? 5.8e7;
    const thickness = params['thickness'] ?? 0.001;
    const muR = params['muR'] ?? 1;
    // 引擎数值: 涡流热功率 / 趋肤深度 / 温升 (trajectory[0]: x=t(s), y=温度°C)
    const engMax = simulationResult?.diagnostics?.maxValues as
        { eddyPower_W?: number; skinDepth_mm?: number } | undefined;
    const eddyPower = engMax?.eddyPower_W;
    const skinDepth = engMax?.skinDepth_mm;
    const tempFrame = getFrame(simulationResult, currentTime, 0);
    const temperature = tempFrame?.position.y;

    // 阻尼时间常数随 σ、B²、t² 增大而减小（定性）
    const dampingRate =
        (conductivity / 1e7) * (magneticField * magneticField) * (thickness * 1000) * (thickness * 1000) * muR;
    const tau = clamp(1 / Math.max(dampingRate, 1e-3), 0.4, 25);
    const A0 = 0.5;
    const amp = A0 * Math.exp(-currentTime / tau);
    const omega = 2 * Math.PI * 0.6;
    const angle = amp * Math.sin(currentTime * omega);

    const pivotX = width * 0.3;
    const pivotY = height * 0.22;
    const rodLen = height * 0.42;
    ctx.strokeStyle = isDark ? '#94a3b8' : '#475569';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    const plateX = pivotX + Math.sin(angle) * rodLen;
    const plateY = pivotY + Math.cos(angle) * rodLen;
    ctx.lineTo(plateX, plateY);
    ctx.stroke();
    // 金属板
    ctx.save();
    ctx.translate(plateX, plateY);
    ctx.rotate(-angle);
    ctx.fillStyle = isDark ? '#475569' : '#cbd5e1';
    ctx.strokeStyle = isDark ? '#64748b' : '#334155';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -34, -26, 68, 52, 6);
    ctx.fill();
    ctx.stroke();
    // 涡流环（强度随速度）
    const speed = Math.abs(amp * omega * Math.cos(currentTime * omega));
    if (speed > 0.02) {
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 2;
        for (const cyc of [-12, 12]) {
            ctx.beginPath();
            ctx.arc(0, cyc, 12, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, cyc, 6, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    ctx.restore();
    // 磁铁
    drawText(ctx, 'N', plateX - 6, plateY + 70, isDark, 13, RED);
    drawText(ctx, 'S', plateX + 6, plateY + 70, isDark, 13, BLUE);
    drawHud(
        ctx,
        isDark,
        [
            { label: 'B', value: `${magneticField.toFixed(2)} T` },
            { label: 'f', value: `${frequency.toFixed(0)} Hz` },
            { label: 'τ', value: `${tau.toFixed(1)} s` },
            ...(eddyPower !== undefined ? [{ label: 'P', value: `${eddyPower.toFixed(2)} W` }] : []),
            ...(skinDepth !== undefined ? [{ label: 'δ', value: `${skinDepth.toFixed(2)} mm` }] : [])
        ],
        { boxW: 250 }
    );
    drawInfoBar(
        ctx,
        width,
        height,
        `变化的磁场在导体中产生涡流，涡流阻碍相对运动（电磁阻尼）${
            temperature !== undefined ? ` | 温升 ${(temperature - 25).toFixed(1)}°C` : ''
        }`,
        isDark
    );
}
