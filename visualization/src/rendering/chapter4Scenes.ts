import { createBoardReadoutBands } from './boardReadoutBands';
/**
 * 力学场景渲染模块 — 第四章 牛顿运动定律
 *
 * 场景列表：
 *   - drawInertiaScene
 *   - drawNewtonFirstLawScene
 *   - drawNewtonSecondLawScene
 *   - drawOverweightScene
 *   - drawMomentumScene
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import { G_ACCELERATION } from './constants';
import {
    roundRectPath,
    textColor,
    panelFill,
    clamp,
    drawTitle,
    drawHud,
    drawInfoBar,
    drawEmptyState,
    drawArrow,
    drawBlock,
    drawGround,
    getFrame,
    interpSeries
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

export function drawInertiaScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const mode = Math.round(params['mode'] ?? 0);
    const title = '惯性实验: 物体保持原有运动状态';
    const rows = [
        { label: 'mode', value: ['棋子实验', '鸡蛋实验', '小车实验'][mode] ?? '惯性实验' },
        { label: 't', value: `${currentTime.toFixed(2)} s` }
    ];
    const footer =
        mode === 1
            ? '快速抽出纸板时, 鸡蛋因惯性近似保持原位置'
            : mode === 2
              ? '小车突然运动或停止时, 上方物块因惯性出现相对滑动'
              : '纸片被快速弹开, 棋子因惯性落入杯中';
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;
    const groundY = bands ? bands.top + (bands.bottom - bands.top) * 0.67 : height * 0.67;
    const shake = Math.sin(currentTime * 12) * 5;
    if (!bands) drawTitle(ctx, title, width, isDark);
    drawGround(ctx, groundY, width, isDark);

    // 引擎轨迹 (物理米, y 向上): [上方物体, 下方物体]; 像素映射: x*scale + cx, groundY - y*scale
    const engFrameTop = getFrame(simulationResult, currentTime, 0);
    const engFrameBottom = getFrame(simulationResult, currentTime, 1);
    const scale = Math.min(height * 0.22, width * 0.2);
    const cx = width * 0.42;
    const posTop = engFrameTop
        ? { x: cx + engFrameTop.position.x * scale, y: groundY - engFrameTop.position.y * scale }
        : undefined;
    const posBottom = engFrameBottom
        ? { x: cx + engFrameBottom.position.x * scale, y: groundY - engFrameBottom.position.y * scale }
        : undefined;

    if (mode === 1) {
        drawBlock(ctx, width * 0.5 + shake, groundY - 14, 160, 14, BLUE, isDark, '纸板');
        drawEgg(ctx, width * 0.5, groundY - 58, isDark);
        drawArrow(ctx, width * 0.58, groundY - 14, width * 0.72, groundY - 14, RED, '快速抽出');
    } else if (mode === 2) {
        const carX = bands
            ? Math.min(width - 55, width * 0.38 + Math.min(140, currentTime * 45))
            : width * 0.38 + Math.min(140, currentTime * 45);
        drawBlock(ctx, carX, groundY - 26, 92, 38, BLUE, isDark, '小车');
        drawBlock(ctx, carX, groundY - 70, 32, 32, ORANGE, isDark, '块');
        drawArrow(
            ctx,
            bands ? Math.min(width - 28, carX + 52) : carX + 52,
            groundY - 26,
            bands ? Math.min(width - 10, carX + 120) : carX + 120,
            groundY - 26,
            GREEN,
            'v'
        );
    } else {
        // 棋子打击: 位置读引擎轨迹 (上方棋子 x 恒定 + 自由落体, 下方摩擦减速)
        const bottomX = posBottom ? posBottom.x : width * 0.5 + shake * 2;
        const topX = posTop ? posTop.x : width * 0.5;
        const topY = posTop ? posTop.y : groundY - 46;
        drawBlock(ctx, bottomX, groundY - 15, 150, 18, BLUE, isDark, '硬纸片');
        drawBlock(ctx, topX, topY, 34, 28, ORANGE, isDark, '棋子');
        drawBlock(ctx, width * 0.5, groundY + 12, 70, 30, PURPLE, isDark, '杯');
        drawArrow(ctx, width * 0.58, groundY - 16, width * 0.74, groundY - 16, RED, '弹开');
    }
    if (bands) bands.draw();
    else {
        drawInfoBar(ctx, width, height, footer, isDark);
        drawHud(ctx, isDark, rows);
    }
}

function drawEgg(ctx: CanvasRenderingContext2D, x: number, y: number, isDark: boolean): void {
    const grad = ctx.createRadialGradient(x - 7, y - 10, 4, x, y, 24);
    grad.addColorStop(0, '#fff7ed');
    grad.addColorStop(1, isDark ? '#fbbf24' : '#fdba74');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.stroke();
}

export function drawNewtonFirstLawScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, currentTime } = opts;
    const v0 = params['v0'] ?? 5;
    const mass = params['mass'] ?? 1;
    const title = '牛顿第一定律: 合外力为零时保持匀速直线运动';
    const rows = [
        { label: 'ΣF', value: '0 N' },
        { label: 'v', value: `${v0.toFixed(2)} m/s` },
        { label: 'm', value: `${mass.toFixed(2)} kg` }
    ];
    const footer = '力不是维持运动的原因, 而是改变运动状态的原因';
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;
    const groundY = bands ? bands.top + (bands.bottom - bands.top) * 0.66 : height * 0.66;
    const startX = width * 0.2;
    const x = clamp(startX + v0 * currentTime * 18, startX, width - 90);
    if (!bands) drawTitle(ctx, title, width, isDark);
    drawGround(ctx, groundY, width, isDark);
    for (let i = 0; i < 5; i++) {
        const gx = startX + i * v0 * 0.5 * 18;
        if (bands && gx > width - 28) break;
        ctx.globalAlpha = 0.16 + i * 0.12;
        drawBlock(ctx, gx, groundY - 26, 56, 36, BLUE, isDark);
    }
    ctx.globalAlpha = 1;
    drawBlock(ctx, x, groundY - 26, 64, 40, BLUE, isDark, `${mass}kg`);
    drawArrow(
        ctx,
        x + 36,
        groundY - 26,
        bands ? Math.min(width - 16, x + 110) : x + 110,
        groundY - 26,
        GREEN,
        'v 恒定'
    );
    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
}

export function drawNewtonSecondLawScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const force = params['force'] ?? 10;
    const mass = params['mass'] ?? 2;
    const v0 = params['v0'] ?? 0;
    const includeFriction = (params['includeFriction'] ?? 0) === 1;
    const mu = includeFriction ? (params['friction'] ?? 0.2) : 0; // 无量纲动摩擦因数
    const g = G_ACCELERATION;
    const fK = mu * mass * g; // 滑动摩擦力 (N)

    // 单一真源: 位置/合力/加速度全部读引擎; 无引擎结果时回退自算 (μ 无量纲, fK=μmg)
    const frame = getFrame(simulationResult, currentTime, 0);
    let x: number;
    let aVal: number;
    let fNet: number;
    /**
     * 像素/米比例由引擎总位移决定 (#159 逐节审计·问题二)
     *
     * 旧实现固定 28 px/m: 默认参数下总位移 62.5 m → 1750 px 远超画布,
     * 小车在 t≈2.9 s 后被 `clamp` 钉在右缘「冻结」约 36% 的时长。
     * 现在按引擎 `maxValues.displacement` 自适应, 全程行程完整可见。
     */
    const maxDisp = simulationResult?.diagnostics?.maxValues?.displacement ?? 0;
    const pixelsPerMeter = Math.min(28, (width - 220) / Math.max(0.5, maxDisp));
    if (frame) {
        x = clamp(width * 0.18 + frame.position.x * pixelsPerMeter, 80, width - 100);
        aVal = interpSeries(simulationResult?.charts.a_t, currentTime);
        fNet = interpSeries(simulationResult?.charts.F_t, currentTime);
    } else {
        const netF = mu > 0 && Math.abs(force) <= fK ? 0 : force - Math.sign(force || 1) * fK;
        aVal = netF / Math.max(0.001, mass);
        fNet = netF;
        x = clamp(
            width * 0.18 + (v0 * currentTime + 0.5 * aVal * currentTime * currentTime) * pixelsPerMeter,
            80,
            width - 100
        );
    }

    const title = '牛顿第二定律: F = ma';
    const rows = [
        { label: 'F', value: `${force.toFixed(2)} N` },
        { label: 'f', value: `${fK.toFixed(2)} N` },
        { label: 'a', value: `${aVal.toFixed(2)} m/s²` }
    ];
    const footer = `F合=${fNet.toFixed(2)}N  m=${mass.toFixed(2)}kg  a=${aVal.toFixed(2)}m/s^2`;
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;
    const groundY = bands ? bands.top + (bands.bottom - bands.top) * 0.77 : height * 0.66;
    if (!bands) drawTitle(ctx, title, width, isDark);
    drawGround(ctx, groundY, width, isDark);
    drawBlock(ctx, x, groundY - 30, 78, 44, BLUE, isDark, `${mass}kg`);
    // 力/摩擦/加速度箭头端点钳制在画布内，大数值不再越出左右界
    drawArrow(
        ctx,
        x + 44,
        groundY - 34,
        Math.min(width - (bands ? 24 : 10), x + 44 + force * 7),
        groundY - 34,
        ORANGE,
        'F'
    );
    if (fK > 0) {
        drawArrow(ctx, x - 44, groundY - 21, Math.max(10, x - 44 - fK * 10), groundY - 21, RED, 'f');
    }
    drawArrow(
        ctx,
        x + 44,
        groundY - 56,
        Math.min(width - (bands ? 24 : 10), x + 44 + aVal * 34),
        groundY - 56,
        GREEN,
        'a'
    );
    ctx.fillStyle = panelFill(isDark);
    const panelW = bands ? Math.min(235, width - 24) : 235;
    const panelX = bands ? (width - panelW) / 2 : width * 0.58;
    const panelY = bands ? bands.top + 12 : height * 0.26;
    roundRectPath(ctx, panelX, panelY, panelW, 86, 8);
    ctx.fill();
    ctx.fillStyle = textColor(isDark);
    ctx.font = 'bold 18px serif';
    ctx.textAlign = 'center';
    ctx.fillText('a = F合 / m', panelX + panelW / 2, panelY + 32);
    ctx.font = '13px monospace';
    ctx.fillText(
        `= ${fNet.toFixed(2)} / ${mass.toFixed(2)} = ${aVal.toFixed(2)} m/s²`,
        panelX + panelW / 2,
        panelY + 58
    );
    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
}

