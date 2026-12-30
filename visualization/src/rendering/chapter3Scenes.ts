import { createBoardReadoutBands } from './boardReadoutBands';
/**
 * 必修一 第三章「相互作用——力」场景渲染模块
 *
 * 包含 4 个可视化场景：
 *   1. drawHookeLawScene         — 胡克定律 F=kx (竖直弹簧+钩码)
 *   2. drawSlidingFrictionScene  — 滑动摩擦力 f=μN (水平面+物块)
 *   3. drawForceCompositionScene — 力的合成平行四边形定则
 *   4. drawNewtonThirdLawScene   — 牛顿第三定律 (作用力与反作用力)
 *
 * 设计原则：
 *   - 纯函数 + 屏幕坐标，零依赖 React/Zustand/CoordinateTransformer
 *   - 每个场景函数负责完整渲染（背景 + 动态元素 + HUD）
 *   - 共享工具函数（drawArrow / roundRectPath）在本文件内复用
 *   - 与 SimulationCanvas 中已有的 drawCollisionScene / drawSpringScene 风格一致
 */

import type { SimulationResult } from 'physics-core';
import { G_ACCELERATION } from './constants';
import { roundRectPath, getFrame, drawEmptyState, drawHud, drawInfoBar, draw3DBlock } from './renderingUtils';

// ========== 共享类型 ==========

export interface Chapter3SceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

// ========== 共享工具函数 ==========

/**
 * 绘制带渐变和箭头的力向量。
 * 可复用：所有需要展示力向量的第三章场景共用此函数。
 */
function drawForceArrow(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    label?: string,
    labelOffset?: { dx: number; dy: number }
): void {
    const dx = x2 - x1,
        dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 3) return;
    ctx.save();
    const angle = Math.atan2(dy, dx);
    const headLen = Math.min(14, len * 0.3);

    // 渐变线身
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, color + '66');
    grad.addColorStop(1, color);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - headLen * 0.6 * Math.cos(angle), y2 - headLen * 0.6 * Math.sin(angle));
    ctx.stroke();

    // 箭头头部
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - 0.38), y2 - headLen * Math.sin(angle - 0.38));
    ctx.lineTo(x2 - headLen * 0.45 * Math.cos(angle), y2 - headLen * 0.45 * Math.sin(angle));
    ctx.lineTo(x2 - headLen * Math.cos(angle + 0.38), y2 - headLen * Math.sin(angle + 0.38));
    ctx.closePath();
    ctx.fill();

    // 标签
    if (label) {
        const off = labelOffset ?? { dx: 8, dy: -4 };
        ctx.fillStyle = color;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x2 + off.dx, y2 + off.dy);
    }
    ctx.restore();
}

// =====================================================================
// 场景 1: 胡克定律 F=kx (竖直弹簧 + 钩码)
// =====================================================================

/**
 * 绘制胡克定律场景：天花板 + 竖直弹簧 + 钩码 + 刻度尺 + 力向量。
 *
 * 物理关系：
 *   平衡时：mg = kx  →  x = mg/k
 *   弹簧弹力：F = kx (方向向上)
 *   重力：G = mg (方向向下)
 *
 * 单一真源 (#159 逐节审计·问题一/问题二):
 *   - 伸长量 x(t) 由**引擎位置**导出 (锚点 (0,0), 轴向 (0,−1), 原长 L0=0.1 m
 *     → x = −pos.y − L0), 不再由渲染层自算。
 *   - 平衡伸长量 x_eq 读引擎 `maxValues.equilibriumDisplacement` (= mg/k)。
 *   - 刻度尺量程随 x_eq 自适应, 像素/米比例与画出的弹簧形变**同源**:
 *     旧实现固定 120 px/m, 又对伸长量取 `Math.max(20, …)` —— 9.8 cm 的形变
 *     只有 11.76 px 被钳到 20 px, 钩码**永远不动**; 刻度尺却标到 1.667 m。
 */
