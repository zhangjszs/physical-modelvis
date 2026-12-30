/**
 * 近代物理场景渲染模块 — 选必三 第四章 波粒二象性
 *
 * 场景列表：
 *   - drawBlackBodyScene
 *   - drawElectronDiffractionScene
 *   - drawMicroDeformationScene
 *
 * 注：光电效应板书已迁至 `photoelectricScenes.ts`（引擎驱动整屏板书，#159 批次 F-2）。
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import { clamp, clearScene, drawTitle, drawHud, drawArrow } from './renderingUtils';
import { createBoardLayout } from './boardLayout';
import { createLabelPlacer, drawVector } from './boardKit';
import {
    wienPeakWavelength,
    stefanBoltzmannExitance,
    PLANCK_H,
    E_CHARGE,
    K_BOLTZMANN,
    LIGHT_SPEED,
    ELECTRON_MASS
} from './constants';

export interface ModernSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

const COL = {
    blue: '#3b82f6',
    cyan: '#06b6d4',
    green: '#22c55e',
    orange: '#f59e0b',
    red: '#ef4444',
    purple: '#a855f7',
    yellow: '#eab308',
    pink: '#ec4899',
    gray: '#94a3b8'
};

function temperatureColor(T: number): string {
    const t = clamp((T - 1000) / (8000 - 1000), 0, 1);
    const r = 255;
    const gC = Math.round(60 + t * 195);
    const bC = Math.round(30 + t * 225);
    const toHex = (v: number) => v.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(gC)}${toHex(bC)}`;
}

export function drawBlackBodyScene(o: ModernSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '黑体辐射 — 普朗克谱与维恩位移', w, isDark, { size: 18, y: 28 });

    const T = params['temperature'] ?? 3000;
    const lamPeakNm = wienPeakWavelength(T) * 1e9; // nm
    const M = stefanBoltzmannExitance(T);

    const plotX = 70,
        plotY = 60,
        plotW = w - plotX - 30,
        plotH = h - plotY - 70;
    const lamMin = 50,
        lamMax = 3000; // nm
    const hc = PLANCK_H * LIGHT_SPEED;
    const kT = K_BOLTZMANN * T;
    const Blambda = (lamNm: number) => {
        const lam = lamNm * 1e-9;
        const x = hc / (lam * kT);
        if (x > 700) return 0;
        return Math.pow(lam, -5) / (Math.exp(x) - 1);
    };
    let peak = 0;
    for (let l = lamMin; l <= lamMax; l += 5) peak = Math.max(peak, Blambda(l));
    const lamToX = (l: number) => plotX + ((l - lamMin) / (lamMax - lamMin)) * plotW;
    const bToY = (b: number) => plotY + plotH - (b / peak) * plotH;

    // 坐标轴
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(plotX, plotY);
    ctx.lineTo(plotX, plotY + plotH);
    ctx.lineTo(plotX + plotW, plotY + plotH);
    ctx.stroke();
    ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('波长 λ (nm)', plotX + plotW / 2, plotY + plotH + 34);
    ctx.textAlign = 'left';

    // 普朗克曲线 (填充)
    ctx.beginPath();
    ctx.moveTo(lamToX(lamMin), bToY(0));
    for (let l = lamMin; l <= lamMax; l += 5) ctx.lineTo(lamToX(l), bToY(Blambda(l)));
    ctx.lineTo(lamToX(lamMax), bToY(0));
    ctx.closePath();
    const g = ctx.createLinearGradient(plotX, 0, plotX + plotW, 0);
    const col = temperatureColor(T);
    g.addColorStop(0, col + '10');
    g.addColorStop(1, col + 'cc');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 维恩峰位
    ctx.strokeStyle = COL.red;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(lamToX(lamPeakNm), plotY);
    ctx.lineTo(lamToX(lamPeakNm), plotY + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COL.red;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`λ_max = ${lamPeakNm.toFixed(0)} nm`, lamToX(lamPeakNm) + 6, plotY + 16);

    drawHud(
        ctx,
        isDark,
        [
            { label: 'T', value: `${T} K` },
            { label: 'λ_max', value: `${lamPeakNm.toFixed(0)} nm` },
            { label: 'M=σT⁴', value: `${M.toExponential(2)} W/m²` }
        ],
        { boxW: 230, lineH: 16 }
    );
}

export function drawElectronDiffractionScene(o: ModernSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    const V = params['accVoltage'] ?? 10000;
    const mv = simulationResult?.diagnostics?.maxValues;
    const lambdaNm = typeof mv?.['lambdaNm'] === 'number' ? mv['lambdaNm'] : null;
    const dNm = typeof mv?.['d_nm'] === 'number' ? mv['d_nm'] : null;
    const firstR = typeof mv?.['firstRingRadiusCm'] === 'number' ? mv['firstRingRadiusCm'] : null;
    const rings = simulationResult?.charts?.y_t?.points ?? [];
    const fallbackLambda = (PLANCK_H / Math.sqrt(2 * ELECTRON_MASS * E_CHARGE * V)) * 1e9;
    const lambdaShown = lambdaNm ?? fallbackLambda;

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '电子衍射：德布罗意波与晶体衍射环',
        subtitle: `加速电压 U = ${(V / 1000).toFixed(1)} kV · 晶体面间距 d = ${dNm === null ? '—' : `${dNm.toFixed(3)} nm`}`,
        readouts: [
            { label: 'U', value: `${(V / 1000).toFixed(1)} kV` },
            { label: 'λ', value: `${(lambdaShown * 1000).toFixed(1)} pm`, color: '#22d3ee' },
            { label: 'd', value: dNm === null ? '—' : `${dNm.toFixed(3)} nm` },
            { label: 'r₁', value: firstR === null ? '—' : `${firstR.toFixed(2)} cm`, color: '#fbbf24' },
            { label: '衍射环', value: `${rings.length} 条` }
        ],
        legend: [
            { label: '电子束', color: '#22d3ee', style: 'dashed' },
            { label: '衍射环 n=1,2,…', color: '#fbbf24', style: 'solid' }
        ],
        formula: 'λ = h/√(2meV)    2d·sinθ = nλ    r = L·tan2θ',
        conclusion:
            rings.length === 0
                ? '当前电压下前向荧光屏没有可见衍射环：波长与晶体面间距不满足布拉格条件。'
                : `波长 ${(lambdaShown * 1000).toFixed(1)} pm 与晶体点阵满足布拉格条件，屏上出现 ${rings.length} 条同心衍射环。`
    });
    board.drawChrome();

    const plot = board.plot;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);
    const screenX = plot.x + plot.w * 0.5;
    const screenY = plot.y + 12;
    const screenW = plot.x + plot.w - screenX - 8;
    const screenH = plot.h - 24;
    const cx = screenX + screenW / 2;
    const cy = screenY + screenH / 2;

    // 电子枪与晶体（左区）
    const gunY = cy;
    ctx.save();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(plot.x + 22, gunY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('e⁻', plot.x + 22, gunY);
    ctx.restore();
    drawVector(ctx, {
        from: { x: plot.x + 32, y: gunY },
        to: { x: plot.x + plot.w * 0.24, y: gunY },
        color: '#22d3ee',
        label: `U = ${(V / 1000).toFixed(1)} kV`,
        placer,
        labelSide: 'below',
        labelAtEnd: false,
        width: 2
    });
    const crystalX = plot.x + plot.w * 0.27;
    ctx.save();
    ctx.fillStyle = isDark ? '#64748b' : '#475569';
    for (let i = -2; i <= 2; i += 1) {
        for (let j = -2; j <= 2; j += 1) {
            ctx.beginPath();
            ctx.arc(crystalX + i * 8, gunY + j * 8, 2.2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
    placer.draw(
        '晶体',
        { x: crystalX, y: gunY + 22 },
        { side: 'below', color: board.colors.muted, font: '10px sans-serif' }
    );

    // 荧光屏
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.9)' : '#0f172a';
    ctx.fillRect(screenX, screenY, screenW, screenH);
    ctx.strokeStyle = board.colors.border;
    ctx.strokeRect(screenX, screenY, screenW, screenH);
    ctx.restore();
    // 晶体 → 屏 发散示意
    drawArrow(ctx, crystalX + 8, gunY, screenX, cy, isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.3)');

    const maxR = Math.max(...rings.map(p => p.y), firstR ?? 0, 1e-9);
    const radiusPx = Math.min(screenW, screenH) * 0.44;
    const scale = radiusPx / maxR;
    for (const [i, ring] of rings.entries()) {
        const r = ring.y * scale;
        ctx.save();
        ctx.strokeStyle = `hsla(${200 - i * 20}, 85%, 62%, 0.95)`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        // 标签沿圆周分散；窄屏只标注最内与最外环，避免互相压字。
        if (screenW >= 520 || i === 0 || i === rings.length - 1) {
            const angle = -Math.PI / 2 + (i - (rings.length - 1) / 2) * 0.52;
            const anchor = { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
            placer.draw(`n=${ring.x.toFixed(0)} · r=${ring.y.toFixed(2)} cm`, anchor, {
                side: Math.cos(angle) >= 0 ? 'right' : 'left',
                color: '#fbbf24',
                font: '9px monospace',
                gap: 3
            });
        }
    }
    ctx.save();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = board.colors.muted;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成衍射环', cx, cy);
        ctx.restore();
    }
}

function formatOpticalLength(meters: number): string {
    const abs = Math.abs(meters);
    if (abs === 0) return '0 m';
    if (abs >= 1) return `${meters.toFixed(3)} m`;
    if (abs >= 1e-3) return `${(meters * 1e3).toFixed(3)} mm`;
    if (abs >= 1e-6) return `${(meters * 1e6).toFixed(3)} μm`;
    if (abs >= 1e-11) return `${(meters * 1e9).toFixed(3)} nm`;
    return `${meters.toExponential(2)} m`;
}

export function drawMicroDeformationScene(o: ModernSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '光杠杆放大微小形变', w, isDark, { size: 18, y: 28 });

    const F = params['pressure'] ?? 100; // N
    const D = params['mirrorDist'] ?? 5; // 镜面到屏 (光程, m)
    const E = params['youngModulus'] ?? 10; // GPa

    const mv = simulationResult?.diagnostics?.maxValues;
    const readMv = (key: string): number | undefined => {
        const v = mv?.[key];
        return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };

    // 单一真源: 优先消费引擎 maxValues (#176); 无引擎结果时按同公式回退 (L0=0.05m, L=1m)
    const tableLen = readMv('tableLength') ?? 1;
    const delta = readMv('deltaH') ?? (F * 0.05) / (E * 1e9);
    const theta = readMv('alpha') ?? delta / tableLen;
    const clampedBeam = Math.sign(theta) * Math.min(Math.abs(2 * theta), Math.PI / 2 - 1e-3);
    const spotShift = readMv('deltaS') ?? D * Math.tan(clampedBeam);
    const amp = readMv('magnification') ?? (2 * D) / tableLen;

    const baseY = h * 0.62;
    const laserX = w * 0.08,
        mirrorX = w * 0.4,
        screenX = w * 0.86;
    // 桌面梁 + 支点
    ctx.strokeStyle = isDark ? '#64748b' : '#475569';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, baseY);
    ctx.lineTo(w * 0.92, baseY);
    ctx.stroke();
    ctx.fillStyle = isDark ? '#475569' : '#64748b';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, baseY);
    ctx.lineTo(w * 0.5 - 12, baseY + 26);
    ctx.lineTo(w * 0.5 + 12, baseY + 26);
    ctx.closePath();
    ctx.fill();
    // 力 F
    drawArrow(ctx, w * 0.7, baseY - 60, w * 0.7, baseY - 8, COL.red, 'F');

    // 激光入射 (虚线到镜)
    ctx.strokeStyle = COL.red;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(laserX, baseY - 30);
    ctx.lineTo(mirrorX, baseY - 30);
    ctx.stroke();
    ctx.setLineDash([]);
    // 镜 (放大显示的转角)
    const mirrorTilt = clamp(theta * 1000 * 0.5, -0.35, 0.35);
    ctx.save();
    ctx.translate(mirrorX, baseY - 30);
    ctx.rotate(mirrorTilt);
    ctx.strokeStyle = COL.cyan;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(0, 22);
    ctx.stroke();
    ctx.restore();
    // 反射光到屏
    const reflAngle = 2 * mirrorTilt;
    ctx.strokeStyle = COL.yellow;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mirrorX, baseY - 30);
    ctx.lineTo(screenX, baseY - 30 - Math.tan(reflAngle) * (screenX - mirrorX));
    ctx.stroke();
    // 屏
    ctx.strokeStyle = isDark ? '#475569' : '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(screenX, baseY - 80);
    ctx.lineTo(screenX, baseY + 20);
    ctx.stroke();
    // 光斑
    const spotY = baseY - 30 - Math.tan(reflAngle) * (screenX - mirrorX);
    ctx.fillStyle = COL.yellow;
    ctx.beginPath();
    ctx.arc(screenX, spotY, 5, 0, Math.PI * 2);
    ctx.fill();

    // 文字标注
    ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('激光笔', laserX, baseY - 40);
    ctx.fillText('平面镜', mirrorX - 18, baseY + 4);
    ctx.fillText('投影屏', screenX + 6, baseY - 50);

    drawHud(
        ctx,
        isDark,
        [
            { label: 'F', value: `${F} N` },
            { label: 'E', value: `${E} GPa` },
            { label: 'δ (形变量)', value: formatOpticalLength(delta) },
            { label: '放大 2D/L', value: `${amp.toFixed(1)}×` },
            { label: '光斑位移 Δs', value: formatOpticalLength(spotShift) }
        ],
        { boxW: 230, lineH: 16 }
    );
}
