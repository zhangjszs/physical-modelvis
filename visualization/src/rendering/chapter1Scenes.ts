import { createBoardReadoutBands } from './boardReadoutBands';
import { QUANTITY_SEMANTICS, quantityColor, SCIENTIFIC_VELOCITY_SCALE } from '../scientific/quantitySemantics';
/**
 * 力学场景渲染模块 — 第一章 运动的描述 / 第二章 匀变速直线运动
 *
 * 场景列表：
 *   - drawFreeFallScene
 *   - drawGalileoInclineScene
 *   - drawReactionTimeScene
 *   - drawTickerTimerScene
 *   - drawCenterOfGravityScene
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult, TrajectoryPoint } from 'physics-core';
import { G_ACCELERATION } from './constants';
import { getThemeTokens } from '../utils/themeTokens';
import { woodTexture } from './textureFactory';
import {
    roundRectPath,
    mutedColor,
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
import { createBoardLayout } from './boardLayout';
import {
    createLabelPlacer,
    drawVectorComponents,
    drawTracePath,
    drawEqualTimeDots,
    drawReferenceLine,
    drawKeyMoment,
    drawAxis,
    drawVector
} from './boardKit';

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

/**
 * 自由落体板书读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 *
 * 引擎的 `uniform-accelerated` 模型**不做地面约束**: 物体落地后轨迹继续按
 * 抛物线外推到地面以下 (h₀=20m, duration=3s → y 最低到 −24.1m)。
 * 板书若直接读 `h₀ − y` 与 `|v_y|`, 会显示 s = 44.10 m / v = 29.40 m/s ——
 * 那是「穿过地面继续下落」的外推值, 与真实落地过程矛盾 (问题一·物理)。
 *
 * 本函数把读数夹到「已落地」状态: 位移上限 h₀, 速率上限落地冲击速度 √(2gh₀),
 * 时钟停在落地时刻。渲染层与契约测试共用这一份口径。
 */
export interface FreeFallReadouts {
    /** 当前物理时刻 (落地后停在落地时刻) */
    t: number;
    /** 下落距离 (≤ h₀) */
    s: number;
    /** 速率 (≤ 落地冲击速度) */
    v: number;
    /** 落地时刻 */
    tImpact: number;
    /** 是否已落地 */
    landed: boolean;
    h0: number;
    g: number;
}

export function freeFallReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): FreeFallReadouts {
    const h0 = Math.max(0, params['height'] ?? 20);
    const g = Math.max(1e-6, params['g'] ?? G_ACCELERATION);
    const tImpact = Math.sqrt((2 * h0) / g);
    const landed = currentTime >= tImpact;
    const frame = getFrame(result, currentTime);
    const sRaw = frame ? Math.max(0, h0 - frame.position.y) : 0.5 * g * currentTime * currentTime;
    const vRaw = frame ? Math.abs(frame.velocity.y) : g * currentTime;
    return {
        t: landed ? tImpact : currentTime,
        s: Math.min(h0, Math.max(0, sRaw)),
        v: Math.min(Math.sqrt(2 * g * h0), vRaw),
        tImpact,
        landed,
        h0,
        g
    };
}

/**
 * 竖直运动板书读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 *
 * 关键量 (释放高度 h₀ / 最高点 H_max / 上升时间 t_up / 落地时刻 t_ground)
 * 全部从引擎轨迹读出; 渲染层与契约测试共用这一份口径。
 */
export interface VerticalMotionBoardReadouts {
    /** 当前物理时刻 (落地后停在落地时刻) */
    t: number;
    /** 当前离地高度 (落地后为 0) */
    y: number;
    /** 竖直速度 (向上为正) */
    v: number;
    h0: number;
    v0y: number;
    g: number;
    /** 最高点离地高度 */
    hMax: number;
    /** 相对释放点的上升高度 */
    deltaH: number;
    /** 到达最高点的时刻 */
    tUp: number;
    /** 落地时刻 */
    tGround: number;
    landed: boolean;
}

export function verticalMotionBoardReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): VerticalMotionBoardReadouts {
    const h0 = Math.max(0, params['height'] ?? 20);
    const v0y = params['v0y'] ?? 0;
    const g = Math.max(1e-6, params['g'] ?? G_ACCELERATION);

    const traj = result?.trajectories?.[0] ?? [];
    let hMax = h0;
    let tUp = 0;
    let groundT: number | null = null;
    for (const p of traj) {
        if (p.position.y > hMax) {
            hMax = p.position.y;
            tUp = p.t;
        }
        if (groundT === null && p.t > 0 && p.position.y <= 0) groundT = p.t;
    }
    const tGround = groundT ?? (tUp > 0 ? tUp + Math.sqrt((2 * hMax) / g) : Math.sqrt((2 * h0) / g));

    const frame = getFrame(result, currentTime);
    const yRaw = frame ? frame.position.y : h0 + v0y * currentTime - 0.5 * g * currentTime * currentTime;
    const vRaw = frame ? frame.velocity.y : v0y - g * currentTime;
    const landed = currentTime >= tGround;
    const vImpact = Math.sqrt(Math.max(0, 2 * g * hMax));

    return {
        t: landed ? tGround : currentTime,
        y: landed ? 0 : Math.max(0, yRaw),
        v: landed ? -vImpact : vRaw,
        h0,
        v0y,
        g,
        hMax,
        deltaH: Math.max(0, hMax - h0),
        tUp,
        tGround,
        landed
    };
}