export function drawHookeLawScene(opts: Chapter3SceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const k = params['k'] ?? 20;
    const massPerWeight_g = params['massPerWeight'] ?? 50;
    const weightCount = Math.max(1, params['weightCount'] ?? 4);
    const g = params['g'] ?? G_ACCELERATION;
    const m = (massPerWeight_g / 1000) * weightCount;
    const weight = m * g;

    /** 引擎弹簧原长 (m) —— 与场景 buildProblem 保持一致 */
    const naturalLength = 0.1;

    // 平衡伸长量: 单一真源 = 引擎 maxValues.equilibriumDisplacement (= mg/k)
    const mv = simulationResult?.diagnostics?.maxValues;
    const engineEq = mv ? mv['equilibriumDisplacement'] : undefined;
    const xEq = typeof engineEq === 'number' ? engineEq : k > 0 ? weight / k : 0;

    // 当前帧伸长量: 由引擎位置导出 (锚点 (0,0), 轴向 (0,−1))
    const frame = getFrame(simulationResult, currentTime);
    const currentX = frame ? Math.max(0, -frame.position.y - naturalLength) : xEq;

    const gravityN = weight;
    const springForceN = k * currentX;
    const title = '胡克定律: F = kx';
    const rows = [
        { label: 't', value: `${currentTime.toFixed(3)} s` },
        { label: 'x', value: `${currentX.toFixed(3)} m` },
        { label: 'F', value: `${springForceN.toFixed(3)} N` }
    ];
    const footer =
        `k=${k}N/m  m=${m.toFixed(2)}kg  x=${currentX.toFixed(3)}m  F=kx=${springForceN.toFixed(2)}N  G=mg=${gravityN.toFixed(2)}N  ` +
        `x_eq=mg/k=${xEq.toFixed(3)}m`;
    const bands = width < 520 ? createBoardReadoutBands(ctx, width, height, isDark, { title, rows, footer }) : null;

    // 布局: 刻度尺量程与像素比例同源, 覆盖 0 ~ 2.2·x_eq (最大过冲 ≈ 2·x_eq)
    const ceilingY = bands ? bands.top + 20 : 56;
    const springX = width * 0.52;
    const rulerPx = bands ? Math.max(100, bands.bottom - ceilingY - 72) : Math.max(140, Math.min(280, height * 0.42));
    const rangeM = Math.max(0.3, xEq * 2.2);
    const pixelsPerMeter = rulerPx / rangeM;
    const extensionPx = Math.min(rulerPx, currentX * pixelsPerMeter);
    const blockY = ceilingY + extensionPx;
    const blockW = 50,
        blockH = 36;

    // --- 天花板 ---
    const ceilGrad = ctx.createLinearGradient(0, ceilingY - 14, 0, ceilingY);
    ceilGrad.addColorStop(0, isDark ? '#334155' : '#94a3b8');
    ceilGrad.addColorStop(1, isDark ? '#475569' : '#cbd5e1');
    ctx.fillStyle = ceilGrad;
    ctx.fillRect(springX - 60, ceilingY - 14, 120, 14);
    // 天花板斜线纹理
    ctx.strokeStyle = isDark ? 'rgba(100,116,139,0.25)' : 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    for (let i = -50; i < 70; i += 6) {
        ctx.beginPath();
        ctx.moveTo(springX + i, ceilingY - 14);
        ctx.lineTo(springX + i + 8, ceilingY - 4);
        ctx.stroke();
    }

    // --- 竖直弹簧 ---
    const coils = 14;
    const coilSpacing = extensionPx / coils;
    const amplitude = Math.max(6, Math.min(14, 10 * (extensionPx / 200)));
    // 弹簧外发光
    ctx.strokeStyle = isDark ? 'rgba(34,211,238,0.15)' : 'rgba(8,145,178,0.12)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(springX, ceilingY);
    for (let i = 0; i <= coils; i++) {
        const py = ceilingY + coilSpacing * i;
        const px = springX + (i === 0 || i === coils ? 0 : i % 2 === 0 ? -amplitude : amplitude);
        ctx.lineTo(px, py);
    }
    ctx.stroke();
    // 弹簧主体
    const springGrad = ctx.createLinearGradient(springX - amplitude, 0, springX + amplitude, 0);
    springGrad.addColorStop(0, isDark ? '#67e8f9' : '#06b6d4');
    springGrad.addColorStop(0.5, isDark ? '#22d3ee' : '#0891b2');
    springGrad.addColorStop(1, isDark ? '#06b6d4' : '#0e7490');
    ctx.strokeStyle = springGrad;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(springX, ceilingY);
    for (let i = 0; i <= coils; i++) {
        const py = ceilingY + coilSpacing * i;
        const px = springX + (i === 0 || i === coils ? 0 : i % 2 === 0 ? -amplitude : amplitude);
        ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.lineJoin = 'miter';

    // --- 钩码 (3D 方块) ---
    draw3DBlock(ctx, springX, blockY + blockH / 2, blockW, blockH, '#3b82f6', isDark, `${m.toFixed(2)}kg`);

    // --- 刻度尺 (竖直，在弹簧左侧) ---
    // 标尺 X 钳制在左界内，窄画布不再越出画布左侧
    const rulerX = bands ? Math.max(84, springX - 90) : Math.max(20, springX - 90);
    ctx.strokeStyle = isDark ? '#94a3b8' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rulerX, ceilingY);
    ctx.lineTo(rulerX, ceilingY + rulerPx);
    ctx.stroke();
    // 刻度: 步长随量程选取, 保证至少 4 格
    const tickStep = rangeM > 0.6 ? 0.1 : 0.05;
    const majorCount = Math.ceil(rangeM / tickStep);
    ctx.font = '10px monospace';
    ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
    for (let i = 0; i <= majorCount; i++) {
        const ty = ceilingY + i * tickStep * pixelsPerMeter;
        if (ty > ceilingY + rulerPx + 0.5) break;
        ctx.strokeStyle = isDark ? '#94a3b8' : '#475569';
        ctx.beginPath();
        ctx.moveTo(rulerX, ty);
        ctx.lineTo(rulerX + 8, ty);
        ctx.stroke();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${(i * tickStep).toFixed(2)}m`, rulerX - 4, ty);
    }
    // 标记平衡位置 x_eq
    const eqY = ceilingY + xEq * pixelsPerMeter;
    if (eqY <= ceilingY + rulerPx) {
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(rulerX - 4, eqY);
        ctx.lineTo(springX + 30, eqY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#22c55e';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`x_eq=${(xEq * 100).toFixed(1)}cm`, rulerX - 6, bands ? eqY - 10 : eqY);
    }
    // 尺标签 (放在尺子下端, 避免与刻度数字重叠)
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('伸长量 x', rulerX - 14, ceilingY + rulerPx + 16);

    // --- 力向量 ---
    // 同一力比例，窄屏为上下箭头共同保留可见范围。
    const forceScale = bands
        ? Math.min(
              30,
              Math.max(12, bands.bottom - blockY - blockH - 12) / Math.max(gravityN, 0.001),
              Math.max(12, blockY - bands.top - 8) / Math.max(springForceN, 0.001)
          )
        : 30;
    // 重力 (向下，红色)
    drawForceArrow(ctx, springX, blockY + blockH, springX, blockY + blockH + gravityN * forceScale, '#ef4444', 'G=mg', {
        dx: 8,
        dy: 0
    });
    // 弹簧弹力 (向上，绿色)
    drawForceArrow(ctx, springX, blockY, springX, blockY - springForceN * forceScale, '#22c55e', 'F=kx', {
        dx: 8,
        dy: 0
    });

    if (bands) bands.draw();
    else {
        drawInfoBar(ctx, width, height, footer, isDark, { height: 22, yOffset: 34 });
        drawHud(ctx, isDark, rows);
    }
    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// =====================================================================
// 场景 2: 滑动摩擦力 f=μN (水平面 + 物块)
// =====================================================================

/**
 * 绘制滑动摩擦力场景：水平面 + 物块 + 受力分析。
 *
 * 物理关系：
 *   正压力：N = mg (水平面)
 *   滑动摩擦力：f = μN = μmg (方向与运动方向相反)
 *   匀速条件：F_pull = f
 *   加速条件：F_pull > f, a = (F_pull - f) / m
 */
export function drawSlidingFrictionScene(opts: Chapter3SceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const mu = params['mu'] ?? 0.3;
    const mass = params['mass'] ?? 1;
    const v0 = params['v0'] ?? 0.5;
    const uniformMotion = (params['uniformMotion'] ?? 1) === 1;
    const g = params['g'] ?? G_ACCELERATION;

    const N = mass * g;
    const f = mu * N;
    const F_pull = uniformMotion ? f : f * 1.5;
    const a = uniformMotion ? 0 : (F_pull - f) / mass;

    // 布局
    const groundY = height * 0.65;
    const startX = 80;
    const pixelsPerMeter = 80;

    // --- 地面 (带斜线纹理) ---
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();
    // 地面斜线
    ctx.strokeStyle = isDark ? 'rgba(100,116,139,0.3)' : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, groundY);
        ctx.lineTo(x - 10, groundY + 10);
        ctx.stroke();
    }

    // --- 刻度尺 (水平，在地面上方) ---
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.3)' : 'rgba(100,116,139,0.2)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= (width - startX) / (0.5 * pixelsPerMeter); i++) {
        const mx = startX + i * 0.5 * pixelsPerMeter;
        if (mx > width - 20) break;
        ctx.beginPath();
        ctx.moveTo(mx, groundY);
        ctx.lineTo(mx, groundY + 5);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#64748b' : '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${(i * 0.5).toFixed(1)}`, mx, groundY + 8);
    }
    ctx.fillStyle = isDark ? '#64748b' : '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('x (m)', width - 30, groundY + 8);

    // --- 物块位置 ---
    const frame = getFrame(simulationResult, currentTime);
    const blockX_m = frame ? frame.position.x : 0;
    const blockV = frame ? frame.velocity.x : v0;
    // 物块屏幕位置按画布钳制，大位移不再越出右界
    const blockScreenX = Math.max(startX, Math.min(width - 58, startX + blockX_m * pixelsPerMeter));
    const blockW = 48,
        blockH = 40;
    const blockCY = groundY - blockH / 2;

    draw3DBlock(ctx, blockScreenX, blockCY, blockW, blockH, '#3b82f6', isDark, `${mass}kg`);

    // --- 速度向量 ---
    if (Math.abs(blockV) > 0.01) {
        const vScale = 60;
        drawForceArrow(
            ctx,
            blockScreenX + blockW / 2,
            blockCY,
            blockScreenX + blockW / 2 + blockV * vScale,
            blockCY,
            '#22c55e',
            'v',
            { dx: 4, dy: -16 }
        );
    }

    // --- 受力分析 ---
    const forceScale = 8; // 1N = 8px
    const cx = blockScreenX,
        cy = blockCY;

    // 重力 G (向下)
    drawForceArrow(ctx, cx, cy, cx, cy + (N * forceScale) / 5, '#a855f7', 'G=mg', { dx: 8, dy: 0 });
    // 支持力 N (向上)
    drawForceArrow(ctx, cx, cy, cx, cy - (N * forceScale) / 5, '#3b82f6', 'N', { dx: -20, dy: -4 });
    // 拉力 F_pull (向右)
    drawForceArrow(ctx, cx + blockW / 2, cy, cx + blockW / 2 + F_pull * forceScale, cy, '#f59e0b', 'F_pull', {
        dx: 4,
        dy: -16
    });
    // 摩擦力 f (向左，与运动方向相反)
    drawForceArrow(ctx, cx - blockW / 2, cy, cx - blockW / 2 - f * forceScale, cy, '#ef4444', 'f=μN', {
        dx: -32,
        dy: -16
    });

    // --- 运动模式标签 ---
    const motionLabel = uniformMotion ? '匀速运动 (F_pull=f)' : `加速运动 a=${a.toFixed(3)}m/s²`;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(motionLabel).width;
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.8)';
    roundRectPath(ctx, width / 2 - tw / 2 - 8, 50, tw + 16, 22, 4);
    ctx.fill();
    ctx.fillStyle = uniformMotion ? '#22c55e' : '#f59e0b';
    ctx.fillText(motionLabel, width / 2, 65);

    // --- 信息条 ---
    drawInfoBar(
        ctx,
        width,
        height,
        `μ=${mu}  m=${mass}kg  N=mg=${N.toFixed(2)}N  f=μN=${f.toFixed(2)}N  F_pull=${F_pull.toFixed(2)}N`,
        isDark,
        { height: 22, yOffset: 34 }
    );

    // --- 左上角 HUD ---
    drawHud(ctx, isDark, [
        { label: 't', value: `${currentTime.toFixed(3)} s` },
        { label: 'x', value: `${blockX_m.toFixed(3)} m` },
        { label: 'v', value: `${blockV.toFixed(3)} m/s` }
    ]);

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// =====================================================================
// 场景 3: 力的合成 (平行四边形定则)
// =====================================================================

