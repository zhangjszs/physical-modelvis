/**
 * 电磁学场景渲染模块 — 必修三 第十一~十二章 电路
 *
 * 场景列表：
 *   - drawCircuitScene
 *   - drawLoadVoltageScene
 *   - drawMultimeterScene
 *   - drawVernierCaliperScene
 *   - drawMicrometerScene
 *
 * 电阻定律板书 (drawResistanceLawScene) 已迁至 `resistanceLawScenes.ts`。
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import {
    COLORS,
    roundRectPath,
    clamp,
    textColor,
    mutedColor,
    panelFill,
    clearScene,
    drawTitle,
    drawHud,
    drawInfoBar,
    drawArrow,
    drawWire,
    drawBattery,
    drawResistor,
    drawMeter,
    placeholder
} from './renderingUtils';

export interface ElectromagnetismSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

const ORANGE = COLORS.ORANGE;
const RED = COLORS.RED;

export function drawCircuitScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '直流电路分析', width, isDark, { size: 18, y: 28 });
    const emf = params['emf'] ?? 12;
    const r = params['r'] ?? 1;
    const r1 = params['r1'] ?? 10;
    const r2 = params['r2'] ?? 10;
    const r3 = params['r3'] ?? 20;
    const parallel = (params['r2conn'] ?? 1) > 0.5 || (params['r3conn'] ?? 1) > 0.5;
    const r23 = parallel ? 1 / (1 / r2 + 1 / r3) : r2 + r3;
    const req = r + r1 + r23;
    const current = emf / Math.max(req, 1e-6);
    const wire = isDark ? '#94a3b8' : '#475569';
    const left = width * 0.18;
    const right = width * 0.82;
    const top = height * 0.28;
    const bottom = height * 0.68;
    drawWire(
        ctx,
        [
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
            [left, top]
        ],
        wire
    );
    drawBattery(ctx, left, (top + bottom) / 2, isDark, `${emf} V`);
    drawResistor(ctx, width * 0.5, top, 90, isDark, `R1 ${r1}Ω`);
    drawResistor(ctx, right, height * 0.45, 80, isDark, `R2 ${r2}Ω`);
    drawResistor(ctx, right, height * 0.58, 80, isDark, `R3 ${r3}Ω`);
    drawArrow(ctx, width * 0.34, top - 24, width * 0.5, top - 24, ORANGE, 'I');
    drawMeter(ctx, width * 0.31, bottom, 34, clamp(current / 2, 0, 1), isDark, 'A', `${current.toFixed(2)} A`);
    drawHud(
        ctx,
        isDark,
        [
            { label: 'E', value: `${emf.toFixed(1)} V` },
            { label: 'R_eq', value: `${req.toFixed(2)} Ω` },
            { label: 'I', value: `${current.toFixed(2)} A` }
        ],
        { boxW: 214 }
    );
    drawInfoBar(ctx, width, height, parallel ? 'R2 与 R3 并联后再与 R1、内阻串联' : 'R1、R2、R3 与内阻串联', isDark);
}

/**
 * 电阻定律板书已迁至 `rendering/resistanceLawScenes.ts` (#159 逐节审计 · 批次 E''):
 * 旧实现只画一根导线 + 三行读数, 引擎的 3 条控制变量曲线 (R_L / R_invS / R_material)
 * 一条都没画, 且内联了一份与引擎不一致的材料电阻率 (铁档 2.82e-8 = 铝值)。
 */