export function drawFreeFallScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const read = freeFallReadouts(params, simulationResult, currentTime);
    const { h0, g, tShown, fallen, v, tImpact, landed } = {
        h0: read.h0,
        g: read.g,
        tShown: read.t,
        fallen: read.s,
        v: read.v,
        tImpact: read.tImpact,
        landed: read.landed
    };
    const vColor = quantityColor('velocity', isDark);
    const traj = simulationResult?.trajectories?.[0] ?? [];
    const frame = getFrame(simulationResult, tShown);
    const yNow = frame ? clamp(frame.position.y, 0, h0) : Math.max(0, h0 - fallen);

    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '自由落体运动',
        subtitle: `初速度 v₀ = 0 · h₀ = ${h0.toFixed(1)} m · g = ${g.toFixed(2)} m/s² · 忽略空气阻力`,
        readouts: [
            { label: 't', value: `${tShown.toFixed(3)} s` },
            { label: 's', value: `${fallen.toFixed(2)} m`, color: vColor },
            { label: 'v', value: `${v.toFixed(2)} m/s`, color: vColor }
        ],
        legend: [
            { label: '真实轨迹（已发生）', color: vColor, style: 'solid' },
            { label: '预测轨迹', color: mutedColor(isDark), style: 'dashed' },
            { label: '等时点 0.25 s', color: mutedColor(isDark), style: 'swatch' }
        ],
        formula: 'h = ½gt²    v = gt    v² = 2gh',
        conclusion:
            `落地时刻 t = √(2h₀/g) = ${tImpact.toFixed(2)} s，落地速率 v = √(2gh₀) = ${Math.sqrt(2 * g * h0).toFixed(2)} m/s` +
            (landed ? '；物体已落地，读数冻结在落地状态。' : '。')
    });
    board.drawChrome();

    const plot = board.plot;
    const groundY = plot.y + plot.h - 18;
    const topY = plot.y + 16;
    const trackX = plot.x + plot.w * 0.46;
    const scale = (groundY - topY) / Math.max(0.5, h0);
    const yPx = (h: number) => groundY - clamp(h, 0, h0) * scale;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 轨迹：预测虚线 + 已发生实线 + 等时点
    const points = traj.map(p => ({ x: trackX, y: yPx(p.position.y) }));
    if (points.length > 1) {
        drawTracePath(ctx, points, 'dashed', board.colors.muted, { width: 1.5 });
        let played = 0;
        while (played + 1 < traj.length && traj[played + 1]!.t <= tShown + 1e-9) played += 1;
        if (played > 0) drawTracePath(ctx, points, 'solid', vColor, { to: played });
        const dt = traj.length > 1 ? traj[1]!.t - traj[0]!.t : 0.01;
        drawEqualTimeDots(ctx, points, board.colors.muted, {
            step: Math.max(1, Math.round(0.25 / Math.max(1e-6, dt))),
            upTo: played,
            radius: 2.4
        });
    }

    // 高度标尺（引擎 h₀ 等分，米制刻度）
    drawAxis(ctx, {
        origin: { x: trackX - plot.w * 0.16, y: groundY },
        length: groundY - topY,
        direction: 'y',
        min: 0,
        max: h0,
        ticks: Math.min(6, Math.max(2, Math.round(h0 / 5))),
        isDark,
        font: '10px monospace',
        format: value => `${value.toFixed(0)}`
    });
    // 地面
    drawGround(ctx, groundY, width, isDark);
    ctx.save();
    ctx.strokeStyle = board.colors.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.x, groundY);
    ctx.lineTo(plot.x + plot.w, groundY);
    ctx.stroke();
    ctx.restore();

    const ballY = yPx(yNow);
    const grad = ctx.createRadialGradient(trackX - 6, ballY - 7, 3, trackX, ballY, 16);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.5, ORANGE);
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(trackX, ballY, 15, 0, Math.PI * 2);
    ctx.fill();

    // 速度与重力：速度实线、重力点划线，标签自动避让
    const vLen = Math.min(70, Math.abs(v) * 5 + 8);
    if (v > 0.05)
        drawVector(ctx, {
            from: { x: trackX + 24, y: ballY },
            to: { x: trackX + 24, y: ballY + vLen },
            color: vColor,
            label: 'v',
            placer,
            labelSide: 'right'
        });
    drawVector(ctx, {
        from: { x: trackX - 24, y: ballY },
        to: { x: trackX - 24, y: ballY + 44 },
        color: quantityColor('force', isDark),
        label: 'g',
        dash: QUANTITY_SEMANTICS.force.dash,
        placer,
        labelSide: 'left'
    });

    // 关键时刻：释放点与地面
    drawKeyMoment(ctx, {
        at: { x: trackX, y: topY },
        label: `释放点 h₀ = ${h0.toFixed(1)} m`,
        color: '#38bdf8',
        placer,
        side: 'right'
    });
    drawKeyMoment(ctx, {
        at: { x: trackX, y: groundY - 2 },
        label: landed ? `落点 · t = ${tImpact.toFixed(2)} s` : '地面',
        color: ORANGE,
        placer,
        side: 'right',
        hollow: true
    });
    // 当前高度参考线
    drawReferenceLine(ctx, {
        from: { x: trackX - plot.w * 0.16, y: ballY },
        to: { x: trackX + 58, y: ballY },
        color: board.colors.muted,
        label: `h = ${yNow.toFixed(2)} m`,
        placer,
        labelSide: 'right'
    });

    // 右侧 v–t 图像：斜率即重力加速度，与左侧运动图共用引擎轨迹。
    if (plot.w >= 430 && traj.length > 1) {
        const chartLeft = plot.x + plot.w * 0.6;
        const chartRight = plot.x + plot.w - 8;
        const chartTop = plot.y + 18;
        const chartBottom = plot.y + plot.h - 30;
        const chartW = chartRight - chartLeft;
        const chartH = chartBottom - chartTop;
        const vMax = Math.max(1e-6, ...traj.map(p => Math.abs(p.velocity.y)));
        const tMax = Math.max(1e-6, traj[traj.length - 1]!.t);
        ctx.save();
        ctx.font = '10px sans-serif';
        ctx.fillStyle = board.colors.muted;
        ctx.textAlign = 'left';
        ctx.fillText(`v–t 图像（斜率 = g = ${g.toFixed(2)} m/s²）`, chartLeft, chartTop - 10);
        ctx.restore();
        drawAxis(ctx, {
            origin: { x: chartLeft, y: chartBottom },
            length: chartW,
            direction: 'x',
            min: 0,
            max: tMax,
            ticks: 4,
            isDark,
            format: v => v.toFixed(1)
        });
        drawAxis(ctx, {
            origin: { x: chartLeft, y: chartBottom },
            length: chartH,
            direction: 'y',
            min: 0,
            max: vMax,
            ticks: 4,
            isDark
        });
        ctx.save();
        ctx.beginPath();
        let lastIndex = -1;
        traj.forEach((p, i) => {
            const x = chartLeft + (p.t / tMax) * chartW;
            const y = chartBottom - (Math.abs(p.velocity.y) / vMax) * chartH;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            if (p.t <= tShown + 1e-9) lastIndex = i;
        });
        ctx.strokeStyle = vColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
        if (lastIndex >= 0) {
            const p = traj[lastIndex]!;
            const lx = chartLeft + (p.t / tMax) * chartW;
            const ly = chartBottom - (Math.abs(p.velocity.y) / vMax) * chartH;
            ctx.save();
            ctx.fillStyle = vColor;
            ctx.beginPath();
            ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.save();
        ctx.font = '10px sans-serif';
        ctx.fillStyle = board.colors.muted;
        ctx.textAlign = 'right';
        ctx.fillText('t / s', chartRight, chartBottom + 26);
        ctx.restore();
    }

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

/**
 * 竖直上抛 / 自由落体 专属板书 (#159 逐节审计 · 高中核心 24 节)
 *
 * 背景: `uniform-accelerated` 场景原先落到 SimulationCanvas 的**通用默认渲染器**,
 * 只有坐标轴/网格/速度矢量, 看不出「上升 → 最高点 → 回落」这条核心过程;
 * 且默认 v₀y = 0 时与「自由落体」场景完全同形, 场景名承诺的上抛规律在默认画面里根本看不到。
 *
 * 本板书给出:
 *   - 竖直轨道 + 地面 + 释放点/最高点/落点三处关键位置标注;
 *   - 最高点 H_max、上升时间 t_up、落地时刻 t_ground (由引擎轨迹读出, 非本地公式);
 *   - 右侧 v-t 图 (直线过零 = 最高点), 让「速率先减后增」可视化;
 *   - 落地后读数冻结在落地值 (引擎轨迹在地面以下的外推值不得进入板书)。
 */
export function drawVerticalMotionScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const read = verticalMotionBoardReadouts(params, simulationResult, currentTime);
    const { h0, v0y, g, hMax, tUp, tGround, landed, y, v } = read;
    const tShown = read.t;

    const title = v0y > 0 ? '竖直上抛: v = v₀ − gt' : '自由落体: h = 1/2 gt^2';
    const rows = [
        { label: 't', value: `${tShown.toFixed(2)} s` },
        { label: 'y', value: `${y.toFixed(2)} m` },
        { label: 'v', value: `${v.toFixed(2)} m/s` }
    ];
    const footer =
        `h₀=${h0.toFixed(1)}m  v₀y=${v0y.toFixed(1)}m/s  g=${g.toFixed(2)}m/s²  ` +
        `t_up=${tUp.toFixed(2)}s  H_max=${hMax.toFixed(2)}m  t_ground=${tGround.toFixed(2)}s` +
        (landed ? '  [已落地]' : '');
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;

    // —— 布局: 左 68% 为竖直轨道, 右 32% 为 v-t 图 ——
    const plotRight = width * 0.66;
    const plotLeft = width * 0.08;
    const groundY = bands ? bands.bottom - 18 : height - 74;
    const topY = bands ? bands.top + 16 : 60;
    const spanY = Math.max(1, hMax - 0);
    const scale = (groundY - topY) / spanY;
    const trackX = (plotLeft + plotRight) / 2;
    const yPx = (meters: number) => groundY - meters * scale;

    if (!bands) drawTitle(ctx, title, width, isDark);

    // 地面
    drawGround(ctx, groundY, width, isDark);

    // 竖直标尺 (与轨道同 x, 标注米数)
    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(trackX - 54, topY);
    ctx.lineTo(trackX - 54, groundY);
    ctx.stroke();
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = mutedColor(isDark);
    const rulerStep = spanY > 40 ? 10 : spanY > 12 ? 5 : 2;
    for (let m = 0; m <= hMax + 1e-6; m += rulerStep) {
        const py = yPx(m);
        ctx.beginPath();
        ctx.moveTo(trackX - 54, py);
        ctx.lineTo(trackX - 45, py);
        ctx.stroke();
        ctx.fillText(`${m.toFixed(0)}m`, trackX - 58, py + 3);
    }

    // 释放点 / 最高点 / 落点 标记
    const marker = (py: number, label: string, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(trackX - 54, py);
        ctx.lineTo(trackX + 54, py);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = bands ? 'right' : 'left';
        ctx.fillText(label, bands ? plotRight - 4 : trackX + 58, bands ? py - 5 : py + 4);
    };
    marker(yPx(h0), `释放点 h₀=${h0.toFixed(1)}m`, BLUE);
    if (hMax > h0 + 1e-6) marker(yPx(hMax), `最高点 H=${hMax.toFixed(2)}m`, GREEN);

    // 物体
    const ballY = yPx(y);
    const grad = ctx.createRadialGradient(trackX - 5, ballY - 6, 2, trackX, ballY, 14);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.5, ORANGE);
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(trackX, ballY, 14, 0, Math.PI * 2);
    ctx.fill();

    // 速度矢量 (向上为正)
    const vLen = Math.max(-70, Math.min(70, v * 6));
    if (Math.abs(vLen) > 3) {
        drawArrow(ctx, trackX + 22, ballY, trackX + 22, ballY - vLen, v >= 0 ? GREEN : RED, 'v');
    }
    // 重力矢量
    drawArrow(ctx, trackX - 22, ballY - 14, trackX - 22, ballY + 40, RED, 'g');

    // —— 右侧 v-t 图 (直线, 过零 = 最高点) ——
    const vtLeft = width * 0.72;
    const vtRight = width * 0.94;
    const vtTop = topY + 10;
    const vtBottom = bands ? groundY - 35 : height - 110;
    const tMax = Math.max(0.5, Math.min(tGround, durationOf(simulationResult) || tGround));
    const vMaxAbs = Math.max(1, Math.abs(v0y), Math.sqrt(Math.max(0, 2 * g * hMax)));
    const vtZero = (vtTop + vtBottom) / 2;
    // 屏幕 y 向下增长 → 正速度要画在上方, 必须取负号
    const vScale = (vtBottom - vtTop) / 2 / vMaxAbs;
    const vToPy = (v: number) => vtZero - v * vScale;

    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(vtLeft, vtTop);
    ctx.lineTo(vtLeft, vtBottom);
    ctx.moveTo(vtLeft, vtBottom);
    ctx.lineTo(vtRight, vtBottom);
    ctx.stroke();
    // 零线
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.5)' : 'rgba(100,116,139,0.45)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(vtLeft, vtZero);
    ctx.lineTo(vtRight, vtZero);
    ctx.stroke();
    ctx.setLineDash([]);

    // v-t 直线 (引擎速度公式 v = v₀ − gt, 斜率即 −g)
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(vtLeft, vToPy(v0y));
    ctx.lineTo(vtLeft + (vtRight - vtLeft) * Math.min(1, tGround / tMax), vToPy(v0y - g * tGround));
    ctx.stroke();
    // 当前点
    const curT = Math.min(tShown, tMax);
    const curV = v0y - g * curT;
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(vtLeft + (vtRight - vtLeft) * (curT / tMax), vToPy(curV), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mutedColor(isDark);
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(bands ? 'v–t (−g)' : 'v–t 图 (斜率 −g)', (vtLeft + vtRight) / 2, vtBottom + 16);
    ctx.textAlign = 'right';
    ctx.fillText(`${vMaxAbs.toFixed(0)} m/s`, vtLeft - 3, vtTop + 8);
    ctx.textAlign = bands ? 'right' : 'left';
    ctx.fillText(`t=${tMax.toFixed(1)}s`, vtRight, vtBottom + (bands ? 29 : 16));

    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

/** 引擎结果的总时长 (秒); 无结果返回 0 */
function durationOf(result: SimulationResult | null): number {
    const meta = result?.meta as { duration?: number } | undefined;
    if (meta && typeof meta.duration === 'number' && meta.duration > 0) return meta.duration;
    const traj = result?.trajectories?.[0] ?? [];
    return traj.length ? traj[traj.length - 1]!.t : 0;
}

/**
 * 抛体运动板书读数 — **单一真源: 引擎轨迹 + maxValues** (#159 逐节审计)
 */
export interface ProjectileBoardReadouts {
    /** 当前水平位移 (m) */
    x: number;
    /** 当前离地高度 (m) */
    y: number;
    /** 水平速度 (恒定) */
    vx: number;
    /** 竖直速度 */
    vy: number;
    /** 速率 */
    v: number;
    /** 最高点离地高度 */
    apexHeight: number;
    /** 射程 */
    range: number;
    /** 飞行时间 */
    flightTime: number;
    /** 发射角 (°) */
    thetaDeg: number;
}

export function projectileBoardReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number,
    sample?: TrajectoryPoint
): ProjectileBoardReadouts {
    const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
    const frame = sample ?? getFrame(result, currentTime);
    const x = frame ? frame.position.x : 0;
    const y = frame ? frame.position.y : 0;
    const vx = frame ? frame.velocity.x : 0;
    const vy = frame ? frame.velocity.y : 0;
    return {
        x,
        y,
        vx,
        vy,
        v: Math.hypot(vx, vy),
        apexHeight: typeof mv?.['apexHeight'] === 'number' ? mv['apexHeight'] : y,
        range: typeof mv?.['range'] === 'number' ? mv['range'] : x,
        flightTime: typeof mv?.['flightTime'] === 'number' ? mv['flightTime'] : currentTime,
        thetaDeg: typeof mv?.['thetaDeg'] === 'number' ? mv['thetaDeg'] : (params['angle'] ?? 45)
    };
}