/**
 * 绘制力的合成场景：平行四边形 + 两个分力 + 合力 + 夹角标注。
 *
 * 物理关系 (余弦定理)：
 *   F = √(F1² + F2² + 2·F1·F2·cosθ)
 *   tanφ = F2·sinθ / (F1 + F2·cosθ)   (合力与 F1 夹角)
 *
 * 注：本场景的"轨迹"为伪轨迹 (扫过夹角 0°→180° 的合力)，
 *     可视化只展示用户指定夹角下的静态平行四边形。
 */
/**
 * 力的合成读数 — **单一真源: 引擎轨迹** (#159 逐节审计)
 *
 * 引擎的伪轨迹里: position = 当前夹角下的合力矢量, velocity.x = 当前扫掠夹角(°),
 * velocity.y = 合力大小。旧的 2D 完全自算公式 (不读引擎), 3D 又把合力矢量
 * 当成「质体」让蓝色小球沿它扫动 —— 力矢量不是物体。
 * 现在 2D/3D 都读引擎当前帧: 合力大小与方向由引擎给出, 画面随扫掠夹角演化。
 */
export interface ForceCompositionReadouts {
    f1: number;
    f2: number;
    /** 场景指定的夹角 (°) */
    angleDeg: number;
    /** 引擎当前扫掠夹角 (°) */
    sweepAngleDeg: number;
    /** 当前合力大小 (N) */
    magnitude: number;
    /** 当前合力方向角 (°, 相对 F1) */
    directionDeg: number;
    /** 指定夹角下的合力大小 (N) */
    magnitudeAtAngle: number;
    source: 'engine' | 'fallback';
}