export function drawLoadVoltageScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '路端电压与负载', width, isDark, { size: 18, y: 28 });
    const emf = params['emf'] ?? 12;
    const r = params['internalResistance'] ?? 2;
    const rMin = params['loadRMin'] ?? 1;
    const rMax = params['loadRMax'] ?? 10;
    /**
     * 工作点 I/U: 优先读引擎 maxValues.operatingCurrent/operatingVoltage (#66 · B 局部)。
     * 旧渲染有两个真问题: (1) loadRMax 单位 kΩ 未换算 (10kΩ 当 10Ω 用, 中点标牌 5.5Ω);
     * (2) 算术中点 vs 引擎几何平均工作点 R0=√(Rmin·Rmax) (=100Ω)。
     * 现工作点整组取自引擎 (R 标牌显示 U0/I0=R0, 表针由引擎 U 驱动), 回路示意保留。
     * 无结果回退旧自算。
     */
    const mvLV = simulationResult?.diagnostics?.maxValues as
        { operatingCurrent?: number; operatingVoltage?: number } | undefined;
    const engI0 = mvLV?.operatingCurrent;
    const engU0 = mvLV?.operatingVoltage;
    const loadOld = (rMin + rMax) / 2;
    let load = loadOld;
    let current = emf / (r + load);
    let u = emf - current * r;
    if (
        typeof engI0 === 'number' &&
        Number.isFinite(engI0) &&
        engI0 > 0 &&
        typeof engU0 === 'number' &&
        Number.isFinite(engU0) &&
        engU0 >= 0
    ) {
        load = engU0 / engI0;
        current = engI0;
        u = engU0;
    }
    const y = height * 0.54;
    drawWire(
        ctx,
        [
            [width * 0.2, y],
            [width * 0.8, y],
            [width * 0.8, y + 90],
            [width * 0.2, y + 90],
            [width * 0.2, y]
        ],
        mutedColor(isDark)
    );
    drawBattery(ctx, width * 0.2, y + 45, isDark, `${emf} V`);
    drawResistor(ctx, width * 0.43, y, 82, isDark, `r ${r}Ω`);
    drawResistor(ctx, width * 0.66, y, 90, isDark, `R ${load.toFixed(1)}Ω`);
    drawMeter(ctx, width * 0.66, y + 90, 34, clamp(u / emf, 0, 1), isDark, 'V', `${u.toFixed(2)} V`);
    drawHud(
        ctx,
        isDark,
        [
            { label: 'E', value: `${emf.toFixed(1)} V` },
            { label: 'I', value: `${current.toFixed(2)} A` },
            { label: 'U', value: `${u.toFixed(2)} V` }
        ],
        { boxW: 214 }
    );
    drawInfoBar(ctx, width, height, '负载越小电流越大, 内阻分压越明显: U = E - Ir', isDark);
}

export function drawMultimeterScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '多用电表读数', width, isDark, { size: 18, y: 28 });
    const mode = params['mode'] ?? 0;
    const range = params['range'] ?? 10;
    const value = params['testValue'] ?? 4.5;
    const ratio = clamp(value / Math.max(range, 1e-6), 0, 1);
    drawMeter(
        ctx,
        width * 0.5,
        height * 0.47,
        Math.min(width, height) * 0.24,
        ratio,
        isDark,
        mode < 0.5 ? 'V' : mode < 1.5 ? 'A' : 'Ω',
        `${value.toFixed(2)}`
    );
    const knobX = width * 0.5;
    const knobY = height * 0.76;
    ctx.fillStyle = panelFill(isDark);
    ctx.beginPath();
    ctx.arc(knobX, knobY, 38, 0, Math.PI * 2);
    ctx.fill();
    drawArrow(
        ctx,
        knobX,
        knobY,
        knobX + Math.cos(-Math.PI / 2 + mode) * 32,
        knobY + Math.sin(-Math.PI / 2 + mode) * 32,
        ORANGE
    );
    drawHud(
        ctx,
        isDark,
        [
            { label: 'range', value: `${range}` },
            { label: 'value', value: `${value.toFixed(2)}` },
            { label: 'ratio', value: `${(ratio * 100).toFixed(0)}%` }
        ],
        { boxW: 214 }
    );
    drawInfoBar(ctx, width, height, '读数 = 指针比例 * 所选量程, 电压并联/电流串联/欧姆档先调零', isDark);
}