export function drawOverweightScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const modeIdx = Math.round(params['mode'] ?? 0);
    const mass = params['mass'] ?? 1;
    const accMag = params['accMagnitude'] ?? 2;
    const g = params['gravity'] ?? G_ACCELERATION;
    const modes = ['upStart', 'upStop', 'downStart', 'downStop'] as const;
    const mode = modes[modeIdx] ?? 'upStart';

    // 支持力 N = m(g + ay)
    let ay = 0;
    if (mode === 'upStart') ay = accMag;
    else if (mode === 'upStop') ay = -accMag;
    else if (mode === 'downStart') ay = -accMag;
    else if (mode === 'downStop') ay = accMag;
    const N = Math.max(0, mass * (g + ay));
    const mg = mass * g;
    const isOverweight = N > mg;
    const isWeightless = Math.abs(N) < 0.01;

    // 电梯位移
    const frame = getFrame(simulationResult, currentTime);
    const elevY = frame ? frame.position.y : 0.5 * ay * currentTime * currentTime;
    const elevDisplacement = clamp(elevY * 30, -80, 80);

    const title = '超重与失重: N = m(g + aᵧ)';
    const modeNames = ['向上加速(超重)', '向上减速(失重)', '向下加速(失重)', '向下减速(超重)'];
    const rows = [
        { label: 'mode', value: modeNames[modeIdx] ?? '' },
        { label: 'aᵧ', value: `${ay.toFixed(1)} m/s²` },
        { label: 'N', value: `${N.toFixed(2)} N` },
        { label: 'mg', value: `${mg.toFixed(2)} N` }
    ];
    const footer = `m=${mass}kg  a=${accMag}m/s²  ${modeNames[modeIdx]}  N=${N.toFixed(1)}N`;
    const bands =
        width < 520
            ? createBoardReadoutBands(ctx, width, height, isDark, {
                  title,
                  rows,
                  footer:
                      footer +
                      `  N = ${mass}×(${g.toFixed(1)} + ${ay >= 0 ? '+' : ''}${ay.toFixed(1)}) = ${N.toFixed(2)}N`
              })
            : null;
    // 窄屏电梯与导轨共享同一示意位移尺度，预留状态标注与上下运动空间。
    const cx = bands ? width / 2 : width * 0.38;
    const railTop = bands ? bands.top + 7 : height * 0.12;
    const railBottom = bands ? bands.bottom - 7 : height * 0.88;
    const elevW = 160;
    const elevH = bands ? Math.min(175, (railBottom - railTop) * 0.65) : 200;
    const travel = Math.max(0, (railBottom - railTop - elevH - 28) / 2);
    const elevTop = bands ? railTop + 28 + travel + (elevDisplacement / 80) * travel : height * 0.2 + elevDisplacement;
    const floorY = elevTop + elevH;

    if (!bands) drawTitle(ctx, title, width, isDark);

    // 电梯外框
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 3;
    // 左右墙壁
    ctx.beginPath();
    ctx.moveTo(cx - elevW / 2 - 10, railTop);
    ctx.lineTo(cx - elevW / 2 - 10, railBottom);
    ctx.moveTo(cx + elevW / 2 + 10, railTop);
    ctx.lineTo(cx + elevW / 2 + 10, railBottom);
    ctx.stroke();
    // 导轨纹理
    ctx.strokeStyle = isDark ? 'rgba(71,85,105,0.4)' : 'rgba(148,163,184,0.3)';
    ctx.lineWidth = 1;
    for (let y = railTop; y < railBottom; y += 15) {
        ctx.beginPath();
        ctx.moveTo(cx - elevW / 2 - 10, y);
        ctx.lineTo(cx - elevW / 2 - 4, y);
        ctx.moveTo(cx + elevW / 2 + 4, y);
        ctx.lineTo(cx + elevW / 2 + 10, y);
        ctx.stroke();
    }

    // 电梯箱体
    const elevGrad = ctx.createLinearGradient(cx - elevW / 2, elevTop, cx + elevW / 2, elevTop);
    elevGrad.addColorStop(0, isDark ? '#1e293b' : '#e2e8f0');
    elevGrad.addColorStop(0.5, isDark ? '#334155' : '#f1f5f9');
    elevGrad.addColorStop(1, isDark ? '#1e293b' : '#e2e8f0');
    ctx.fillStyle = elevGrad;
    roundRectPath(ctx, cx - elevW / 2, elevTop, elevW, elevH, 6);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 2;
    roundRectPath(ctx, cx - elevW / 2, elevTop, elevW, elevH, 6);
    ctx.stroke();

    // 台秤
    const scaleY2 = floorY - 30;
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    roundRectPath(ctx, cx - 45, scaleY2, 90, 26, 4);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#64748b' : '#cbd5e1';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, cx - 45, scaleY2, 90, 26, 4);
    ctx.stroke();
    // 台秤读数
    ctx.fillStyle = isOverweight ? RED : isWeightless ? GREEN : BLUE;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${N.toFixed(1)} N`, cx, scaleY2 + 18);

    // 物体在台秤上
    const objH = 40;
    const objY = scaleY2 - objH;
    drawBlock(ctx, cx, objY + objH / 2, 50, objH, BLUE, isDark, `${mass}kg`);

    // 力箭头
    const arrowBase = objY;
    // N 向上
    const forceScale = bands
        ? Math.min(
              3,
              Math.max(10, arrowBase - railTop) / Math.max(N, 0.1),
              Math.max(10, railBottom - arrowBase - objH) / Math.max(mg, 0.1)
          )
        : 3;
    const nArrowLen = Math.min(N * forceScale, 100);
    drawArrow(ctx, cx - 30, arrowBase, cx - 30, arrowBase - nArrowLen, BLUE, `N=${N.toFixed(1)}N`);
    // mg 向下
    const mgArrowLen = Math.min(mg * forceScale, 100);
    drawArrow(ctx, cx + 30, arrowBase + objH, cx + 30, arrowBase + objH + mgArrowLen, RED, `mg=${mg.toFixed(1)}N`);

    // 加速度箭头
    if (Math.abs(ay) > 0.01) {
        const aArrowLen = accMag * 15;
        const aDir = ay > 0 ? -1 : 1; // 屏幕坐标系
        drawArrow(
            ctx,
            cx + elevW / 2 + 20,
            elevTop + elevH / 2,
            cx + elevW / 2 + 20,
            elevTop + elevH / 2 + aDir * aArrowLen,
            GREEN,
            bands ? 'a' : `a=${accMag}m/s²`
        );
    }

    // 状态标签
    const statusText = isWeightless ? '完全失重 N=0' : isOverweight ? '超重 N>mg' : '失重 N<mg';
    const statusColor = isWeightless ? GREEN : isOverweight ? RED : ORANGE;
    ctx.fillStyle = statusColor;
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(statusText, cx, elevTop - 20);

    if (bands) bands.draw();
    else {
        // 右侧公式面板
        const panelX = width * 0.65;
        ctx.fillStyle = panelFill(isDark);
        roundRectPath(ctx, panelX, height * 0.25, 200, 120, 8);
        ctx.fill();
        ctx.fillStyle = textColor(isDark);
        ctx.font = 'bold 16px serif';
        ctx.textAlign = 'center';
        ctx.fillText('N = m(g + aᵧ)', panelX + 100, height * 0.25 + 35);
        ctx.font = '13px monospace';
        ctx.fillText(
            `= ${mass}×(${g.toFixed(1)} + ${ay >= 0 ? '+' : ''}${ay.toFixed(1)})`,
            panelX + 100,
            height * 0.25 + 60
        );
        ctx.fillText(`= ${N.toFixed(2)} N`, panelX + 100, height * 0.25 + 82);

        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// ======================= Task 3: 圆周与离心场景 =======================

export function drawMomentumScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const modeNum = params['modeLabel'] ?? 0;
    const isRecoil = modeNum === 1;
    const force = params['force'] ?? 10;
    const mass = params['mass'] ?? 2;
    const mass2 = params['mass2'] ?? 1;
    const v2 = params['v2'] ?? 5;
    const v0 = params['v0'] ?? 0;

    const groundY = height * 0.65;
    drawTitle(ctx, isRecoil ? '反冲运动: m₁v₁ + m₂v₂ = 0' : '动量定理: F·Δt = Δp', width, isDark);
    drawGround(ctx, groundY, width, isDark);

    if (isRecoil) {
        const v1 = -(mass2 * v2) / mass;
        const centerX = width * 0.5;
        const sep = currentTime * 40;
        const x1 = clamp(centerX + v1 * sep * 0.5, 60, width - 60);
        const x2 = clamp(centerX + v2 * sep * 0.5, 60, width - 60);

        drawBlock(ctx, x1, groundY - 30, 56, 40, BLUE, isDark, `m₁=${mass}kg`);
        drawBlock(ctx, x2, groundY - 30, 44, 34, RED, isDark, `m₂=${mass2}kg`);
        drawArrow(ctx, x1 - 30, groundY - 30, x1 - 30 + v1 * 12, groundY - 30, GREEN, `v₁=${v1.toFixed(1)}`);
        drawArrow(ctx, x2 + 30, groundY - 30, x2 + 30 + v2 * 12, groundY - 30, GREEN, `v₂=${v2.toFixed(1)}`);

        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(centerX, groundY - 70);
        ctx.lineTo(centerX, groundY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = ORANGE;
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('分离点', centerX, groundY - 76);

        const p1 = mass * v1;
        const p2 = mass2 * v2;
        drawHud(ctx, isDark, [
            { label: 'v₁', value: `${v1.toFixed(2)} m/s` },
            { label: 'v₂', value: `${v2.toFixed(2)} m/s` },
            { label: 'p₁+p₂', value: `${(p1 + p2).toFixed(2)} kg·m/s` },
            { label: 'Σp', value: '≈ 0 (守恒)' }
        ]);
        drawInfoBar(
            ctx,
            width,
            height,
            `反冲: m₁=${mass}kg  m₂=${mass2}kg  v₂=${v2}m/s  v₁=${v1.toFixed(2)}m/s`,
            isDark
        );
    } else {
        const a = force / Math.max(0.01, mass);
        const vNow = v0 + a * currentTime;
        const x = clamp(width * 0.18 + (v0 * currentTime + 0.5 * a * currentTime * currentTime) * 25, 60, width - 80);
        const impulse = force * currentTime;
        const dp = mass * (vNow - v0);

        drawBlock(ctx, x, groundY - 30, 64, 44, BLUE, isDark, `${mass}kg`);
        drawArrow(ctx, x + 36, groundY - 34, Math.min(width - 10, x + 36 + force * 5), groundY - 34, ORANGE, 'F');
        drawArrow(ctx, x + 36, groundY - 58, Math.min(width - 10, x + 36 + vNow * 12), groundY - 58, GREEN, 'v');

        const barY = height * 0.2;
        const barW = 180;
        ctx.fillStyle = panelFill(isDark);
        roundRectPath(ctx, width * 0.6, barY, barW + 20, 100, 8);
        ctx.fill();
        ctx.fillStyle = textColor(isDark);
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`p₀ = ${(mass * v0).toFixed(2)} kg·m/s`, width * 0.6 + 10, barY + 25);
        ctx.fillText(`p  = ${(mass * vNow).toFixed(2)} kg·m/s`, width * 0.6 + 10, barY + 48);
        ctx.fillText(`Δp = ${dp.toFixed(2)} kg·m/s`, width * 0.6 + 10, barY + 71);
        ctx.fillText(`FΔt = ${impulse.toFixed(2)} N·s`, width * 0.6 + 10, barY + 90);

        drawHud(ctx, isDark, [
            { label: 'F', value: `${force.toFixed(1)} N` },
            { label: 'v', value: `${vNow.toFixed(2)} m/s` },
            { label: 'FΔt', value: `${impulse.toFixed(2)} N·s` },
            { label: 'Δp', value: `${dp.toFixed(2)} kg·m/s` }
        ]);
        drawInfoBar(
            ctx,
            width,
            height,
            `F=${force}N  m=${mass}kg  v₀=${v0}m/s  F·Δt=Δp=${dp.toFixed(2)}kg·m/s`,
            isDark
        );
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}