export function forceCompositionReadouts(
    params: Record<string, number>,
    result: SimulationResult | null,
    currentTime: number
): ForceCompositionReadouts {
    const f1 = params['f1'] ?? 3;
    const f2 = params['f2'] ?? 4;
    const angleDeg = params['angleDeg'] ?? 90;
    const rad = (angleDeg * Math.PI) / 180;
    const magnitudeAtAngle = Math.sqrt(f1 * f1 + f2 * f2 + 2 * f1 * f2 * Math.cos(rad));
    const frame = getFrame(result, currentTime);
    if (frame) {
        // 引擎: position = 合力矢量 (N), velocity = (扫掠夹角°, 合力大小)
        const magnitude = frame.velocity.y ?? Math.hypot(frame.position.x, frame.position.y);
        const sweepAngleDeg = frame.velocity.x ?? 0;
        const directionDeg = magnitude > 1e-9 ? (Math.atan2(frame.position.y, frame.position.x) * 180) / Math.PI : 0;
        return {
            f1,
            f2,
            angleDeg,
            sweepAngleDeg,
            magnitude,
            directionDeg,
            magnitudeAtAngle,
            source: 'engine'
        };
    }
    return {
        f1,
        f2,
        angleDeg,
        sweepAngleDeg: angleDeg,
        magnitude: magnitudeAtAngle,
        directionDeg: (Math.atan2(f2 * Math.sin(rad), f1 + f2 * Math.cos(rad)) * 180) / Math.PI,
        magnitudeAtAngle,
        source: 'fallback'
    };
}