export function drawVernierCaliperScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '游标卡尺读数', width, isDark, { size: 18, y: 28 });
    const size = params['objectSize'] ?? 23.4;
    const nType = params['nType'] ?? 1;
    const precision = nType < 0.5 ? 0.1 : nType < 1.5 ? 0.05 : 0.02;
    /**
     * 读数三量: 优先读引擎 maxValues (#66 · B 局部)。引擎输出为真实计算
     * (主尺/对齐线 K/分度量化读数, 非占位 —— #66 立单时的“C 猜想”被证伪);
     * 旧渲染 L 直接显示未量化的输入 size (如 23.43mm 在 20 分度下引擎量化为 23.45mm),
     * 现整组消费引擎; 刻度尺示意保留。无结果回退旧自算。
     */
    const mvVernier = simulationResult?.diagnostics?.maxValues as
        { mainScaleMM?: number; K?: number; precision?: number; reading?: number } | undefined;
    const engMain = mvVernier?.mainScaleMM;
    const engK = mvVernier?.K;
    const engPrec = mvVernier?.precision;
    const engReading = mvVernier?.reading;
    // 全组有效才采用引擎 (避免引擎/自算混搭); 否则整体回退旧自算
    const hasEngV =
        typeof engMain === 'number' &&
        Number.isFinite(engMain) &&
        typeof engK === 'number' &&
        Number.isFinite(engK) &&
        typeof engPrec === 'number' &&
        Number.isFinite(engPrec) &&
        engPrec > 0 &&
        typeof engReading === 'number' &&
        Number.isFinite(engReading);
    const main = hasEngV && typeof engMain === 'number' ? engMain : Math.floor(size);
    const vernier = hasEngV && typeof engK === 'number' ? engK : Math.round((size - main) / precision);
    const showPrecision = hasEngV && typeof engPrec === 'number' ? engPrec : precision;
    const reading = hasEngV && typeof engReading === 'number' ? engReading : size;
    const x0 = width * 0.16;
    const y = height * 0.48;
    const scale = 8;
    ctx.strokeStyle = textColor(isDark);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + 360, y);
    ctx.stroke();
    for (let i = 0; i <= 40; i++) {
        const x = x0 + i * scale;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + (i % 10 === 0 ? 34 : i % 5 === 0 ? 26 : 18));
        ctx.stroke();
        if (i % 10 === 0) {
            ctx.fillStyle = mutedColor(isDark);
            ctx.font = '10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(i), x, y + 48);
        }
    }
    const vx = x0 + size * scale;
    ctx.fillStyle = `rgba(59,130,246,${isDark ? 0.42 : 0.3})`;
    roundRectPath(ctx, vx - 44, y + 14, 96, 40, 4);
    ctx.fill();
    drawArrow(ctx, vx, y - 42, vx, y - 4, RED, '测量爪');
    drawHud(
        ctx,
        isDark,
        [
            { label: 'main', value: `${main} mm` },
            { label: 'vernier', value: `${vernier} * ${showPrecision}` },
            { label: 'L', value: `${reading.toFixed(2)} mm` }
        ],
        { boxW: 214 }
    );
    drawInfoBar(ctx, width, height, '总读数 = 主尺读数 + 游标对齐格数 * 精度', isDark);
}