/**
 * 抛体运动专属板书 (#159 逐节审计 · 高中核心 24 节)
 *
 * 背景: `projectile` 场景原先落到 SimulationCanvas 的**通用默认渲染器**,
 * 只有坐标轴/网格/速度矢量, 看不出「水平匀速 + 竖直匀加速 = 抛物线」这条核心分解,
 * 也没有最高点/射程标注 —— 而《高中核心》这节课的教学目标恰恰是「平抛运动的分解规律」。
 *
 * 本板书给出:
 *   - 引擎抛物线 + 发射点/最高点/落点三处标注 (最高点水平虚线体现「同时到达」);
 *   - 最高点处画出水平速度分量 (恒定) 与竖直分量 (此处为零);
 *   - HUD 读 x / y / vx / vy, 信息条读 H_max / R / t_flight (全部来自引擎)。
 */
export function drawProjectileScene(
    opts: MechanicsSceneOptions & { projectileSample?: TrajectoryPoint; scientificTrace?: boolean }
): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const read = projectileBoardReadouts(params, simulationResult, currentTime, opts.projectileSample);
    const traj = simulationResult?.trajectories?.[0] ?? [];
    const vColor = quantityColor('velocity', isDark);

    let maxX = Math.max(1, read.range);
    let maxY = Math.max(1, read.apexHeight);
    for (const p of traj) {
        maxX = Math.max(maxX, p.position.x);
        maxY = Math.max(maxY, p.position.y);
    }
    const showTrace = opts.scientificTrace !== false && traj.length > 1;
    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '抛体运动：水平匀速 + 竖直匀加速',
        subtitle: `v₀ = ${(params['v0'] ?? 20).toFixed(1)} m/s · θ = ${read.thetaDeg.toFixed(0)}° · h₀ = ${(params['h0'] ?? 2).toFixed(1)} m`,
        readouts: [
            { label: 't', value: `${currentTime.toFixed(2)} s` },
            { label: 'x', value: `${read.x.toFixed(2)} m` },
            { label: 'y', value: `${read.y.toFixed(2)} m` },
            { label: 'vₓ', value: `${read.vx.toFixed(2)} m/s`, color: vColor },
            { label: 'vᵧ', value: `${read.vy.toFixed(2)} m/s`, color: vColor }
        ],
        legend: [
            { label: '已发生轨迹', color: vColor, style: 'solid' },
            { label: '预测轨迹', color: mutedColor(isDark), style: 'dashed' },
            { label: '等时点 0.25 s', color: mutedColor(isDark), style: 'swatch' },
            { label: '速度分量', color: vColor, style: 'dashed' }
        ],
        formula: 'x = v₀cosθ·t    y = v₀sinθ·t − ½gt²    vᵧ = v₀sinθ − gt',
        conclusion: `最高点 H = ${read.apexHeight.toFixed(2)} m，射程 R = ${read.range.toFixed(2)} m，飞行时间 t = ${read.flightTime.toFixed(2)} s；最高点处 vᵧ = 0，水平分速度保持不变。`
    });
    board.drawChrome();

    const plot = board.plot;
    const padX = plot.w < 420 ? 34 : 44;
    const padTop = 22;
    const padBottom = 24;
    const originX = plot.x + padX;
    const groundY = plot.y + plot.h - padBottom;
    const topY = plot.y + padTop;
    const sx = (m: number) => originX + (m / maxX) * (plot.w - padX - 8);
    const sy = (m: number) => groundY - (m / maxY) * (groundY - topY);
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 坐标轴与地面
    drawAxis(ctx, {
        origin: { x: originX, y: groundY },
        length: plot.w - padX - 8,
        direction: 'x',
        min: 0,
        max: maxX,
        ticks: 5,
        isDark,
        unit: 'x / m'
    });
    drawAxis(ctx, {
        origin: { x: originX, y: groundY },
        length: groundY - topY,
        direction: 'y',
        min: 0,
        max: maxY,
        ticks: 4,
        isDark
    });
    ctx.save();
    ctx.strokeStyle = board.colors.muted;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.x, groundY);
    ctx.lineTo(plot.x + plot.w, groundY);
    ctx.stroke();
    ctx.restore();

    const points = traj.map(p => ({ x: sx(p.position.x), y: sy(p.position.y) }));
    if (showTrace) {
        drawTracePath(ctx, points, 'dashed', board.colors.muted, { width: 1.5 });
        let played = 0;
        while (played + 1 < traj.length && traj[played + 1]!.t <= currentTime + 1e-9) played += 1;
        if (played > 0) drawTracePath(ctx, points, 'solid', vColor, { to: played });
        const dt = traj[1]!.t - traj[0]!.t;
        drawEqualTimeDots(ctx, points, board.colors.muted, {
            step: Math.max(1, Math.round(0.25 / Math.max(1e-6, dt))),
            upTo: played,
            radius: 2.5
        });
    } else {
        drawTracePath(ctx, points, 'solid', vColor);
    }

    // 最高点 / 发射点 / 落点
    const engineApex = traj.reduce(
        (best, p) => (p.position.y > (best?.position.y ?? Number.NEGATIVE_INFINITY) ? p : best),
        traj[0]
    );
    const apex = { x: sx(engineApex?.position.x ?? read.range / 2), y: sy(read.apexHeight) };
    drawReferenceLine(ctx, {
        from: { x: originX, y: apex.y },
        to: { x: apex.x, y: apex.y },
        color: QUANTITY_SEMANTICS.acceleration.dash.length ? '#f97316' : '#f97316',
        placer,
        label: '',
        labelSide: 'above'
    });
    drawKeyMoment(ctx, {
        at: apex,
        label: `最高点 H = ${read.apexHeight.toFixed(2)} m（vᵧ = 0）`,
        color: '#f97316',
        placer,
        side: 'above'
    });
    drawKeyMoment(ctx, {
        at: { x: sx(0), y: sy((params['h0'] ?? 2) > 0 ? (params['h0'] ?? 2) : 0) },
        label: '发射点',
        color: '#38bdf8',
        placer,
        side: 'right',
        radius: 4
    });
    drawKeyMoment(ctx, {
        at: { x: sx(read.range), y: groundY },
        label: `落点 R = ${read.range.toFixed(2)} m`,
        color: ORANGE,
        placer,
        side: 'left',
        hollow: true
    });

    // 当前物体 + 速度分解 + 加速度
    const ball = { x: sx(read.x), y: sy(read.y) };
    const grad = ctx.createRadialGradient(ball.x - 5, ball.y - 6, 2, ball.x, ball.y, 13);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.5, ORANGE);
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 12, 0, Math.PI * 2);
    ctx.fill();

    const sample = opts.projectileSample ?? getFrame(simulationResult, currentTime);
    if (sample) {
        const { pixelsPerMps, maxPixels } = SCIENTIFIC_VELOCITY_SCALE;
        const k = Math.min(pixelsPerMps, maxPixels / Math.max(Number.EPSILON, read.v));
        drawVectorComponents(ctx, ball, read.vx * k, -read.vy * k, vColor, {
            labels: ['vₓ', 'vᵧ', 'v'],
            placer,
            isDark
        });
        drawVector(ctx, {
            from: ball,
            to: { x: ball.x, y: ball.y + 34 },
            color: quantityColor('acceleration', isDark),
            dash: QUANTITY_SEMANTICS.acceleration.dash,
            label: 'a = g',
            placer,
            labelSide: 'left'
        });
    }

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