export function drawForceCompositionScene(opts: Chapter3SceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const read = forceCompositionReadouts(params, simulationResult, currentTime);
    const F1 = read.f1;
    const F2 = read.f2;
    const angleDeg = read.angleDeg;
    // 画面随引擎扫掠夹角演化 (0° → 180°), 指定夹角的关键帧由引擎标注
    const sweepRad = (read.sweepAngleDeg * Math.PI) / 180;

    // 合力计算 (引擎权威: magnitude/directionDeg; 方向按引擎坐标系)
    const F1vec = { x: F1, y: 0 };
    const F2vec = { x: F2 * Math.cos(sweepRad), y: -F2 * Math.sin(sweepRad) }; // 屏幕y向下为正，取负让F2向上
    const Fmag = read.magnitude;
    const FangleDeg = read.directionDeg;

    // 布局：共点在画面中心偏左
    const originX = width * 0.35;
    const originY = height * 0.55;
    const forceScale = 40; // 1N = 40px

    // --- 坐标原点 ---
    ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
    ctx.beginPath();
    ctx.arc(originX, originY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('O', originX - 8, originY + 4);

    // --- 平行四边形虚线 (F1 平移到 F2 端点, F2 平移到 F1 端点) ---
    const F1end = { x: originX + F1vec.x * forceScale, y: originY + F1vec.y * forceScale };
    const F2end = { x: originX + F2vec.x * forceScale, y: originY + F2vec.y * forceScale };
    const Fend = {
        x: originX + Fmag * Math.cos((FangleDeg * Math.PI) / 180) * forceScale,
        y: originY - Fmag * Math.sin((FangleDeg * Math.PI) / 180) * forceScale
    };
    // F1 平移到 F2 端点
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(F2end.x, F2end.y);
    ctx.lineTo(Fend.x, Fend.y);
    ctx.stroke();
    // F2 平移到 F1 端点
    ctx.beginPath();
    ctx.moveTo(F1end.x, F1end.y);
    ctx.lineTo(Fend.x, Fend.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // --- 夹角弧线 ---
    const arcR = 30;
    ctx.strokeStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(originX, originY, arcR, 0, -sweepRad, true);
    ctx.stroke();
    ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const arcMidAngle = -sweepRad / 2;
    ctx.fillText(
        `θ=${read.sweepAngleDeg.toFixed(0)}°`,
        originX + (arcR + 16) * Math.cos(arcMidAngle),
        originY + (arcR + 16) * Math.sin(arcMidAngle)
    );
    ctx.textBaseline = 'alphabetic';

    // --- 分力 F1 (蓝色, 水平向右) ---
    drawForceArrow(ctx, originX, originY, F1end.x, F1end.y, '#3b82f6', `F₁=${F1}N`, { dx: 8, dy: -8 });
    // --- 分力 F2 (红色) ---
    drawForceArrow(ctx, originX, originY, F2end.x, F2end.y, '#ef4444', `F₂=${F2}N`, { dx: 8, dy: -8 });
    // --- 合力 F (绿色, 平行四边形对角线) ---
    drawForceArrow(ctx, originX, originY, Fend.x, Fend.y, '#22c55e', `F=${Fmag.toFixed(2)}N`, { dx: 8, dy: 8 });

    // --- 合力方向角 φ 标注 ---
    if (Math.abs(FangleDeg) > 0.1) {
        const phiArcR = 22;
        ctx.strokeStyle = isDark ? 'rgba(34,197,94,0.6)' : 'rgba(22,163,74,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(originX, originY, phiArcR, 0, (-FangleDeg * Math.PI) / 180, true);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`φ=${FangleDeg.toFixed(1)}°`, originX + phiArcR + 4, originY - phiArcR);
    }

    // --- 公式展示 (右侧) ---
    // 公式、HUD、信息条与所画分力必须同源: 一律用引擎当前帧的扫描夹角与合力,
    // 不能一边按参数 θ₀ 写 cosθ、一边按扫描角画图 (旧版 t=0 即出现 cos90°=7.000N)。
    const formulaX = width * 0.7;
    const formulaY = height * 0.25;
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.85)';
    const sweepDeg = read.sweepAngleDeg;
    const formulaText = [
        '合力公式 (余弦定理)',
        'F = √(F₁² + F₂² + 2·F₁·F₂·cosθ)',
        `  = √(${F1}² + ${F2}² + 2×${F1}×${F2}×cos${sweepDeg.toFixed(0)}°)`,
        `  = ${Fmag.toFixed(3)} N`,
        '',
        '方向角',
        `φ = ${FangleDeg.toFixed(2)}°`,
        '',
        `θ₀=${angleDeg}° → F₀=${read.magnitudeAtAngle.toFixed(3)} N`,
        '特例验证',
        'θ=0°:  F = F₁+F₂ = ' + (F1 + F2).toFixed(2) + 'N',
        'θ=90°: F = √(F₁²+F₂²) = ' + Math.sqrt(F1 * F1 + F2 * F2).toFixed(2) + 'N',
        'θ=180°: F = |F₁-F₂| = ' + Math.abs(F1 - F2).toFixed(2) + 'N'
    ];
    const lineH = 18;
    const boxW = 280,
        boxH = formulaText.length * lineH + 16;
    roundRectPath(ctx, formulaX, formulaY, boxW, boxH, 6);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.lineWidth = 1;
    roundRectPath(ctx, formulaX, formulaY, boxW, boxH, 6);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleLines = new Set(['合力公式 (余弦定理)', '方向角', '特例验证']);
    formulaText.forEach((line, i) => {
        const isTitle = titleLines.has(line);
        ctx.font = isTitle ? 'bold 12px sans-serif' : '12px monospace';
        ctx.fillStyle = isTitle ? (isDark ? '#60a5fa' : '#2563eb') : isDark ? '#e2e8f0' : '#1e293b';
        ctx.fillText(line, formulaX + 12, formulaY + 10 + i * lineH);
    });
    ctx.textBaseline = 'alphabetic';

    // --- 信息条 (扫描角与设定角并列, 避免把设定参数误读成当前画面) ---
    drawInfoBar(
        ctx,
        width,
        height,
        `F₁=${F1}N  F₂=${F2}N  θ=${sweepDeg.toFixed(0)}° (设定 θ₀=${angleDeg}°)  →  F=${Fmag.toFixed(3)}N  φ=${FangleDeg.toFixed(2)}°`,
        isDark,
        { height: 22, yOffset: 34 }
    );

    // --- 左上角 HUD ---
    drawHud(ctx, isDark, [
        { label: 'F₁', value: `${F1} N` },
        { label: 'F₂', value: `${F2} N` },
        { label: 'θ', value: `${sweepDeg.toFixed(0)}°` },
        { label: 'F', value: `${Fmag.toFixed(3)} N` },
        { label: 'F₀(θ₀)', value: `${read.magnitudeAtAngle.toFixed(3)} N` }
    ]);

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// =====================================================================
// 场景 4: 牛顿第三定律 (作用力与反作用力)
// =====================================================================

/**
 * 绘制牛顿第三定律场景：两个物块 A、B + 作用力 F_AB + 反作用力 F_BA。
 *
 * 物理关系：
 *   F_AB = -F_BA  (大小相等、方向相反、作用在两个物体上)
 *   allowMotion=true: 自由双体内力各自加速 a_A = -F_AB/mA, a_B = F_AB/mB (总动量守恒)
 *   allowMotion=false: 两物体静止，仅展示力
 */
export function drawNewtonThirdLawScene(opts: Chapter3SceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult, currentTime } = opts;

    const forceAB = params['forceAB'] ?? 5;
    const massA = params['massA'] ?? 1;
    const massB = params['massB'] ?? 2;
    const allowMotion = (params['allowMotion'] ?? 0) === 1;

    const F_AB = forceAB;
    const F_BA = -forceAB;
    const aA = allowMotion ? -F_AB / massA : 0;
    const aB = allowMotion ? F_AB / massB : 0;

    const labelColor = isDark ? '#e2e8f0' : '#1e293b';

    // 布局
    const groundY = height * 0.65;
    const startX = width * 0.25;
    const gap = 60; // A 与 B 初始间距 (像素)
    const pixelsPerMeter = 80;

    // --- 地面 ---
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();
    ctx.strokeStyle = isDark ? 'rgba(100,116,139,0.3)' : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, groundY);
        ctx.lineTo(x - 10, groundY + 10);
        ctx.stroke();
    }

    // --- 物块位置 ---
    const frameA = getFrame(simulationResult, currentTime, 0);
    const frameB = getFrame(simulationResult, currentTime, 1);
    // 初位置从轨迹首帧取，避免硬编码 ±1 与 physics-core 初值耦合
    const initA = getFrame(simulationResult, 0, 0);
    const initB = getFrame(simulationResult, 0, 1);
    const initAx = initA ? initA.position.x : -1;
    const initBx = initB ? initB.position.x : 1;
    const dxA = frameA ? frameA.position.x - initAx : 0; // 相对初始位置的位移
    const dxB = frameB ? frameB.position.x - initBx : 0;
    const blockW = 56,
        blockH = 44;
    // 钳制到画布内，防止大位移越界
    const maxOff = Math.max(0, width - (startX + gap + blockW) - 10);
    const minOff = -(startX - 10);
    const xA_offset = Math.max(minOff, Math.min(maxOff, dxA * pixelsPerMeter));
    const xB_offset = Math.max(minOff, Math.min(maxOff, dxB * pixelsPerMeter));
    const ax = startX + xA_offset;
    const bx = startX + gap + blockW + xB_offset;
    const blockCY = groundY - blockH / 2;

    // --- 物块 A (蓝色) ---
    draw3DBlock(ctx, ax, blockCY, blockW, blockH, '#3b82f6', isDark, 'A');
    ctx.fillStyle = labelColor;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${massA}kg`, ax, blockCY + blockH / 2 + 16);

    // --- 物块 B (红色) ---
    draw3DBlock(ctx, bx, blockCY, blockW, blockH, '#ef4444', isDark, 'B');
    ctx.fillStyle = labelColor;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${massB}kg`, bx, blockCY + blockH / 2 + 16);

    // --- 连接线 (A 与 B 之间) ---
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.3)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ax + blockW / 2, blockCY);
    ctx.lineTo(bx - blockW / 2, blockCY);
    ctx.stroke();
    ctx.setLineDash([]);

    // --- 作用力 F_AB (A 对 B，作用在 B 上，向右) ---
    const forceScale = 12; // 1N = 12px
    drawForceArrow(ctx, bx, blockCY - 20, bx + F_AB * forceScale, blockCY - 20, '#f59e0b', `F_AB=${F_AB}N`, {
        dx: 4,
        dy: -14
    });

    // --- 反作用力 F_BA (B 对 A，作用在 A 上，向左) ---
    drawForceArrow(
        ctx,
        ax,
        blockCY - 20,
        ax + F_BA * forceScale,
        blockCY - 20, // F_BA 是负数，自动向左
        '#a855f7',
        `F_BA=${F_BA}N`,
        { dx: -50, dy: -14 }
    );

    // --- 运动状态标签 (各自加速度 + 总动量, 来自引擎双体轨迹) ---
    const vA = frameA ? frameA.velocity.x : 0;
    const vB = frameB ? frameB.velocity.x : 0;
    const pTotal = massA * vA + massB * vB;
    const motionLabel = allowMotion
        ? `a_A=${aA.toFixed(2)}  a_B=${aB.toFixed(2)} m/s² | v_A=${vA.toFixed(2)}  v_B=${vB.toFixed(2)} m/s | P_总=${pTotal.toFixed(2)} kg·m/s (守恒)`
        : '两物体静止 (作用力与反作用力依然存在)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(motionLabel).width;
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.8)';
    roundRectPath(ctx, width / 2 - tw / 2 - 8, 50, tw + 16, 22, 4);
    ctx.fill();
    ctx.fillStyle = allowMotion ? '#f59e0b' : '#22c55e';
    ctx.fillText(motionLabel, width / 2, 65);

    // --- 关系标注 ---
    ctx.font = 'bold 14px serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#22c55e';
    ctx.fillText('F_AB = -F_BA', width / 2, height * 0.3);

    // --- 信息条 ---
    drawInfoBar(
        ctx,
        width,
        height,
        `F_AB=${F_AB}N  F_BA=${F_BA}N  |F_AB|=|F_BA|=${Math.abs(F_AB)}N  mA=${massA}kg  mB=${massB}kg`,
        isDark,
        { height: 22, yOffset: 34 }
    );

    // --- 左上角 HUD ---
    drawHud(ctx, isDark, [
        { label: 't', value: `${currentTime.toFixed(3)} s` },
        { label: 'F_AB', value: `${F_AB} N` },
        { label: 'F_BA', value: `${F_BA} N` },
        ...(allowMotion
            ? [
                  { label: 'a_A', value: `${aA.toFixed(2)} m/s²` },
                  { label: 'a_B', value: `${aB.toFixed(2)} m/s²` },
                  { label: 'v_A', value: `${vA.toFixed(3)} m/s` },
                  { label: 'v_B', value: `${vB.toFixed(3)} m/s` },
                  { label: 'P_总', value: `${pTotal.toFixed(3)} kg·m/s` }
              ]
            : [])
    ]);

    if (!simulationResult) drawEmptyState(ctx, width, height, isDark);
}

// =====================================================================
// 共享 HUD 绘制
// =====================================================================