export function drawMicrometerScene(opts: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult } = opts;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '螺旋测微器读数', width, isDark, { size: 18, y: 28 });
    const thickness = params['thickness'] ?? 5.75;
    /**
     * 读数三量: 优先读引擎 maxValues (#66 · B 局部)。引擎输出为真实计算
     * (固定刻度 a/半毫米 b/可动 n/量化读数, 非占位 —— #66 立单时的“C 猜想”被证伪);
     * 现整组消费引擎; 千分尺示意保留。无结果回退旧自算。
     */
    const mvMicro = simulationResult?.diagnostics?.maxValues as
        { a?: number; n?: number; reading?: number } | undefined;
    const engA = mvMicro?.a;
    const engN = mvMicro?.n;
    const engReading = mvMicro?.reading;
    // 全组有效才采用引擎 (避免引擎/自算混搭); 否则整体回退旧自算
    const hasEngM =
        typeof engA === 'number' &&
        Number.isFinite(engA) &&
        typeof engN === 'number' &&
        Number.isFinite(engN) &&
        typeof engReading === 'number' &&
        Number.isFinite(engReading);
    const main = hasEngM && typeof engA === 'number' ? engA : Math.floor(thickness * 2) / 2;
    const drum = hasEngM && typeof engN === 'number' ? engN : Math.round((thickness - main) / 0.01);
    const cx = width * 0.5;
    const cy = height * 0.52;
    ctx.strokeStyle = textColor(isDark);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx - 115, cy, 62, Math.PI * 0.55, Math.PI * 1.45);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 80, cy - 18, 128, 36);
    ctx.fillStyle = isDark ? '#334155' : '#cbd5e1';
    roundRectPath(ctx, cx + 44, cy - 34, 116, 68, 8);
    ctx.fill();
    ctx.strokeStyle = mutedColor(isDark);
    for (let i = 0; i <= 10; i++) {
        const x = cx - 70 + i * 11;
        ctx.beginPath();
        ctx.moveTo(x, cy - 18);
        ctx.lineTo(x, cy + (i % 2 === 0 ? 18 : 10));
        ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
        const y = cy - 25 + i * 7;
        ctx.beginPath();
        ctx.moveTo(cx + 48, y);
        ctx.lineTo(cx + 152, y);
        ctx.stroke();
    }
    ctx.fillStyle = ORANGE;
    roundRectPath(ctx, cx - 104, cy - 14, clamp(thickness * 10, 18, 86), 28, 4);
    ctx.fill();
    const showReading = hasEngM && typeof engReading === 'number' ? engReading : thickness;
    drawHud(
        ctx,
        isDark,
        [
            { label: 'main', value: `${main.toFixed(2)} mm` },
            { label: 'drum', value: `${drum} * 0.01` },
            { label: 'L', value: `${showReading.toFixed(2)} mm` }
        ],
        { boxW: 214 }
    );
    drawInfoBar(ctx, width, height, '总读数 = 固定套筒主尺 + 微分筒刻度 * 0.01 mm', isDark);
}