/**
 * 伽利略斜面读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 *
 * 旧板书用 `clamp(frame.position.x, 0, L)` 当作「沿斜面位移 s」:
 *   - 引擎坐标里 x = s·cosθ, θ=30° 时只读到真值的 86.6%;
 *   - clamp 到 L 之后, 水平外推段 (默认时长 76%) 全部显示同一个数 → 小球冻结;
 *   - 对接斜面/水平面两段根本没有画。
 * 现在沿斜面位移由引擎位置在斜面方向上的**投影**得到 (引擎 y 向下为正,
 * 下滑方向 (cosθ, sinθ) → s = x·cosθ + y·sinθ), 并补齐三段装置。
 */
export interface GalileoInclineReadouts {
    mode: 'single' | 'docked' | 'horizontal' | 'all';
    thetaDeg: number;
    inclineLength: number;
    gravity: number;
    /** 沿斜面加速度 a = g·sinθ */
    acceleration: number;
    /** 斜面竖直落差 h = L·sinθ */
    heightDrop: number;
    /** 滑到底端时间 t_end = √(2L/a) */
    tEnd: number;
    /** 底端速度 v_end = √(2gh) */
    vEnd: number;
    /** 当前沿斜面位移 (m) */
    s: number;
    /** 当前沿斜面速度 (m/s) */
    v: number;
    source: 'engine' | 'fallback';
}

export function galileoInclineReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): GalileoInclineReadouts {
    const thetaDeg = params['angleDeg'] ?? 30;
    const inclineLength = params['inclineLength'] ?? 2;
    const gravity = params['gravity'] ?? G_ACCELERATION;
    const modeIdx = Math.round(params['mode'] ?? 3);
    const mode = (['single', 'docked', 'horizontal', 'all'] as const)[modeIdx] ?? 'all';
    const theta = (thetaDeg * Math.PI) / 180;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const acceleration = gravity * sinT;
    const heightDrop = inclineLength * sinT;
    const tEnd = acceleration > 0 ? Math.sqrt((2 * inclineLength) / acceleration) : Number.POSITIVE_INFINITY;
    const vEnd = Math.sqrt(2 * gravity * heightDrop);

    const frame = getFrame(result, currentTime);
    if (frame) {
        // 引擎 y 向下为正, 下滑方向 (cosθ, sinθ) → 沿斜面投影
        const s = frame.position.x * cosT + frame.position.y * sinT;
        const v = frame.velocity.x * cosT + frame.velocity.y * sinT;
        return {
            mode,
            thetaDeg,
            inclineLength,
            gravity,
            acceleration,
            heightDrop,
            tEnd,
            vEnd,
            s,
            v,
            source: 'engine'
        };
    }
    const s = Math.min(inclineLength, 0.5 * acceleration * currentTime * currentTime);
    return {
        mode,
        thetaDeg,
        inclineLength,
        gravity,
        acceleration,
        heightDrop,
        tEnd,
        vEnd,
        s,
        v: acceleration * currentTime,
        source: 'fallback'
    };
}

/**
 * 斜面运动读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 *
 * 沿斜面位移 s = x·cosθ − y·sinθ (引擎坐标 y 向上为正, 下滑方向 (cosθ, −sinθ)),
 * 不得再用笛卡尔 x 分量或写死的比例 (旧 2D 滑块被钉在斜面 45% 处)。
 */
export interface InclinedPlaneReadouts {
    thetaDeg: number;
    friction: number;
    mass: number;
    inclineLength: number;
    /** 沿斜面加速度 a = g(sinθ − μcosθ) */
    acceleration: number;
    /** 当前沿斜面位移 (m) */
    s: number;
    /** 当前沿斜面速度 (m/s) */
    v: number;
    /** 是否已滑到底端 */
    atBottom: boolean;
    source: 'engine' | 'fallback';
}

export function inclinePlaneReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): InclinedPlaneReadouts {
    const thetaDeg = params['theta'] ?? 30;
    const friction = params['mu'] ?? 0;
    const mass = params['m'] ?? 1;
    const inclineLength = params['inclineLength'] ?? 6;
    const theta = (thetaDeg * Math.PI) / 180;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const v0Up = params['v0'] ?? 0;
    const fallbackAccel =
        v0Up > 0 ? G_ACCELERATION * (sinT + friction * cosT) : G_ACCELERATION * (sinT - friction * cosT);

    const frame = getFrame(result, currentTime);
    if (frame) {
        const startY = inclineLength * sinT;
        const s = frame.position.x * cosT - (frame.position.y - startY) * sinT;
        const v = frame.velocity.x * cosT - frame.velocity.y * sinT;
        const acceleration = frame.acceleration
            ? frame.acceleration.x * cosT - frame.acceleration.y * sinT
            : fallbackAccel;
        return {
            thetaDeg,
            friction,
            mass,
            inclineLength,
            acceleration,
            s,
            v,
            atBottom: s >= inclineLength - 1e-6,
            source: 'engine'
        };
    }
    const sFallback =
        v0Up > 0
            ? Math.max(
                  0,
                  Math.min(
                      inclineLength,
                      inclineLength - v0Up * currentTime + 0.5 * fallbackAccel * currentTime * currentTime
                  )
              )
            : Math.min(inclineLength, 0.5 * fallbackAccel * currentTime * currentTime);
    return {
        thetaDeg,
        friction,
        mass,
        inclineLength,
        acceleration: fallbackAccel,
        s: sFallback,
        v: -v0Up + fallbackAccel * currentTime,
        atBottom: false,
        source: 'fallback'
    };
}

/**
 * 伽利略斜面理想实验板书 — 斜面 / 对接斜面 / 水平面外推 (#159 逐节审计)
 *
 * 旧实现的三个硬伤:
 *   1. 沿斜面位移用 `frame.position.x` (水平分量) 算 —— 引擎坐标里 x = s·cosθ,
 *      于是 s 永远读小 (θ=30° 时只有真值的 86.6%);
 *   2. `clamp(…, 0, length)` 把位移钳在斜面长度内, 水平外推段 (76% 的时长)
 *      全部显示成同一个值, 小球「冻结」;
 *   3. 只画一条斜面, 对接斜面与水平面两段外推**完全不画** —— 伽利略实验的
 *      三段推理链在 2D 上看不到。
 *
 * 现在整屏按引擎坐标 (x 向右, y 向下) 等比映射: 装置几何、轨迹、小球位置
 * 共用同一套换算, 三段装置按 mode 呈现。
 */
export function drawGalileoInclineScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const read = galileoInclineReadouts(params, simulationResult, currentTime);
    const angleDeg = read.thetaDeg;
    const L = read.inclineLength;
    const mode = read.mode;
    const theta = (angleDeg * Math.PI) / 180;
    const cosT = Math.cos(theta);
    const a = read.acceleration;
    const h = read.heightDrop; // 斜面竖直落差 (引擎坐标 y 向下为正)

    const traj = simulationResult?.trajectories?.[0] ?? [];
    const frame = getFrame(simulationResult, currentTime);

    const s = read.s;
    const v = read.v;
    const title = `伽利略理想斜面: a = g·sinθ = ${a.toFixed(2)} m/s²`;
    const rows = [
        { label: 't', value: `${currentTime.toFixed(3)} s` },
        { label: 's', value: `${s.toFixed(2)} m` },
        { label: 'v', value: `${v.toFixed(2)} m/s` },
        { label: 'a', value: `${a.toFixed(2)} m/s²` }
    ];
    const footer =
        `模式: ${mode}  θ=${angleDeg}°  L=${L.toFixed(1)}m  a=g·sinθ=${a.toFixed(2)}m/s²  ` +
        `h=L·sinθ=${h.toFixed(2)}m  t_end=√(2L/a)=${Math.sqrt((2 * L) / a).toFixed(3)}s`;
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;

    // —— 屏幕映射: 引擎坐标 (x 右, y 下) 等比缩放, 装置与轨迹同源 ——
    let minX = 0;
    let maxX = L * cosT;
    let minY = 0;
    let maxY = h;
    for (const p of traj) {
        minX = Math.min(minX, p.position.x);
        maxX = Math.max(maxX, p.position.x);
        minY = Math.min(minY, p.position.y);
        maxY = Math.max(maxY, p.position.y);
    }
    const marginX = bands ? 36 : 70;
    const marginTop = bands ? bands.top + 25 : 96;
    const marginBottom = bands ? height - bands.bottom + 35 : 120;
    const maxW = Math.max(80, width - marginX * 2);
    const maxH = Math.max(80, height - marginTop - marginBottom);
    const scale = Math.min(maxW / Math.max(0.2, maxX - minX), maxH / Math.max(0.2, maxY - minY));
    const originX = marginX - minX * scale;
    const originY = marginTop + (bands ? Math.max(0, (maxH - (maxY - minY) * scale) / 2) : 0) - minY * scale;
    const sx = (x: number) => originX + x * scale;
    const sy = (y: number) => originY + y * scale;

    if (!bands) drawTitle(ctx, title, width, isDark);

    // —— 装置: 左侧下滑斜面 ——
    const topPt = { x: sx(0), y: sy(0) };
    const valleyPt = { x: sx(L * cosT), y: sy(h) };
    ctx.strokeStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(valleyPt.x, valleyPt.y);
    ctx.stroke();

    // —— 装置: 右侧对接斜面 ('docked' 模式) ——
    if (mode === 'docked') {
        const dockTop = { x: sx(2 * L * cosT), y: sy(0) };
        ctx.strokeStyle = isDark ? '#34d399' : '#059669';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(valleyPt.x, valleyPt.y);
        ctx.lineTo(dockTop.x, dockTop.y);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#34d399' : '#059669';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('对接斜面', (valleyPt.x + dockTop.x) / 2, (valleyPt.y + dockTop.y) / 2 - 12);
    }

    // —— 装置: 谷底水平面 ('horizontal' / 'all' 模式) ——
    if (mode === 'horizontal' || mode === 'all') {
        const planeEnd = { x: sx(maxX), y: sy(h) };
        ctx.strokeStyle = isDark ? '#a78bfa' : '#7c3aed';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(valleyPt.x, valleyPt.y);
        ctx.lineTo(planeEnd.x, planeEnd.y);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#a78bfa' : '#7c3aed';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
            bands ? '水平面外推' : '水平面 (对接斜面放平的极限)',
            (valleyPt.x + planeEnd.x) / 2,
            valleyPt.y + 22
        );
    }

    // —— 等高参考虚线 (原起点高度) ——
    ctx.strokeStyle = isDark ? '#f59e0b' : '#d97706';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(sx(minX), topPt.y);
    ctx.lineTo(sx(maxX), topPt.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = isDark ? '#fbbf24' : '#b45309';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('等高参考线 (h = L·sinθ)', sx(minX) + 6, topPt.y - 8);

    // —— 轨迹 ——
    if (traj.length > 1) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        traj.forEach((p, i) => {
            const px = sx(p.position.x);
            const py = sy(p.position.y);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // —— 当前小球 (引擎位置) ——
    const cur = frame ? frame.position : { x: 0, y: 0 };
    const ballX = sx(cur.x);
    const ballY = sy(cur.y);
    const grad = ctx.createRadialGradient(ballX - 4, ballY - 5, 2, ballX, ballY, 12);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(0.5, '#f59e0b');
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ballX, ballY, 12, 0, Math.PI * 2);
    ctx.fill();

    // —— 标注 ——
    ctx.fillStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`θ=${angleDeg}°`, (topPt.x + valleyPt.x) / 2 - 18, (topPt.y + valleyPt.y) / 2 + 18);
    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.fillText(`L=${L.toFixed(1)}m`, (topPt.x + valleyPt.x) / 2 + 26, (topPt.y + valleyPt.y) / 2 + 4);

    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

/**
 * 斜面运动板书 — 斜面 + 滑块 (位置/轨迹全部来自引擎) (#159 逐节审计)
 *
 * 旧实现把 2D 斜面画成**静态装饰件**: 木质楔形背景里的滑块被写死在斜面
 * 45% 处 (`const t = 0.45`), 而真实物体又由通用轨迹通道按世界坐标绘制 ——
 * 同一个画面出现「两个滑块、两个坐标系」, 且装饰滑块永远不动。
 *
 * 现在改为整屏自定义渲染: 楔形背景、滑块、轨迹、角度标注共用**同一套**
 * 屏幕映射 (斜面长度 L 与倾角 θ 决定), 滑块位置读引擎轨迹。
 */
export function drawInclinedPlaneScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const read = inclinePlaneReadouts(params, simulationResult, currentTime);
    const thetaDeg = read.thetaDeg;
    const mu = read.friction;
    const m = read.mass;
    const L = read.inclineLength;
    const a = read.acceleration;
    const narrow = width < 460;
    const theta = (thetaDeg * Math.PI) / 180;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // —— 屏幕映射: 斜面长度 L 与倾角 θ 唯一决定楔形与滑块位置 ——
    const scale = Math.min(
        (width * 0.66) / Math.max(0.05, L * cosT),
        (narrow ? Math.max(35, height - 190) : height * 0.55) / Math.max(0.05, L * sinT)
    );
    const rampLen = L * scale;
    const bottomRight = { x: width * 0.84, y: narrow ? height - 72 : height * 0.8 };
    const bottomLeft = { x: bottomRight.x - rampLen * cosT, y: bottomRight.y };
    const topLeft = { x: bottomLeft.x, y: bottomRight.y - rampLen * sinT };
    /** 引擎沿斜面位移 s (m) → 屏幕点 */
    const screenOfS = (s: number) => ({
        x: topLeft.x + s * cosT * scale,
        y: topLeft.y + s * sinT * scale
    });

    drawTitle(ctx, narrow ? '斜面运动：沿斜面位移' : `斜面运动: 瞬时加速度 a = ${a.toFixed(2)} m/s²`, width, isDark);

    // —— 楔形 (木质斜面板) ——
    const tokens = getThemeTokens(isDark);
    ctx.fillStyle = tokens.canvasShadowSoft;
    ctx.beginPath();
    ctx.moveTo(topLeft.x + 5, topLeft.y + 5);
    ctx.lineTo(bottomLeft.x + 5, bottomLeft.y + 5);
    ctx.lineTo(bottomRight.x + 5, bottomRight.y + 5);
    ctx.closePath();
    ctx.fill();

    const wedgeW = bottomRight.x - bottomLeft.x;
    const wedgeH = bottomRight.y - topLeft.y;
    const woodTex = woodTexture(Math.max(64, wedgeW), Math.max(64, wedgeH), tokens.canvasWood, isDark);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(topLeft.x, topLeft.y);
    ctx.lineTo(bottomLeft.x, bottomLeft.y);
    ctx.lineTo(bottomRight.x, bottomRight.y);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(woodTex, bottomLeft.x, topLeft.y, wedgeW, wedgeH);
    ctx.restore();

    ctx.strokeStyle = tokens.canvasWedgeEdge;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(topLeft.x, topLeft.y);
    ctx.lineTo(bottomLeft.x, bottomLeft.y);
    ctx.lineTo(bottomRight.x, bottomRight.y);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = tokens.canvasWedgeHatch;
    ctx.lineWidth = 1;
    for (let i = 0; i < rampLen * sinT; i += 7) {
        ctx.beginPath();
        ctx.moveTo(bottomLeft.x - 8, topLeft.y + i);
        ctx.lineTo(bottomLeft.x, topLeft.y + i + 7);
        ctx.stroke();
    }

    // —— 引擎轨迹 (沿斜面) ——
    const startY = L * sinT;
    const alongOf = (p: { x: number; y: number }) => p.x * cosT - (p.y - startY) * sinT;
    const traj = simulationResult?.trajectories?.[0] ?? [];
    if (traj.length > 1) {
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        traj.forEach((p, i) => {
            const pt = screenOfS(alongOf(p.position));
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // —— 当前滑块 (读引擎) ——
    const s = read.s;
    const vAlong = read.v;
    const pos = screenOfS(s);
    const blockW = 38;
    const blockH = 24;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(theta);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    roundRectPath(ctx, -blockW / 2 + 3, -blockH + 3, blockW, blockH, 4);
    ctx.fill();
    const bGrad = ctx.createLinearGradient(-blockW / 2, -blockH, blockW / 2, 0);
    bGrad.addColorStop(0, '#60a5fa');
    bGrad.addColorStop(0.5, '#3b82f6');
    bGrad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = bGrad;
    roundRectPath(ctx, -blockW / 2, -blockH, blockW, blockH, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    roundRectPath(ctx, -blockW / 2 + 3, -blockH + 3, blockW - 6, blockH * 0.35, 3);
    ctx.fill();
    ctx.restore();

    // —— 角度标注 (底端) ——
    const arcR = 45;
    const startAngle = Math.PI;
    const slopeAngleFromBR = Math.atan2(topLeft.y - bottomRight.y, topLeft.x - bottomRight.x);
    const minorSweep = (((slopeAngleFromBR - startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const midAngle = startAngle + minorSweep / 2;
    ctx.fillStyle = tokens.canvasAngleFill;
    ctx.beginPath();
    ctx.moveTo(bottomRight.x, bottomRight.y);
    ctx.arc(bottomRight.x, bottomRight.y, arcR, startAngle, slopeAngleFromBR, false);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = tokens.canvasAngleStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(bottomRight.x, bottomRight.y, arcR, startAngle, slopeAngleFromBR, false);
    ctx.stroke();
    ctx.fillStyle = tokens.canvasAngleStroke;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
        `θ=${thetaDeg}°`,
        bottomRight.x + (arcR + 22) * Math.cos(midAngle),
        bottomRight.y + (arcR + 22) * Math.sin(midAngle)
    );
    ctx.textBaseline = 'alphabetic';

    // —— 斜面长度标注 ——
    ctx.fillStyle = tokens.readoutText;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
        `L = ${L.toFixed(1)} m`,
        (topLeft.x + bottomLeft.x) / 2 - sinT * 26,
        (topLeft.y + bottomLeft.y) / 2 + cosT * 26
    );
    ctx.fillText(`m=${m}kg`, pos.x + sinT * (blockH + 14), pos.y - cosT * (blockH + 14));

    drawHud(
        ctx,
        isDark,
        [
            { label: 't', value: `${currentTime.toFixed(2)} s` },
            { label: 's', value: `${s.toFixed(2)} m` },
            { label: 'v', value: `${vAlong.toFixed(2)} m/s` },
            { label: 'a', value: `${a.toFixed(2)} m/s²` }
        ],
        narrow ? { boxW: 146, boxY: 32, lineH: 13, font: '11px monospace' } : undefined
    );
    if (narrow) {
        drawInfoBar(ctx, width, height, `θ=${thetaDeg}°  μ=${mu}  m=${m}kg  L=${L.toFixed(1)}m`, isDark, {
            yOffset: 52,
            height: 22
        });
        drawInfoBar(
            ctx,
            width,
            height,
            `a=${a.toFixed(2)}m/s²  s=${s.toFixed(2)}m  v=${vAlong.toFixed(2)}m/s`,
            isDark,
            { yOffset: 28, height: 22 }
        );
    } else
        drawInfoBar(
            ctx,
            width,
            height,
            `θ=${thetaDeg}°  μ=${mu}  m=${m}kg  L=${L.toFixed(1)}m  a=${a.toFixed(2)}m/s²  ` +
                `s=${s.toFixed(2)}m  v=${vAlong.toFixed(2)}m/s`,
            isDark
        );
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawReactionTimeScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const targetDistance = params['distance'] ?? 0.2;
    const g = params['gravity'] ?? G_ACCELERATION;
    const frame = getFrame(simulationResult, currentTime);
    const distance = clamp(frame ? Math.abs(frame.position.y) : 0.5 * g * currentTime * currentTime, 0, targetDistance);
    const reaction = Math.sqrt((2 * targetDistance) / g);
    const title = '反应时间测量: t = sqrt(2h/g)';
    const rows = [
        { label: 'h', value: `${distance.toFixed(3)} m` },
        { label: 't', value: `${currentTime.toFixed(3)} s` },
        { label: 't_react', value: `${reaction.toFixed(3)} s` }
    ];
    const footer = `夹住距离 h=${targetDistance.toFixed(3)}m  反应时间 t=sqrt(2h/g)=${reaction.toFixed(3)}s`;
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;
    const rulerStart = bands ? bands.top + 16 : 60;
    const scale = bands
        ? Math.min(950, Math.max(20, bands.bottom - rulerStart - 90) / Math.max(0.1, 2 * targetDistance))
        : Math.min(950, (height - 130) / Math.max(0.05, targetDistance));
    const rulerTop = rulerStart + distance * scale;
    const rulerX = width * 0.5;
    const rulerH = bands ? Math.max(70, targetDistance * scale + 40) : Math.max(180, targetDistance * scale + 80);
    const handY = rulerStart + 25 + targetDistance * scale;

    if (!bands) drawTitle(ctx, title, width, isDark);
    ctx.fillStyle = isDark ? '#f8fafc' : '#fefce8';
    roundRectPath(ctx, rulerX - 18, rulerTop, 36, rulerH, 3);
    ctx.fill();
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, rulerX - 18, rulerTop, 36, rulerH, 3);
    ctx.stroke();
    ctx.fillStyle = '#ca8a04';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    for (let cm = 0; cm <= Math.ceil(targetDistance * 100); cm += 2) {
        const y = rulerTop + cm * 0.01 * scale;
        if (y > rulerTop + rulerH - 10) break;
        ctx.beginPath();
        ctx.moveTo(rulerX + 14, y);
        ctx.lineTo(rulerX + (cm % 10 === 0 ? 2 : 8), y);
        ctx.stroke();
        if (cm % 10 === 0) ctx.fillText(`${cm}cm`, rulerX + 22, y + 3);
    }

    ctx.fillStyle = isDark ? '#475569' : '#fed7aa';
    roundRectPath(ctx, rulerX - 95, handY - 18, 78, 36, 16);
    ctx.fill();
    ctx.fillStyle = isDark ? '#64748b' : '#fdba74';
    roundRectPath(ctx, rulerX + 17, handY - 18, 78, 36, 16);
    ctx.fill();
    ctx.strokeStyle = RED;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(rulerX - 80, handY);
    ctx.lineTo(rulerX + 80, handY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

export function drawTickerTimerScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, currentTime } = opts;
    const frequency = params['frequency'] ?? 50;
    const acceleration = params['acceleration'] ?? 1;
    const v0 = params['initialVelocity'] ?? 0;
    const period = 1 / frequency;
    const maxDots = Math.min(70, Math.floor((params['duration'] ?? 2) / period));
    const activeDots = Math.min(maxDots, Math.floor(currentTime / period));
    const title = '打点计时器: 相等时间间隔记录位置';
    const rows = [
        { label: 'T', value: `${period.toFixed(3)} s` },
        { label: 'a', value: `${acceleration.toFixed(2)} m/s²` },
        { label: 'n', value: `${activeDots}` }
    ];
    const footer = `f=${frequency}Hz  T=1/f=${period.toFixed(3)}s  相邻点间距增大表示加速`;
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;
    const groundY = bands ? bands.top + (bands.bottom - bands.top) * 0.62 : height * 0.62;
    const startX = 55;
    const finalT = maxDots * period;
    const maxS = Math.max(0, v0 * finalT + 0.5 * acceleration * finalT * finalT);
    const scale = bands ? Math.min(70, (width - 110) / Math.max(0.01, maxS)) : 70;

    if (!bands) drawTitle(ctx, title, width, isDark);
    drawGround(ctx, groundY, width, isDark);
    ctx.fillStyle = isDark ? '#f8fafc' : '#fff7ed';
    roundRectPath(ctx, 44, groundY - 12, width - 88, 24, 4);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#64748b' : '#cbd5e1';
    ctx.stroke();

    let lastX = startX;
    for (let i = 0; i <= maxDots; i++) {
        const t = i * period;
        const s = Math.max(0, v0 * t + 0.5 * acceleration * t * t);
        const x = startX + s * scale;
        if (x > width - 55) break;
        const active = i <= activeDots;
        ctx.fillStyle = active ? RED : isDark ? '#94a3b8' : '#64748b';
        ctx.beginPath();
        ctx.arc(x, groundY, active ? 3.4 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        if (active) lastX = x;
    }

    drawBlock(ctx, clamp(lastX + 35, 80, width - 80), groundY - 38, 58, 34, BLUE, isDark, '车');
    drawArrow(
        ctx,
        bands ? Math.min(width - 28, lastX + 58) : lastX + 58,
        groundY - 38,
        bands ? Math.min(width - 10, lastX + 120) : lastX + 120,
        groundY - 38,
        GREEN,
        'v'
    );
    if (bands) bands.draw();
    else {
        drawHud(ctx, isDark, rows);
        drawInfoBar(ctx, width, height, footer, isDark);
    }
}

export function drawCenterOfGravityScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params } = opts;
    const shape = Math.round(params['shapeType'] ?? 0);
    const cx = width * 0.52;
    const cy = height * 0.48;

    drawTitle(ctx, '悬挂法确定重心', width, isDark);
    ctx.strokeStyle = mutedColor(isDark);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.lineTo(cx, cy - 100);
    ctx.stroke();

    ctx.fillStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (shape === 1) {
        ctx.arc(cx, cy, 85, 0, Math.PI * 2);
    } else if (shape === 2) {
        ctx.moveTo(cx - 90, cy - 60);
        ctx.lineTo(cx + 80, cy - 80);
        ctx.lineTo(cx + 55, cy + 70);
        ctx.lineTo(cx - 65, cy + 82);
        ctx.closePath();
    } else {
        roundRectPath(ctx, cx - 90, cy - 65, 180, 130, 6);
    }
    ctx.fill();
    ctx.stroke();

    const hangPoints = [
        { x: cx - 52, y: cy - 64 },
        { x: cx + 66, y: cy - 36 }
    ];
    for (const p of hangPoints) {
        ctx.fillStyle = ORANGE;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = RED;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        const dx = cx - p.x;
        const dy = cy - p.y;
        const tEnd = (cy + 115 - p.y) / (dy || 1);
        const xEnd = p.x + tEnd * dx;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(xEnd, cy + 115);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('G 重心', cx + 12, cy + 4);
    drawInfoBar(ctx, width, height, '两次悬挂的铅垂线交点即为薄板重心', isDark);
}

/**
 * 碰撞读数 — **单一真源: 引擎双轨迹** (#159 逐节审计)
 *
 * 旧 2D 背景把两个方块**写死**在 `width×0.25` / `width×0.7`, 真实物体又由
 * 通用轨迹通道按世界坐标绘制 ⇒ 同一画面两套位置、两套物体。
 * 现在两个方块的位置、速度全部取自引擎的两条轨迹。
 */
export interface CollisionReadouts {
    m1: number;
    m2: number;
    /** 碰前初速度 (m/s) */
    v1: number;
    v2: number;
    /** 恢复系数 */
    e: number;
    /** 碰前总动量 (kg·m/s) */
    pBefore: number;
    /** 碰后总动量 (kg·m/s) */
    pAfter: number;
    /** 当前两球速度 (m/s) */
    v1Now: number;
    v2Now: number;
    /** 当前总动量 (kg·m/s) */
    pNow: number;
    /** 碰撞时刻 (s) */
    collisionTime: number;
    source: 'engine' | 'fallback';
}

export function collisionReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number,
    samples?: readonly [TrajectoryPoint, TrajectoryPoint] | null
): CollisionReadouts {
    const m1 = params['m1'] ?? 1;
    const m2 = params['m2'] ?? 1;
    const v1 = params['v1'] ?? 5;
    const v2 = params['v2'] ?? 0;
    const e = params['e'] ?? 1;
    const f1 = samples?.[0] ?? getFrame(result, currentTime, 0);
    const f2 = samples?.[1] ?? getFrame(result, currentTime, 1);
    const v1Now = f1 ? f1.velocity.x : v1;
    const v2Now = f2 ? f2.velocity.x : v2;
    const pBefore = m1 * v1 + m2 * v2;
    // 碰后: 弹性碰撞解 (e = 1) 或一般恢复系数解
    const denom = m1 + m2;
    const v1After = (m1 * v1 + m2 * v2 - m2 * e * (v1 - v2)) / denom;
    const v2After = (m2 * v2 + m1 * v1 + m1 * e * (v1 - v2)) / denom;
    const mv = result?.diagnostics?.maxValues;
    const collisionTime = mv ? (mv['collisionTime'] ?? 0) : 0;
    return {
        m1,
        m2,
        v1,
        v2,
        e,
        pBefore,
        pAfter: m1 * v1After + m2 * v2After,
        v1Now,
        v2Now,
        pNow: m1 * v1Now + m2 * v2Now,
        collisionTime,
        source: f1 && f2 ? 'engine' : 'fallback'
    };
}

/**
 * 碰撞板书 — 导轨 + 两个方块 (引擎位置) + 速度矢量 + 动量守恒读数
 */
export function drawCollisionScene(
    opts: MechanicsSceneOptions & { collisionSamples?: readonly [TrajectoryPoint, TrajectoryPoint] | null }
): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const read = collisionReadouts(params, simulationResult, currentTime, opts.collisionSamples);
    const tokens = getThemeTokens(isDark);

    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '一维碰撞：动量守恒',
        subtitle: `m₁ = ${read.m1} kg · m₂ = ${read.m2} kg · 恢复系数 e = ${read.e}`,
        readouts: [
            { label: 't', value: `${currentTime.toFixed(3)} s` },
            { label: 'v₁', value: `${read.v1Now.toFixed(2)} m/s`, color: '#3b82f6' },
            { label: 'v₂', value: `${read.v2Now.toFixed(2)} m/s`, color: '#ef4444' },
            { label: 'P', value: `${read.pNow.toFixed(2)} kg·m/s` }
        ],
        legend: [
            { label: '物体 1', color: '#3b82f6', style: 'swatch' },
            { label: '物体 2', color: '#ef4444', style: 'swatch' },
            { label: '速度', color: quantityColor('velocity', isDark), style: 'solid' },
            { label: '碰撞时刻', color: '#f59e0b', style: 'dashed' }
        ],
        formula: 'm₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′    e = (v₂′ − v₁′)/(v₁ − v₂)',
        conclusion:
            `碰前总动量 P = ${read.pBefore.toFixed(2)} kg·m/s，碰后 P = ${read.pAfter.toFixed(2)} kg·m/s，` +
            `当前 P = ${read.pNow.toFixed(2)} kg·m/s；碰撞前后总动量守恒。`
    });
    board.drawChrome();

    const plot = board.plot;
    const traj1 = simulationResult?.trajectories?.[0] ?? [];
    const traj2 = simulationResult?.trajectories?.[1] ?? [];
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    for (const t of [traj1, traj2]) {
        for (const p of t) {
            minX = Math.min(minX, p.position.x);
            maxX = Math.max(maxX, p.position.x);
        }
    }
    if (!Number.isFinite(minX)) {
        minX = -2;
        maxX = 13;
    }
    const padX = 34;
    const trackY = plot.y + plot.h * 0.76;
    const scale = (plot.w - padX * 2) / Math.max(0.5, maxX - minX);
    const sx = (x: number) => plot.x + padX + (x - minX) * scale;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 导轨
    ctx.strokeStyle = board.colors.muted;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(plot.x + 8, trackY);
    ctx.lineTo(plot.x + plot.w - 8, trackY);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = board.colors.border;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 24; i += 1) {
        const px = plot.x + 8 + ((plot.w - 16) * i) / 24;
        ctx.beginPath();
        ctx.moveTo(px, trackY + 3);
        ctx.lineTo(px - 5, trackY + 10);
        ctx.stroke();
    }

    const f1 = opts.collisionSamples?.[0] ?? getFrame(simulationResult, currentTime, 0);
    const f2 = opts.collisionSamples?.[1] ?? getFrame(simulationResult, currentTime, 1);
    const blockW = width < 560 ? 28 : 44;
    const blockH = width < 560 ? 24 : 34;
    const drawBox = (x: number, color: string, label: string) => {
        const bx = sx(x) - blockW / 2;
        const by = trackY - blockH;
        ctx.fillStyle = tokens.canvasShadowStrong;
        roundRectPath(ctx, bx + 3, by + 3, blockW, blockH, 4);
        ctx.fill();
        ctx.fillStyle = color;
        roundRectPath(ctx, bx, by, blockW, blockH, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        roundRectPath(ctx, bx + 3, by + 3, blockW - 6, blockH * 0.3, 3);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${width < 560 ? 9 : 12}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(width < 560 ? label.split('=')[0]! : label, bx + blockW / 2, by + blockH / 2);
        ctx.textBaseline = 'alphabetic';
    };
    if (f1) drawBox(f1.position.x, '#3b82f6', `m₁=${read.m1}kg`);
    if (f2) drawBox(f2.position.x, '#ef4444', `m₂=${read.m2}kg`);

    // 碰撞时刻参考线（引擎位置）
    if (read.collisionTime > 0) {
        const c1 = getFrame(simulationResult, read.collisionTime, 0);
        const c2 = getFrame(simulationResult, read.collisionTime, 1);
        if (c1 && c2) {
            const cx = sx((c1.position.x + c2.position.x) / 2);
            drawReferenceLine(ctx, {
                from: { x: cx, y: trackY + 8 },
                to: { x: cx, y: plot.y + 8 },
                color: '#f59e0b',
                placer,
                label: plot.w < 420 ? '' : `碰撞 t = ${read.collisionTime.toFixed(3)} s`,
                labelSide: 'above'
            });
            drawKeyMoment(ctx, { at: { x: cx, y: trackY + 8 }, color: '#f59e0b', label: '', radius: 3.5 });
        }
    }

    // 动量重分布条：碰前 / 碰后各自的 P₁、P₂，总长度守恒
    const lastT = Math.max(traj1.at(-1)?.t ?? 0, traj2.at(-1)?.t ?? 0);
    const dt = Math.max(1e-3, (traj1[1]?.t ?? 0.01) - (traj1[0]?.t ?? 0));
    const afterT = Math.min(lastT, read.collisionTime + dt);
    const af1 = getFrame(simulationResult, afterT, 0);
    const af2 = getFrame(simulationResult, afterT, 1);
    if (read.collisionTime > 0 && af1 && af2 && plot.h > 180) {
        const p1b = read.m1 * read.v1;
        const p2b = read.m2 * read.v2;
        const p1a = read.m1 * af1.velocity.x;
        const p2a = read.m2 * af2.velocity.x;
        const pMax = Math.max(Math.abs(p1b), Math.abs(p2b), Math.abs(p1a), Math.abs(p2a), 1e-6);
        const zeroX = plot.x + plot.w * 0.44;
        const barMax = plot.w * 0.32;
        const rowH = 17;
        const rows: Array<{ title: string; p1: number; p2: number; y: number }> = [
            { title: '碰前', p1: p1b, p2: p2b, y: plot.y + 14 },
            { title: '碰后', p1: p1a, p2: p2a, y: plot.y + 14 + rowH * 2 + 16 }
        ];
        rows.forEach(row => {
            ctx.save();
            ctx.font = '11px sans-serif';
            ctx.fillStyle = board.colors.muted;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(row.title, zeroX - 8, row.y + rowH * 0.5);
            ctx.strokeStyle = board.colors.border;
            ctx.beginPath();
            ctx.moveTo(zeroX, row.y - 2);
            ctx.lineTo(zeroX, row.y + rowH * 2 + 2);
            ctx.stroke();
            const seg = (p: number, y: number, color: string, label: string) => {
                const w = (Math.abs(p) / pMax) * barMax;
                const x = p >= 0 ? zeroX : zeroX - w;
                ctx.fillStyle = color;
                roundRectPath(ctx, x, y, Math.max(1.5, w), rowH - 3, 3);
                ctx.fill();
                const text = `${label} = ${p.toFixed(2)}`;
                const textW = ctx.measureText(text).width;
                const plotRight = plot.x + plot.w - 2;
                let align: CanvasTextAlign = p >= 0 ? 'left' : 'right';
                let tx = p >= 0 ? x + Math.max(1.5, w) + 4 : x - 4;
                if (align === 'left' && tx + textW > plotRight) {
                    align = 'right';
                    tx = plotRight;
                } else if (align === 'right' && tx - textW < plot.x) {
                    align = 'left';
                    tx = plot.x;
                }
                ctx.fillStyle = board.colors.text;
                ctx.textAlign = align;
                ctx.fillText(text, tx, y + (rowH - 3) / 2);
            };
            seg(row.p1, row.y, '#3b82f6', 'P₁');
            seg(row.p2, row.y + rowH, '#ef4444', 'P₂');
            ctx.restore();
        });
        ctx.save();
        ctx.font = '10px sans-serif';
        ctx.fillStyle = board.colors.muted;
        ctx.textAlign = 'left';
        ctx.fillText('横条长度 ∝ 动量，碰前 / 碰后总长相等', plot.x + 2, plot.y + plot.h - 6);
        ctx.restore();
    }

    // 速度矢量
    const velScale = 18;
    const arrow = (x: number, v: number, color: string, label: string, row: number) => {
        const len = v * velScale;
        if (Math.abs(len) < 1) return;
        const y = trackY - blockH - 20 - row * 24;
        drawVector(ctx, {
            from: { x: sx(x), y },
            to: { x: clamp(sx(x) + len, plot.x + 4, plot.x + plot.w - 4), y },
            color,
            label: `${label} = ${v.toFixed(2)} m/s`,
            placer,
            labelSide: 'above',
            width: 2.2
        });
    };
    if (f1) arrow(f1.position.x, read.v1Now, '#3b82f6', 'v₁', 0);
    if (f2) arrow(f2.position.x, read.v2Now, '#ef4444', 'v₂', 1);

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

/**
 * 弹簧振子读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 */
export interface SpringReadouts {
    m: number;
    k: number;
    /** 振幅 (m) */
    amplitude: number;
    /** 角频率 ω (rad/s) */
    omega: number;
    /** 周期 T (s) */
    period: number;
    /** 弹簧原长 (m) */
    naturalLength: number;
    /** 当前相对平衡位置的位移 (m) */
    x: number;
    /** 当前速度 (m/s) */
    v: number;
    /** 当前机械能 (J) */
    energy: number;
    source: 'engine' | 'fallback';
}

export function springReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): SpringReadouts {
    const m = params['m'] ?? 1;
    const k = params['k'] ?? 10;
    const amplitude = params['A'] ?? 0.5;
    const omega = Math.sqrt(k / Math.max(0.01, m));
    const period = (2 * Math.PI) / omega;
    // 场景给弹簧留出原长, 保证振子不会穿过固定端 (见 spring.ts buildProblem)
    const naturalLength = amplitude + 0.25;
    const frame = getFrame(result, currentTime);
    if (frame) {
        const x = frame.position.x - naturalLength;
        return {
            m,
            k,
            amplitude,
            omega,
            period,
            naturalLength,
            x,
            v: frame.velocity.x,
            energy: (frame.kineticEnergy ?? 0) + (frame.potentialEnergy ?? 0),
            source: 'engine'
        };
    }
    return {
        m,
        k,
        amplitude,
        omega,
        period,
        naturalLength,
        x: amplitude * Math.cos(omega * currentTime),
        v: -amplitude * omega * Math.sin(omega * currentTime),
        energy: 0.5 * k * amplitude * amplitude,
        source: 'fallback'
    };
}