export function drawBulbVIScene(o: ElectromagnetismSceneOptions): void {
    const { ctx, width, height, isDark, params, simulationResult } = o;
    clearScene(ctx, width, height, isDark);
    drawTitle(ctx, '小灯泡伏安特性 (I-U 曲线)', width, isDark, { size: 18, y: 28 });
    if (!simulationResult || !simulationResult.charts) {
        placeholder(ctx, width, height, isDark);
        return;
    }
    const vi = simulationResult.charts.vx_t;
    const E = params['emf'] ?? 12;
    const r = params['r'] ?? 1;
    if (!vi || vi.points.length === 0) {
        placeholder(ctx, width, height, isDark);
        return;
    }
    const padL = 70;
    const padB = 76;
    const padT = 50;
    const padR = 30;
    const gx = padL;
    const gy = height - padB;
    const gw = width - padL - padR;
    const gh = height - padT - padB;
    // 量程由数据决定: 旧版纵轴取 E/r (短路电流 12 A), 曲线峰值不足 1 A,
    // 整条伏安曲线被压在图底约 9% 高度; 横轴取到 E 以便画出负载线终点。
    const uDataMax = Math.max(...vi.points.map(p => p.x), 0.1);
    const iDataMax = Math.max(...vi.points.map(p => p.y), 0);
    const uMax = Math.max(uDataMax, E, 0.1);
    const iMax = Math.max(iDataMax * 1.15, 0.05);

    const ux = (u: number) => gx + (u / uMax) * gw;
    const iy = (i: number) => gy - (i / iMax) * gh;

    // 网格 + 两轴数值刻度 (旧版只有轴名, 无法读数)
    const fmt = (v: number, digits: number) => v.toFixed(digits);
    ctx.font = '10px monospace';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let k = 0; k <= 5; k++) {
        const u = (uMax * k) / 5;
        const px = ux(u);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.12)';
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, gy);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(fmt(u, uMax >= 10 ? 0 : 1), px, gy + 6);
        ctx.beginPath();
        ctx.moveTo(px, gy);
        ctx.lineTo(px, gy + 4);
        ctx.strokeStyle = isDark ? '#64748b' : '#475569';
        ctx.stroke();
    }
    for (let k = 0; k <= 4; k++) {
        const i = (iMax * k) / 4;
        const py = iy(i);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.12)';
        ctx.beginPath();
        ctx.moveTo(gx, py);
        ctx.lineTo(gx + gw, py);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmt(i, iMax >= 2 ? 1 : 2), gx - 8, py);
        ctx.strokeStyle = isDark ? '#64748b' : '#475569';
        ctx.beginPath();
        ctx.moveTo(gx - 4, py);
        ctx.lineTo(gx, py);
        ctx.stroke();
    }

    // 坐标轴
    ctx.strokeStyle = isDark ? '#64748b' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, padT);
    ctx.lineTo(gx, gy);
    ctx.lineTo(gx + gw, gy);
    ctx.stroke();
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('电压 U (V)', gx + gw / 2, gy + 32);
    ctx.save();
    ctx.translate(18, padT + gh / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('电流 I (A)', 0, 0);
    ctx.restore();

    // 灯泡伏安曲线
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    vi.points.forEach((p, idx) => {
        const X = ux(p.x);
        const Y = iy(p.y);
        if (idx === 0) ctx.moveTo(X, Y);
        else ctx.lineTo(X, Y);
    });
    ctx.stroke();

    // 负载线: I = (E - U)/r, 超出纵轴量程的部分裁到图框上边界
    const rEff = Math.max(0.1, r);
    const loadAt = (u: number) => (E - u) / rEff;
    const loadStartU = Math.max(0, E - iMax * rEff);
    const loadEndU = Math.min(uMax, E);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (loadEndU > loadStartU) {
        ctx.beginPath();
        ctx.moveTo(ux(loadStartU), iy(loadAt(loadStartU)));
        ctx.lineTo(ux(loadEndU), iy(0));
        ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#3b82f6';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    // 放在左上 HUD 读数框下方, 避开曲线与工作点标注
    ctx.fillText(`负载线 I=(E−U)/r  (E=${E}V, r=${r}Ω)`, gx + 8, padT + 62);

    // 工作点: 引擎 diagnostics 为唯一真源; 旧结果无该字段时按同一解析式
    // (灯泡特性 ∩ 负载线) 分段线性求根, 不再把内阻重复计入灯的特性曲线。
    const engOpU = simulationResult.diagnostics?.maxValues['bulbWorkingU'];
    const engOpI = simulationResult.diagnostics?.maxValues['bulbWorkingI'];
    let op: { u: number; i: number } | null = null;
    if (
        typeof engOpU === 'number' &&
        typeof engOpI === 'number' &&
        Number.isFinite(engOpU) &&
        Number.isFinite(engOpI)
    ) {
        op = { u: engOpU, i: engOpI };
    } else {
        for (let idx = 1; idx < vi.points.length; idx++) {
            const a = vi.points[idx - 1]!;
            const b = vi.points[idx]!;
            const fa = a.y - loadAt(a.x);
            const fb = b.y - loadAt(b.x);
            if (fa === 0 || fb === 0 || fa * fb < 0) {
                const ratio = Math.abs(fa) + Math.abs(fb) > 0 ? fa / (fa - fb) : 0;
                const u = a.x + (b.x - a.x) * ratio;
                op = { u, i: a.y + (b.y - a.y) * ratio };
                break;
            }
        }
    }
    if (op) {
        const ox = ux(op.u);
        const oy = iy(op.i);
        // 虚线投影, 便于读出坐标
        ctx.strokeStyle = 'rgba(34,197,94,0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(gx, oy);
        ctx.lineTo(ox, oy);
        ctx.lineTo(ox, gy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(ox, oy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`工作点 (${op.u.toFixed(2)} V, ${op.i.toFixed(3)} A)`, Math.min(ox + 8, gx + gw - 120), oy - 6);
        ctx.textBaseline = 'alphabetic';
        drawHud(
            ctx,
            isDark,
            [
                { label: 'U_op', value: `${op.u.toFixed(2)} V` },
                { label: 'I_op', value: `${op.i.toFixed(3)} A` },
                { label: 'P_op', value: `${(op.u * op.i).toFixed(2)} W` }
            ],
            {
                boxX: 10,
                boxY: 42,
                boxW: 210,
                lineH: 16,
                borderStroke: isDark ? 'rgba(148,163,184,0.3)' : 'rgba(100,116,139,0.25)',
                bgAlpha: { dark: 0.78, light: 0.88 }
            }
        );
    }
    drawInfoBar(ctx, width, height, '非线性电阻: 温度↑→电阻↑, I-U 曲线上凸 (与负载线交点为工作点)', isDark, {
        height: 22,
        yOffset: 34
    });
}