/**
 * 弹簧振子板书 — 墙面 + 真实螺旋弹簧 + 物块 (引擎位置) + 平衡位置与振幅标线
 *
 * 旧 2D 把物块画在 `eqX + clamp(A×200)` —— 即**永远停在最大振幅处**,
 * 弹簧完全不伸缩, 与真实轨迹通道的物块构成两个物体。
 */
export function drawSpringScene(opts: MechanicsSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;
    const read = springReadouts(params, simulationResult, currentTime);
    const tokens = getThemeTokens(isDark);
    const frame = getFrame(simulationResult, currentTime);
    const vColor = quantityColor('velocity', isDark);

    const board = createBoardLayout(ctx, width, height, isDark, {
        title: '弹簧振子：简谐运动',
        subtitle: `k = ${read.k} N/m · m = ${read.m} kg · A = ${read.amplitude.toFixed(2)} m`,
        readouts: [
            { label: 't', value: `${currentTime.toFixed(3)} s` },
            { label: 'x', value: `${read.x.toFixed(3)} m`, color: '#38bdf8' },
            { label: 'v', value: `${read.v.toFixed(3)} m/s`, color: vColor },
            { label: 'T', value: `${read.period.toFixed(3)} s` }
        ],
        legend: [
            { label: '平衡位置 O', color: '#eab308', style: 'dashed' },
            { label: '振幅 +A / −A', color: '#38bdf8', style: 'dashed' },
            { label: '速度 v', color: vColor, style: 'solid' },
            { label: '回复力 F = −kx', color: quantityColor('force', isDark), style: 'dashdot' }
        ],
        formula: 'x = A·cos(ωt)    ω = √(k/m)    T = 2π/ω    E = ½kA²',
        conclusion: `平衡位置处速率最大、回复力为零；±A 处速度为零、回复力最大。当前机械能 E = ${read.energy.toFixed(3)} J。`
    });
    board.drawChrome();

    const plot = board.plot;
    const wallX = plot.x + 8;
    const trackY = plot.y + plot.h * 0.52;
    const trackBottom = plot.y + plot.h - 12;
    const blockW = width < 560 ? 36 : 46;
    const blockH = width < 560 ? 28 : 34;
    const maxSpringM = Math.max(read.naturalLength + read.amplitude, 0.5) * 1.12;
    const usableW = plot.w - 30 - blockW - 16;
    const pixelsPerMeter = usableW / maxSpringM;
    const sx = (x: number) => wallX + 14 + x * pixelsPerMeter;

    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 墙面与底座
    ctx.fillStyle = isDark ? '#475569' : '#94a3b8';
    ctx.fillRect(wallX, plot.y + 8, 12, trackBottom - plot.y - 8);
    ctx.strokeStyle = board.colors.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wallX + 12, plot.y + 8);
    ctx.lineTo(wallX + 12, trackBottom);
    ctx.stroke();
    ctx.strokeStyle = board.colors.muted;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(plot.x + 4, trackY + blockH / 2 + 6);
    ctx.lineTo(plot.x + plot.w - 4, trackY + blockH / 2 + 6);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // 平衡位置与振幅参考线
    const eqX = sx(read.naturalLength);
    drawReferenceLine(ctx, {
        from: { x: eqX, y: plot.y + 14 },
        to: { x: eqX, y: trackY + blockH },
        color: '#eab308',
        placer,
        label: '平衡位置 O',
        labelSide: 'above'
    });
    drawReferenceLine(ctx, {
        from: { x: sx(read.naturalLength + read.amplitude), y: plot.y + 30 },
        to: { x: sx(read.naturalLength + read.amplitude), y: trackY + blockH },
        color: '#38bdf8',
        placer,
        label: '+A',
        labelSide: 'right'
    });
    drawReferenceLine(ctx, {
        from: { x: sx(read.naturalLength - read.amplitude), y: plot.y + 30 },
        to: { x: sx(read.naturalLength - read.amplitude), y: trackY + blockH },
        color: '#38bdf8',
        placer,
        label: `−A`,
        labelSide: 'left'
    });

    // 螺旋弹簧
    const blockCenter = sx(read.naturalLength + read.x);
    const springEnd = blockCenter - blockW / 2;
    const springLen = Math.max(6, springEnd - wallX - 12);
    const coils = 15;
    const amplitudePx = Math.min(8, blockH * 0.22);
    ctx.strokeStyle = isDark ? '#67e8f9' : '#0891b2';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(wallX + 12, trackY);
    for (let i = 0; i <= coils; i += 1) {
        const px = wallX + 12 + (springLen * i) / coils;
        const py = trackY + (i === 0 || i === coils ? 0 : i % 2 === 0 ? -amplitudePx : amplitudePx);
        ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.lineJoin = 'miter';

    // 物块
    const bx = blockCenter - blockW / 2;
    const by = trackY - blockH / 2;
    ctx.fillStyle = tokens.canvasShadowStrong;
    roundRectPath(ctx, bx + 3, by + 3, blockW, blockH, 4);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    roundRectPath(ctx, bx, by, blockW, blockH, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRectPath(ctx, bx + 3, by + 3, blockW - 6, blockH * 0.3, 3);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${width < 560 ? 10 : 12}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`m=${read.m}kg`, blockCenter, trackY);
    ctx.textBaseline = 'alphabetic';

    // 速度与回复力
    const vLen = Math.max(-46, Math.min(46, read.v * 26));
    if (Math.abs(vLen) > 2) {
        drawVector(ctx, {
            from: { x: blockCenter, y: trackY - blockH / 2 - 12 },
            to: { x: blockCenter + vLen, y: trackY - blockH / 2 - 12 },
            color: vColor,
            label: 'v',
            placer,
            labelSide: read.v >= 0 ? 'right' : 'left'
        });
    }
    const forceLen = Math.max(-36, Math.min(36, -read.x * 40));
    if (Math.abs(forceLen) > 3) {
        drawVector(ctx, {
            from: { x: blockCenter, y: trackY + blockH / 2 + 12 },
            to: { x: blockCenter + forceLen, y: trackY + blockH / 2 + 12 },
            color: quantityColor('force', isDark),
            dash: QUANTITY_SEMANTICS.force.dash,
            label: 'F = −kx',
            placer,
            labelSide: forceLen >= 0 ? 'right' : 'left'
        });
    }

    // 能量条（动能 / 弹性势能，取引擎帧能量）
    const KE = frame?.kineticEnergy ?? 0.5 * read.m * read.v * read.v;
    const PE = frame?.potentialEnergy ?? 0.5 * read.k * read.x * read.x;
    const totalE = Math.max(1e-9, KE + PE);
    if (plot.w >= 420) {
        const barW = 14;
        const barX = plot.x + plot.w - 22;
        const barH = Math.min(plot.h * 0.6, 150);
        const barTop = plot.y + 10;
        ctx.fillStyle = isDark ? 'rgba(100,116,139,0.25)' : 'rgba(203,213,225,0.5)';
        roundRectPath(ctx, barX, barTop, barW, barH, 4);
        ctx.fill();
        const peH = (PE / totalE) * barH;
        const keH = (KE / totalE) * barH;
        ctx.fillStyle = '#ef4444';
        roundRectPath(ctx, barX, barTop + barH - peH, barW, peH, 4);
        ctx.fill();
        ctx.fillStyle = '#22c55e';
        roundRectPath(ctx, barX, barTop + barH - peH - keH, barW, keH, 4);
        ctx.fill();
        ctx.save();
        ctx.font = '10px sans-serif';
        ctx.fillStyle = '#22c55e';
        ctx.textAlign = 'right';
        ctx.fillText('Ek', barX - 4, barTop + 8);
        ctx.fillStyle = '#ef4444';
        ctx.fillText('Ep', barX - 4, barTop + barH);
        ctx.restore();
    }

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}
