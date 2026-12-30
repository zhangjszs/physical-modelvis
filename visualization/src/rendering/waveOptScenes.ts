/**
 * 选必一 第四章「波动/光学」场景渲染模块
 *
 * 包含 6 个可视化场景：
 *   1. drawSoundWaveformScene    — 声波波形 (疏密波 + f, λ, v 标注)
 *   2. drawWaterDiffractionScene — 水波单缝衍射 (直传 vs 衍射扩散)
 *   3. drawDopplerScene          — 多普勒效应 (运动声源 + 疏密波前)
 *   5. drawSingleSlitScene       — 单缝衍射 (I(θ) 曲线 + 中央明纹)
 *   6. drawThinFilmScene         — 薄膜干涉 (截面+等厚条纹)
 *
 * 设计原则 (沿用 chapter3Scenes.ts / chapter2Scenes.ts):
 *   - 纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 *   - 每个场景函数负责完整渲染 (背景 + 动态元素 + HUD)
 *   - 与 SimulationCanvas 中 drawCollisionScene / drawSpringScene 风格一致
 */

import type { SimulationResult } from 'physics-core';
import { chartsOf } from 'physics-core';
import {
    clearScene,
    drawTitle,
    drawSubtitle,
    clamp,
    roundRectPath,
    drawArrow,
    drawHud,
    arrowHead,
    drawInfoBar,
    interpSeries
} from './renderingUtils';
import { createBoardLayout } from './boardLayout';
import { createLabelPlacer, drawVector, drawReferenceLine, drawKeyMoment } from './boardKit';

// ========== 共享类型 ==========

export interface WaveOptSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

// ========== 共享工具 ==========

const BLUE = '#3b82f6';
const GREEN = '#22c55e';
const ORANGE = '#f59e0b';
const PURPLE = '#a855f7';

// ========== 1. 声波波形 ==========

export function drawSoundWaveformScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, currentTime: t, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '声波波形', w, isDark, { size: 20, y: 32 });

    const freq = params.frequency ?? 440;
    const waveSpeed = params.waveSpeed ?? 340;
    const lambda = waveSpeed / freq;
    const amp = 50;
    const centerY = h / 2;
    const k = (2 * Math.PI) / Math.max(lambda, 1);
    const omega = 2 * Math.PI * freq;
    /**
     * 空间-屏幕比例: 1 m = 40 px (与下方 λ 标注 `lambda * 40` 同一口径)。
     *
     * 行波快照 y(x) = A·sin(k·x_m − ω·t) 中的 x 是**米**, 画布 x 是**像素**,
     * 必须经 PX_PER_METER 换算。旧实现直接用 vPx = ω/k = v (m/s) 当 px/s,
     * 于是每前进 1 px 对应 1/v 秒 —— 默认 f=440 Hz 时 1/340 s≈2.94 ms 与周期
     * 2.27 ms 同量级错拍, 波形被采样成恒定相位, 画面退化为一条直线。
     */
    const PX_PER_METER = 40;
    /**
     * 空间比例自适应: 保证一个波长至少 24 px, 否则高频 (λ≈3 px) 会被逐像素采样
     * 成锯齿/直线。比例变化不影响物理量, 只改变"演示缩放", 并在画布上标注实际比例。
     */
    const MIN_WAVELENGTH_PX = 24;
    const zoomFactor = Math.min(40, Math.max(1, MIN_WAVELENGTH_PX / Math.max(1e-9, lambda * PX_PER_METER)));
    const pxPerMeter = PX_PER_METER * zoomFactor;
    const tAt = (xPx: number): number => t - xPx / (waveSpeed * pxPerMeter);

    // 引擎波形 (时域, ms 轴): y(x) = engine_wave[(t - x/v) mod duration] — 行波快照等效时移
    // 波形数组已含 duration 跨度, 用二分+线性插值采样
    const enginePts = simulationResult ? chartsOf(simulationResult, 'sound-waveform')?.waveform_t?.points : undefined;
    const engDuration = enginePts && enginePts.length > 1 ? enginePts[enginePts.length - 1]!.x - enginePts[0]!.x : 0;
    const sampleWave = (tEng: number): number => {
        if (!enginePts || enginePts.length < 2) return 0;
        const tMs = ((((tEng * 1000) % engDuration) + engDuration) % engDuration) + enginePts[0]!.x;
        let lo = 0;
        let hi = enginePts.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (enginePts[mid]!.x < tMs) lo = mid;
            else hi = mid;
        }
        const p0 = enginePts[lo]!;
        const p1 = enginePts[hi]!;
        if (p1.x - p0.x < 1e-9) return p0.y;
        return p0.y + ((p1.y - p0.y) * (tMs - p0.x)) / (p1.x - p0.x);
    };

    // 波源 (喇叭)
    ctx.save();
    ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
    ctx.beginPath();
    ctx.moveTo(40, centerY - 30);
    ctx.lineTo(40, centerY + 30);
    ctx.lineTo(70, centerY + 45);
    ctx.lineTo(70, centerY - 45);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = isDark ? '#1e293b' : '#ffffff';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('声源', 55, centerY - 55);
    ctx.restore();

    // y-x 波形 (行波快照: 读引擎时域波形 + 空间相位偏移)
    ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
        let y: number;
        if (enginePts) {
            y = centerY + amp * sampleWave(tAt(x));
        } else {
            y = centerY + amp * Math.sin(k * (x / pxPerMeter) - omega * t);
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 波长标注 (一个完整周期)
    const pixelLambda = lambda * pxPerMeter;
    if (pixelLambda > 20 && pixelLambda < w) {
        ctx.strokeStyle = isDark ? '#fbbf24' : '#d97706';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        const markerX = 100;
        ctx.moveTo(markerX, centerY - amp - 10);
        ctx.lineTo(markerX + pixelLambda, centerY - amp - 10);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('λ', markerX + pixelLambda / 2, centerY - amp - 15);
        ctx.textAlign = 'left';
    }

    // HUD: 频率/波速/波长 + 采样信息 (采样间隔与每周期点数决定波形是否可信)
    const engMax = simulationResult?.diagnostics?.maxValues as Record<string, number> | undefined;
    const sampleIntervalMs = engMax?.['sampleIntervalMs'];
    const samplesPerPeriod = engMax?.['samplesPerPeriod'];
    drawSubtitle(ctx, `频率 f = ${freq.toFixed(0)} Hz`, 20, h - 80, isDark);
    drawSubtitle(ctx, `波速 v = ${waveSpeed} m/s`, 20, h - 60, isDark);
    drawSubtitle(ctx, `波长 λ = v/f = ${lambda.toFixed(3)} m`, 20, h - 40, isDark);
    // 横轴为空间距离, 且为演示比例 (非等比实景), 需明示
    drawSubtitle(ctx, `横轴: 距离 x (演示比例 1 m = ${pxPerMeter.toFixed(0)} px)`, 20, h - 100, isDark);
    if (sampleIntervalMs !== undefined && samplesPerPeriod !== undefined) {
        const undersampled = samplesPerPeriod < 8;
        ctx.fillStyle = undersampled ? '#ef4444' : isDark ? '#94a3b8' : '#64748b';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(
            `引擎采样: Δt = ${sampleIntervalMs.toFixed(3)} ms · 每周期 ${samplesPerPeriod.toFixed(1)} 点${undersampled ? ' (采样不足, 波形混叠)' : ''}`,
            20,
            h - 120
        );
    }
    if (Math.abs(amp * (params['amplitude'] ?? 1)) < 0.5) {
        // 零振幅不是"画不出来": 静止介质就是一条基线, 必须说明而不是让人误以为渲染失败
        ctx.fillStyle = isDark ? '#fbbf24' : '#b45309';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('振幅 A = 0 · 无声波 (介质无位移)', 20, h - 140);
    }
}

// ========== 2. 水波+单缝衍射 ==========

export function drawWaterDiffractionScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, currentTime: t, simulationResult } = o;
    const lambda = Math.max(0.5, params.wavelength ?? 4);
    const slitWidth = Math.max(0.5, params.slitWidth ?? 5);
    const engMax = simulationResult?.diagnostics?.maxValues;
    const ratio = engMax?.['ratio'] ?? slitWidth / lambda;
    const halfWidthDeg = engMax?.['halfWidthAngle'];
    const mode = ratio < 2 ? '明显衍射' : '近似直线传播';
    const spread = halfWidthDeg ?? (ratio < 2 ? 26 : 8);

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '水波衍射：缝宽与波长的关系',
        subtitle: `λ = ${lambda} cm · 缝宽 a = ${slitWidth} cm · a/λ = ${ratio.toFixed(1)}`,
        readouts: [
            { label: 'λ', value: `${lambda} cm` },
            { label: 'a', value: `${slitWidth} cm` },
            { label: 'a/λ', value: ratio.toFixed(1) },
            { label: '半宽', value: halfWidthDeg === undefined ? '—' : `${halfWidthDeg.toFixed(1)}°` }
        ],
        legend: [
            { label: '已传播波前', color: '#38bdf8', style: 'solid' },
            { label: '波前（下一时刻）', color: '#7dd3fc', style: 'dashed' },
            { label: '衍射边界', color: '#22d3ee', style: 'dashed' }
        ],
        formula: 'sinθ ≈ λ/a    a ≲ λ 时衍射明显',
        conclusion:
            halfWidthDeg === undefined
                ? `a/λ = ${ratio.toFixed(1)}：${mode}。`
                : `a/λ = ${ratio.toFixed(1)}：${mode}，主极大半宽约 ${halfWidthDeg.toFixed(1)}°；缝越窄、波长越长，衍射越明显。`
    });
    board.drawChrome();

    const plot = board.plot;
    ctx.save();
    // 水池背景
    const grad = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
    grad.addColorStop(0, isDark ? '#0c4a6e' : '#bae6fd');
    grad.addColorStop(1, isDark ? '#082f49' : '#7dd3fc');
    ctx.fillStyle = grad;
    roundRectPath(ctx, plot.x, plot.y, plot.w, plot.h, 6);
    ctx.fill();
    ctx.clip();

    const borderTop = plot.y + 8;
    const borderBottom = plot.y + plot.h - 8;
    const sourceY = (borderTop + borderBottom) / 2;
    const slitX = plot.x + plot.w * 0.36;
    const radius = Math.max(80, plot.x + plot.w - slitX - 4);
    const pitch = Math.max(7, Math.min(18, plot.w / 30));
    const scale = pitch / Math.max(0.5, lambda);
    const gap = Math.max(3, slitWidth * scale);
    const phase = (t * 1.25) % 1;

    // 入射平面波
    ctx.strokeStyle = isDark ? '#7dd3fc' : '#0369a1';
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.4;
    for (let x = slitX - (1 - phase) * pitch; x > plot.x + 4; x -= pitch) {
        ctx.beginPath();
        ctx.moveTo(x, borderTop + 6);
        ctx.lineTo(x, borderBottom - 6);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 挡板与缝
    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.fillRect(slitX - 3, borderTop, 6, sourceY - gap / 2 - borderTop);
    ctx.fillRect(slitX - 3, sourceY + gap / 2, 6, borderBottom - sourceY - gap / 2);

    // 出射波前：a/λ 小时圆形扩散，否则近似直传
    ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 1.4;
    for (let r = phase * pitch; r < radius; r += pitch) {
        ctx.globalAlpha = 1 - (0.55 * r) / radius;
        ctx.beginPath();
        if (ratio < 2) ctx.arc(slitX, sourceY, r, -Math.PI / 2, Math.PI / 2);
        else {
            ctx.moveTo(slitX + r, sourceY - gap / 2);
            ctx.lineTo(slitX + r, sourceY + gap / 2);
        }
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 衍射边界与角度标注
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);
    const rad = (spread * Math.PI) / 180;
    const maxByX = (plot.x + plot.w - slitX - 8) / Math.max(1e-6, Math.cos(rad));
    const maxByY = Math.min(sourceY - borderTop - 6, borderBottom - sourceY - 6) / Math.max(1e-6, Math.sin(rad));
    const rayLen = Math.max(24, Math.min(maxByX, maxByY));
    for (const sign of [-1, 1]) {
        drawReferenceLine(ctx, {
            from: { x: slitX, y: sourceY },
            to: { x: slitX + rayLen * Math.cos(rad), y: sourceY + sign * rayLen * Math.sin(rad) },
            color: '#22d3ee',
            dash: [6, 5],
            placer,
            label: sign > 0 ? `θ ≈ ${spread.toFixed(1)}°` : '',
            labelSide: 'right'
        });
    }
    drawKeyMoment(ctx, {
        at: { x: slitX, y: sourceY },
        color: '#f8fafc',
        label: '单缝',
        placer,
        side: 'left',
        radius: 3.5
    });

    const infoY = plot.y + plot.h - 8;
    ctx.save();
    ctx.font = '10px sans-serif';
    ctx.fillStyle = isDark ? '#e0f2fe' : '#0c4a6e';
    ctx.textAlign = 'left';
    ctx.fillText(`缝宽 a = ${slitWidth} cm`, plot.x + 8, infoY);
    ctx.restore();
    if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = isDark ? '#e0f2fe' : '#0c4a6e';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成衍射波前', plot.x + plot.w / 2, plot.y + plot.h / 2);
        ctx.restore();
    }
}

// 波动与光学
// ========== 2.5 声波干涉 (双喇叭) ==========

export function drawSoundInterferenceScene(o: WaveOptSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '声波干涉 (双喇叭)', w, isDark, { size: 20, y: 32 });

    const freq = params.frequency ?? 500;
    const d = params.speakerDist ?? 3;
    const v = params.soundSpeed ?? 340;
    const obsX = clamp(params.obsX ?? 3, -12, 12);
    const obsY = clamp(params.obsY ?? 10, 0.5, 22);

    // 观察点数值: 优先读引擎 maxValues (λ/Δr/I_ratio), 回退同式自算
    const maxVals = simulationResult?.diagnostics?.maxValues as
        { lambda?: number; deltaR?: number; I_ratio?: number; f?: number } | undefined;
    const engFlags = simulationResult?.diagnostics?.flags as
        { isConstructive?: boolean; isDestructive?: boolean } | undefined;
    const lambda = maxVals?.lambda ?? v / freq;
    const deltaR = maxVals?.deltaR ?? Math.hypot(obsX - d / 2, obsY) - Math.hypot(obsX + d / 2, obsY);
    const phaseDiff = (2 * Math.PI * deltaR) / lambda;
    const I_ratio = maxVals?.I_ratio ?? Math.pow(Math.cos(phaseDiff / 2), 2);
    const isConstructive = engFlags?.isConstructive ?? Math.abs(Math.cos(phaseDiff / 2)) > 0.9;
    const isDestructive = engFlags?.isDestructive ?? Math.abs(Math.cos(phaseDiff / 2)) < 0.1;
    const verdict = isConstructive ? '加强 (相长)' : isDestructive ? '减弱 (相消)' : '介于两者之间';

    // 操场俯视布局: 物理 x ∈ [-12, 12] (m), y ∈ [0, 22] (m) → 像素
    const xMin = -12;
    const xMax = 12;
    const yMax = 22;
    const leftX = w * 0.14;
    const rightX = w * 0.86;
    const topY = 64;
    const botY = h - 64;
    const sx = (rightX - leftX) / (xMax - xMin);
    const sy = (botY - topY) / yMax;
    const toX = (xp: number): number => leftX + (xp - xMin) * sx;
    const toY = (yp: number): number => topY + yp * sy;

    // 地面
    ctx.fillStyle = isDark ? '#14532d' : '#bbf7d0';
    ctx.fillRect(0, topY - 6, w, botY - topY + 12);
    ctx.strokeStyle = isDark ? 'rgba(134,239,172,0.15)' : 'rgba(22,101,52,0.12)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= 12; gx++) {
        const x = toX(xMin + gx * 2);
        ctx.beginPath();
        ctx.moveTo(x, topY - 6);
        ctx.lineTo(x, botY + 6);
        ctx.stroke();
    }
    for (let gy = 0; gy <= 11; gy++) {
        const y = toY(gy * 2);
        ctx.beginPath();
        ctx.moveTo(leftX, y);
        ctx.lineTo(rightX, y);
        ctx.stroke();
    }

    // 2D 干涉热图 (引擎无二维场, 用与引擎同式的 cos²(π·Δr/λ) 采样)
    const cols = 44;
    const rows = 20;
    for (let i = 0; i <= cols; i++) {
        for (let j = 0; j <= rows; j++) {
            const xp = xMin + ((xMax - xMin) * i) / cols;
            const yp = (yMax * j) / rows;
            if (yp < 0.4) continue;
            const phi = (2 * Math.PI * (Math.hypot(xp - d / 2, yp) - Math.hypot(xp + d / 2, yp))) / lambda;
            const I = Math.pow(Math.cos(phi / 2), 2);
            ctx.fillStyle = isDark ? `rgba(239,68,68,${0.06 + 0.38 * I})` : `rgba(185,28,28,${0.05 + 0.33 * I})`;
            ctx.fillRect(toX(xp) - 0.5, toY(yp) - 0.5, sx * 0.6, sy * 0.6);
        }
    }

    // 声源 S1/S2
    for (const [sxPos, label] of [
        [-d / 2, 'S₁'],
        [d / 2, 'S₂']
    ] as Array<[number, string]>) {
        const px = toX(sxPos);
        const py = toY(0);
        ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDark ? '#1e293b' : '#78350f';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, px, py + 22);
    }

    // 观察者 P
    const px = toX(obsX);
    const py = toY(obsY);
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`P(${obsX.toFixed(1)}, ${obsY.toFixed(1)})m`, px + 10, py - 8);
    ctx.textAlign = 'left';

    drawHud(
        ctx,
        isDark,
        [
            { label: 'λ', value: `${lambda.toFixed(3)} m` },
            { label: 'd', value: `${d.toFixed(1)} m` },
            { label: 'Δr', value: `${deltaR.toFixed(3)} m` },
            { label: 'I/Imax', value: I_ratio.toFixed(3) }
        ],
        { boxW: 236 }
    );
    drawInfoBar(
        ctx,
        w,
        h,
        `f=${freq.toFixed(0)}Hz | Δr=${deltaR.toFixed(3)}m = ${(deltaR / lambda).toFixed(2)}λ | ${verdict}`,
        isDark
    );
}

// ========== 3. 多普勒效应 ==========

export function drawDopplerScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, currentTime: t, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '多普勒效应', w, isDark, { size: 20, y: 32 });

    const mv = simulationResult?.diagnostics?.maxValues as Record<string, number> | undefined;
    const vSource = mv?.vs ?? params.sourceSpeed ?? 30;
    const vWave = Math.max(1, mv?.v ?? params.soundSpeed ?? params.waveSpeed ?? 340);
    const f0 = Math.max(1, mv?.f0 ?? params.sourceFreq ?? params.frequency ?? 500);
    // 前 (θ=0°) / 后 (θ=180°) 观察者读数消费引擎 (#62): 从 fprime_vs_theta 扫描曲线插值,
    // 与场景 dirAngle 参数无关地给出两个方向的确定值; 无引擎结果回退同式自算 f' = f·v/(v ∓ v_s)。
    const thetaScan = simulationResult ? chartsOf(simulationResult, 'doppler')?.fprime_vs_theta : undefined;
    const maxRadius = Math.max(w, h);
    const visScale = 0.45;
    const travelSpan = Math.max(120, w - 200);
    const cx = 100 + ((vSource * visScale * t) % travelSpan);
    const cy = h / 2;

    // 多个波前圆：发射节奏随 sourceFreq 单调变化，波前半径与发射点位移严格保持 v_s / v_wave 马赫比
    const visFreq = 1.2 * Math.sqrt(f0 / 500);
    const visPeriod = 1 / visFreq;
    const numWaves = 8;
    const tVis = t + visPeriod * 3;
    const latestIdx = Math.floor(tVis / visPeriod);
    for (let n = 0; n < numWaves; n++) {
        const tEmit = (latestIdx - n) * visPeriod;
        if (tEmit < 0) continue;
        const age = tVis - tEmit;
        const r = vWave * age * visScale;
        if (r <= 0 || r > maxRadius) continue;
        const emitX = cx - vSource * visScale * age;
        ctx.strokeStyle = isDark
            ? `rgba(56,189,248,${Math.max(0.15, 1 - n * 0.11)})`
            : `rgba(2,132,199,${Math.max(0.15, 1 - n * 0.11)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(emitX, cy, r, 0, 2 * Math.PI);
        ctx.stroke();
    }

    // 声源当前位置
    ctx.fillStyle = isDark ? '#f97316' : '#ea580c';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('声源', cx, cy - 14);
    ctx.textAlign = 'left';

    // 观察者 + 观测频率
    const observers = [
        { x: w - 80, label: '前' },
        { x: 80, label: '后' }
    ];
    for (const obs of observers) {
        ctx.fillStyle = isDark ? '#a3e635' : '#65a30d';
        ctx.beginPath();
        ctx.arc(obs.x, cy, 6, 0, 2 * Math.PI);
        ctx.fill();
        const dir = obs.x > cx ? 1 : -1;
        const denom = vWave - dir * vSource;
        const engF = thetaScan?.points.length ? interpSeries(thetaScan, dir === 1 ? 0 : 180) : Number.NaN;
        // 引擎亚音速公式在分母非正或过近于零时不适用，图表的断点不是可用频率。
        const reading =
            denom > 1e-6 ? `f'=${(Number.isFinite(engF) ? engF : (f0 * vWave) / denom).toFixed(2)} Hz` : '公式不适用';
        ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
        ctx.font = '12px sans-serif';
        ctx.fillText(`${obs.label}: ${reading}`, obs.x - 42, cy + 24);
    }

    // HUD
    const shiftNote =
        vWave - vSource <= 1e-6
            ? '声速边界：前方经典公式不适用'
            : vSource === 0
              ? '静止声源 f′=f₀'
              : "蓝移(前) f'>f₀ / 红移(后) f'<f₀";
    drawSubtitle(
        ctx,
        `f₀=${f0.toFixed(0)}Hz v_s=${vSource.toFixed(0)}m/s v=${vWave.toFixed(0)}m/s ${shiftNote}`,
        20,
        h - 20,
        isDark
    );
}

// ========== 5. 单缝衍射 ==========

export function drawSingleSlitScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    const a = params.slitWidth ?? 15;
    const lambda = params.wavelength ?? 5;
    const L = params.screenDistance ?? 400;
    const mv = simulationResult?.diagnostics?.maxValues;
    const theta1Deg = typeof mv?.['theta1Deg'] === 'number' ? mv['theta1Deg'] : null;
    const centralWidth = typeof mv?.['centralWidthMm'] === 'number' ? mv['centralWidthMm'] : null;
    const secondary = typeof mv?.['secondaryPeakCount'] === 'number' ? mv['secondaryPeakCount'] : null;
    const curve = simulationResult ? chartsOf(simulationResult, 'single-slit')?.intensity_angle : undefined;

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '单缝衍射：中央明纹与光强分布',
        subtitle: `缝宽 a = ${a} mm · λ = ${lambda} nm · 缝屏距 L = ${L} m`,
        readouts: [
            { label: 'a', value: `${a} mm` },
            { label: 'λ', value: `${lambda} nm` },
            { label: '第一极小 θ₁', value: theta1Deg === null ? '—' : `${theta1Deg.toFixed(2)}°`, color: '#fb923c' },
            { label: '中央明纹宽', value: centralWidth === null ? '—' : `${centralWidth.toFixed(2)} mm` },
            { label: '次级明纹', value: secondary === null ? '—' : `${secondary} 条` }
        ],
        legend: [
            { label: '光强 I(θ)', color: '#fb923c', style: 'solid' },
            { label: '第一极小 θ₁ = ±λ/a', color: '#22d3ee', style: 'dashed' }
        ],
        formula: 'I(θ) = I₀(sinβ/β)²    β = πa·sinθ/λ    sinθ₁ = λ/a',
        conclusion:
            theta1Deg === null
                ? '运行仿真后由引擎给出第一极小角与中央明纹宽度。'
                : `第一极小出现在 ±${theta1Deg.toFixed(2)}°，中央明纹宽 ${centralWidth?.toFixed(2)} mm；缝越窄，中央明纹越宽。`
    });
    board.drawChrome();

    const plot = board.plot;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);
    const slitX = plot.x + plot.w * 0.26;
    const screenX = plot.x + plot.w * 0.58;
    const midY = plot.y + plot.h / 2;
    const stripTop = plot.y + 12;
    const stripH = plot.h - 24;
    const gapPx = Math.max(4, Math.min(34, 34 - Math.log10(Math.max(0.005, a)) * 8));

    // 入射平行光
    ctx.save();
    ctx.strokeStyle = 'rgba(239,68,68,0.55)';
    ctx.lineWidth = 1.2;
    for (let y = stripTop + 10; y < stripTop + stripH; y += 14) {
        ctx.beginPath();
        ctx.moveTo(plot.x + 10, y);
        ctx.lineTo(slitX - 8, y);
        ctx.stroke();
    }
    // 挡板
    ctx.fillStyle = isDark ? '#475569' : '#94a3b8';
    ctx.fillRect(slitX - 3, stripTop, 6, midY - gapPx / 2 - stripTop);
    ctx.fillRect(slitX - 3, midY + gapPx / 2, 6, stripTop + stripH - midY - gapPx / 2);
    ctx.restore();
    placer.draw(
        '单缝',
        { x: slitX, y: stripTop },
        { side: 'below', color: board.colors.muted, font: '10px sans-serif' }
    );

    // 屏
    ctx.save();
    ctx.fillStyle = isDark ? '#0b1220' : '#0f172a';
    ctx.fillRect(screenX, stripTop, 12, stripH);
    ctx.strokeStyle = board.colors.border;
    ctx.strokeRect(screenX, stripTop, 12, stripH);
    ctx.restore();

    if (curve && curve.points.length > 1) {
        const pts = curve.points;
        const dMin = pts[0]!.x;
        const dMax = pts[pts.length - 1]!.x;
        const yOfDeg = (deg: number) => stripTop + ((deg - dMin) / Math.max(1e-9, dMax - dMin)) * stripH;
        // 衍射条纹
        for (const p of pts) {
            const y = yOfDeg(p.x);
            const I = Math.max(0, Math.min(1, p.y));
            const r = Math.round(60 + 195 * I);
            const g = Math.round(40 + 190 * I);
            const b = Math.round(20 + 100 * I);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(screenX + 2, y, 8, 1.2);
        }
        // 光强曲线
        const curveX = screenX + 26;
        const curveW = Math.min(plot.w * 0.3, plot.x + plot.w - curveX - 8);
        drawReferenceLine(ctx, {
            from: { x: curveX, y: stripTop },
            to: { x: curveX, y: stripTop + stripH },
            color: board.colors.border,
            dash: [2, 4]
        });
        ctx.save();
        ctx.beginPath();
        for (const [i, p] of pts.entries()) {
            const x = curveX + Math.max(0, Math.min(1, p.y)) * curveW;
            const y = yOfDeg(p.x);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
        // 第一极小参考线
        if (theta1Deg !== null && Number.isFinite(theta1Deg)) {
            for (const sign of [-1, 1]) {
                const y = yOfDeg(sign * theta1Deg);
                if (y > stripTop && y < stripTop + stripH) {
                    drawReferenceLine(ctx, {
                        from: { x: slitX + 6, y },
                        to: { x: screenX + 6, y },
                        color: '#22d3ee',
                        dash: [5, 4],
                        placer,
                        label: sign > 0 ? `θ₁ = ${theta1Deg.toFixed(2)}°` : '',
                        labelSide: 'right'
                    });
                }
            }
        }
        drawKeyMoment(ctx, {
            at: { x: screenX + 6, y: midY },
            color: '#fbbf24',
            label: '中央明纹',
            placer,
            side: 'left',
            radius: 3
        });
    } else if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = board.colors.muted;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成衍射光强', plot.x + plot.w / 2, plot.y + plot.h / 2);
        ctx.restore();
    }
}

// ========== 6. 薄膜干涉 ==========

export function drawThinFilmScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '薄膜干涉', w, isDark, { size: 20, y: 32 });
    ctx.textAlign = 'left';

    const mv = simulationResult?.diagnostics.maxValues;
    const flags = simulationResult?.diagnostics.flags;
    const thicknessScan = simulationResult ? chartsOf(simulationResult, 'thin-film')?.thickness_scan : undefined;
    const nFilm = mv?.n ?? params.refIndex ?? params.refractiveIndex ?? 1.38;
    const nSub = mv?.nSub ?? params.subsIndex ?? 1.5;
    const thickness = mv?.d ?? params.thickness ?? 300;
    const lambda = mv?.lambda ?? params.wavelength ?? 550;
    const thetaDeg = mv?.thetaDeg ?? params.incAngle ?? 0;

    const thetaRad = (thetaDeg * Math.PI) / 180;
    const sinT = Math.min(1, Math.sin(thetaRad) / Math.max(1, nFilm));
    const cosT = mv?.cosT ?? Math.sqrt(Math.max(0, 1 - sinT * sinT));
    const r1 = mv?.r1 ?? (1 - nFilm) / (1 + nFilm);
    const r2 = mv?.r2 ?? (nFilm - nSub) / (nFilm + nSub);
    const isSingleInterface = flags?.isSingleInterface ?? (Math.abs(r1) < 1e-12 || Math.abs(r2) < 1e-12);
    const hasRelativeHalfWave = flags?.hasRelativeHalfWave ?? (!isSingleInterface && r1 * r2 < 0);
    const delta = mv?.delta ?? 2 * nFilm * thickness * cosT + (hasRelativeHalfWave ? lambda / 2 : 0);
    const evalR = (dNm: number): number => {
        const phi = (4 * Math.PI * nFilm * dNm * cosT) / lambda;
        const c = Math.cos(phi);
        const num = r1 * r1 + r2 * r2 + 2 * r1 * r2 * c;
        const den = 1 + r1 * r1 * r2 * r2 + 2 * r1 * r2 * c;
        return den > 1e-12 ? clamp(num / den, 0, 1) : 1;
    };
    const Rnorm = mv?.Rnorm ?? evalR(thickness);
    const verdict = isSingleInterface
        ? '单界面反射'
        : flags?.polarizationPhaseDiffers
          ? 's/p 相长条件不同'
          : flags?.isConstructive
            ? '相长 (反射增强)'
            : flags?.isDestructive
              ? '相消 (增透减弱)'
              : '过渡态';

    // 薄膜截面
    const filmTop = h * 0.35;
    const filmSlope = sinT / Math.max(1e-6, cosT);
    const filmDepth = Math.min(h * 0.2, (w * 0.16) / Math.max(1e-6, filmSlope));
    const filmBottom = filmTop + filmDepth;
    const filmGrad = ctx.createLinearGradient(0, filmTop, 0, filmBottom);
    filmGrad.addColorStop(0, isDark ? 'rgba(56,189,248,0.3)' : 'rgba(56,189,248,0.2)');
    filmGrad.addColorStop(1, isDark ? 'rgba(14,165,233,0.3)' : 'rgba(14,165,233,0.2)');
    ctx.fillStyle = filmGrad;
    ctx.fillRect(40, filmTop, w - 80, filmBottom - filmTop);
    ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, filmTop, w - 80, filmBottom - filmTop);

    // 介质标注 (空气 → 薄膜 → 基片 n_s，不再硬编码底部空气)
    ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
    ctx.font = '12px sans-serif';
    ctx.fillText('空气 n₀=1.00', 50, filmTop - 10);
    ctx.fillText(`薄膜 n=${nFilm.toFixed(2)}`, 50, (filmTop + filmBottom) / 2);
    ctx.fillText(`基片 n_s=${nSub.toFixed(2)}${Math.abs(nSub - 1) < 1e-3 ? ' (空气)' : ''}`, 50, filmBottom + 20);

    // 入射和两条出射光共用空气中的入射角，膜内按折射角传播。
    const entryX = w * 0.43;
    const rayLength = Math.min(w * 0.2, h * 0.17);
    const rayX = rayLength * Math.sin(thetaRad);
    const rayY = rayLength * Math.cos(thetaRad);
    const bottomX = entryX + filmDepth * filmSlope;
    const exitX = bottomX + filmDepth * filmSlope;
    const rayColor = isDark ? '#fbbf24' : '#d97706';
    ctx.strokeStyle = rayColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(entryX - rayX, filmTop - rayY);
    ctx.lineTo(entryX, filmTop);
    ctx.stroke();

    if (Math.max(Math.abs(r1), Math.abs(mv?.r1p ?? r1)) > 1e-12) {
        ctx.strokeStyle = isDark ? '#f97316' : '#ea580c';
        ctx.beginPath();
        ctx.moveTo(entryX, filmTop);
        ctx.lineTo(entryX + rayX, filmTop - rayY);
        ctx.stroke();
    }
    if (Math.max(Math.abs(r2), Math.abs(mv?.r2p ?? r2)) > 1e-12) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isDark ? '#a3e635' : '#65a30d';
        ctx.beginPath();
        ctx.moveTo(entryX, filmTop);
        ctx.lineTo(bottomX, filmBottom);
        ctx.lineTo(exitX, filmTop);
        ctx.lineTo(exitX + rayX, filmTop - rayY);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // 动态相对半波损失标注 (随 hasRelativeHalfWave 切换，不再无条件写半波损失)
    ctx.fillStyle = hasRelativeHalfWave ? (isDark ? '#fbbf24' : '#d97706') : isDark ? '#38bdf8' : '#0284c7';
    ctx.font = '11px sans-serif';
    const phaseBadge = isSingleInterface
        ? '单界面反射 (无双光束干涉)'
        : flags?.polarizationPhaseDiffers
          ? `s/p 反射相位不同（s: ${flags.sHalfWave ? 'π' : '0'}，p: ${flags.pHalfWave ? 'π' : '0'}）`
          : hasRelativeHalfWave
            ? '有相对半波损失 +λ/2 (r₁·r₂ < 0)'
            : '无相对半波损失 (r₁·r₂ > 0，两界面同相变)';
    ctx.fillText(phaseBadge, 40, filmTop - rayLength - 10);

    // 等厚条纹 (按两界面真实 Fresnel Airy 反射率绘制)
    const stripeY = h * 0.7;
    ctx.font = '12px sans-serif';
    ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
    ctx.fillText('等厚干涉条纹 (俯视 · Airy 反射率)', 40, stripeY - 10);
    const stripeW = w - 80;
    const stripeH = Math.min(40, h * 0.1);
    for (let i = 0; i < stripeW; i += 2) {
        const t = Math.max(0, thickness + (i / stripeW - 0.5) * 300);
        const containsCenter = i <= stripeW / 2 && stripeW / 2 < i + 2;
        const reflectance = containsCenter ? Rnorm : thicknessScan ? interpSeries(thicknessScan, t) : evalR(t);
        const intensity = clamp(reflectance, 0, 1);
        const r = Math.round(255 * intensity);
        const g = Math.round(220 * intensity);
        const b = Math.round(116 * intensity);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(40 + i, stripeY, Math.min(2, stripeW - i), stripeH);
    }

    const formulaStr = flags?.polarizationPhaseDiffers
        ? 'Δ_prop=2nd·cosθ_t'
        : hasRelativeHalfWave
          ? 'Δ=2nd·cosθ_t+λ/2'
          : 'Δ=2nd·cosθ_t';
    drawSubtitle(ctx, `d=${thickness}nm · λ=${lambda}nm · θ=${thetaDeg}°`, 26, h - 42, isDark);
    drawSubtitle(ctx, `${formulaStr}=${delta.toFixed(1)}nm`, 26, h - 26, isDark);
    drawSubtitle(ctx, `R=${(Rnorm * 100).toFixed(2)}% (${verdict})`, 26, h - 10, isDark);
}

// ========== 7. 光的折射 (Snell 定律) ==========

/**
 * 折射定律板书已迁至 `rendering/refractionScenes.ts` (#159 逐节审计 · 批次 F):
 * 旧实现 (1) 非全反射分支不画反射光线, (2) θ₁/θ₂/临界角由渲染层自算而不读引擎,
 * (3) 引擎的 sinθ₁-sinθ₂ 直线没画出来。
 */

function mutedText(isDark: boolean): string {
    return isDark ? '#94a3b8' : '#64748b';
}

// ========== 8. 双缝干涉 (杨氏实验, 参数 slitSep/screenDist) ==========

export function drawInterferenceScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    const lambdaNm = params.wavelength ?? 600;
    const dMm = params.slitSep ?? 0.5;
    const LM = params.screenDist ?? 2.0;
    const filmThicknessUm = params.filmThickness ?? 0;
    const filmN = params.filmN ?? 1.38;
    const hasFilm = filmThicknessUm > 0 && filmN > 1;
    const mvInterf = simulationResult?.diagnostics?.maxValues as
        | {
              deltaYmm?: number;
              fringeShiftMm?: number;
              filmOpticalPathDiffUm?: number;
              filmShiftOrders?: number;
          }
        | undefined;
    const deltaY = mvInterf?.deltaYmm ?? null;
    const shift = mvInterf?.fringeShiftMm ?? 0;
    const opticalPath = mvInterf?.filmOpticalPathDiffUm ?? 0;
    const orders = mvInterf?.filmShiftOrders ?? 0;
    const curve = simulationResult ? chartsOf(simulationResult, 'interference')?.x_t : undefined;

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '杨氏双缝干涉',
        subtitle:
            `λ = ${lambdaNm.toFixed(0)} nm · d = ${dMm.toFixed(2)} mm · L = ${LM.toFixed(2)} m` +
            (hasFilm ? ` · 单缝薄片 n=${filmN.toFixed(2)}, t=${filmThicknessUm.toFixed(2)} μm` : ''),
        readouts: [
            { label: 'λ', value: `${lambdaNm.toFixed(0)} nm` },
            { label: 'd', value: `${dMm.toFixed(2)} mm` },
            { label: 'Δy', value: deltaY === null ? '—' : `${deltaY.toFixed(3)} mm`, color: '#fbbf24' },
            { label: 'Δx', value: `${shift.toFixed(2)}mm`, color: '#38bdf8' }
        ],
        legend: [
            { label: '光强分布 I(x)', color: '#fbbf24', style: 'solid' },
            { label: '相干光束', color: '#ef4444', style: 'dashed' },
            { label: '中央明纹 k=0', color: '#22d3ee', style: 'dashed' },
            ...(hasFilm ? [{ label: '透明薄片', color: '#38bdf8', style: 'swatch' as const }] : [])
        ],
        formula: 'Δy = λL/d    Δx = (n−1)t·L/d    I(x) = I₀cos²(πd(x−Δx)/(λL))',
        conclusion:
            deltaY === null
                ? '运行仿真后由引擎给出条纹间距与光强分布。'
                : hasFilm
                  ? `相邻明纹间距 Δy = ${deltaY.toFixed(3)} mm（不变）；薄片附加光程 ${(opticalPath * 1000).toFixed(0)} nm，条纹整体平移 Δx = +${shift.toFixed(2)}mm（${orders.toFixed(2)}Δy）。`
                  : `相邻明纹间距 Δy = λL/d = ${deltaY.toFixed(3)} mm；中央为零级明纹，两侧对称分布。`
    });
    board.drawChrome();

    const plot = board.plot;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);
    const slitX = plot.x + plot.w * 0.24;
    const screenX = plot.x + plot.w * 0.58;
    const midY = plot.y + plot.h / 2;
    const stripTop = plot.y + 12;
    const stripH = plot.h - 24;
    const slitGap = Math.max(10, Math.min(34, (plot.h - 30) * 0.18));

    // 光源与入射光
    ctx.save();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(plot.x + 16, midY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239,68,68,0.6)';
    ctx.lineWidth = 1.2;
    for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(plot.x + 22, midY);
        ctx.lineTo(slitX - 3, midY + (sign * slitGap) / 2);
        ctx.stroke();
    }
    ctx.restore();
    placer.draw('激光', { x: plot.x + 16, y: midY }, { side: 'above', color: '#ef4444', font: '10px sans-serif' });

    // 双缝挡板与薄片
    ctx.save();
    ctx.fillStyle = isDark ? '#475569' : '#94a3b8';
    ctx.fillRect(slitX - 3, stripTop, 6, midY - slitGap / 2 - stripTop);
    ctx.fillRect(slitX - 3, midY - slitGap / 2 + 4, 6, slitGap - 8);
    ctx.fillRect(slitX - 3, midY + slitGap / 2, 6, stripTop + stripH - midY - slitGap / 2);
    ctx.fillStyle = '#0ea5e9';
    for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(slitX, midY + (sign * slitGap) / 2, 2.4, 0, Math.PI * 2);
        ctx.fill();
    }
    if (hasFilm) {
        const slabW = Math.min(20, 6 + filmThicknessUm * 8);
        const slabY = midY - slitGap / 2 - 2;
        ctx.fillStyle = 'rgba(56,189,248,0.4)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.2;
        ctx.fillRect(slitX - 8 - slabW, slabY - 8, slabW, 16);
        ctx.strokeRect(slitX - 8 - slabW, slabY - 8, slabW, 16);
    }
    ctx.restore();
    placer.draw(
        'S₁',
        { x: slitX, y: midY - slitGap / 2 },
        { side: 'left', color: '#38bdf8', font: 'bold 10px sans-serif' }
    );
    placer.draw(
        'S₂',
        { x: slitX, y: midY + slitGap / 2 },
        { side: 'left', color: '#38bdf8', font: 'bold 10px sans-serif' }
    );
    if (hasFilm) {
        placer.draw(
            '薄片',
            { x: slitX - 18, y: midY - slitGap / 2 },
            { side: 'above', color: '#38bdf8', font: '10px sans-serif' }
        );
    }

    // 相干光束
    for (const sign of [-1, 1]) {
        drawReferenceLine(ctx, {
            from: { x: slitX, y: midY + (sign * slitGap) / 2 },
            to: { x: screenX, y: midY },
            color: 'rgba(239,68,68,0.5)',
            dash: [5, 5]
        });
    }

    // 屏
    ctx.save();
    ctx.fillStyle = isDark ? '#0b1220' : '#0f172a';
    ctx.fillRect(screenX, stripTop, 12, stripH);
    ctx.strokeStyle = board.colors.border;
    ctx.strokeRect(screenX, stripTop, 12, stripH);
    ctx.restore();

    // 屏上条纹由引擎 x_t 曲线在像素空间映射，属示意图；Δy / Δx 均来自 maxValues。
    if (curve && curve.points.length > 1) {
        const pts = curve.points;
        const xMin = pts[0]!.x;
        const xMax = pts[pts.length - 1]!.x;
        const yOf = (xmm: number) => stripTop + ((xmm - xMin) / Math.max(1e-9, xMax - xMin)) * stripH;
        for (const p of pts) {
            const y = yOf(p.x);
            const I = Math.max(0, Math.min(1, p.y));
            const r = Math.round(80 + 175 * I);
            const g = Math.round(55 + 180 * I);
            const b = Math.round(25 + 95 * I);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(screenX + 2, y, 8, 1.2);
        }
        const curveX = screenX + 26;
        const curveW = Math.min(plot.w * 0.3, plot.x + plot.w - curveX - 8);
        drawReferenceLine(ctx, {
            from: { x: curveX, y: stripTop },
            to: { x: curveX, y: stripTop + stripH },
            color: board.colors.border,
            dash: [2, 4]
        });
        ctx.save();
        ctx.beginPath();
        for (const [i, p] of pts.entries()) {
            const x = curveX + Math.max(0, Math.min(1, p.y)) * curveW;
            const y = yOf(p.x);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        // 中央明纹（含薄片平移）
        const zeroY = yOf(shift);
        if (zeroY > stripTop && zeroY < stripTop + stripH) {
            drawKeyMoment(ctx, {
                at: { x: screenX + 6, y: zeroY },
                color: '#22d3ee',
                label: hasFilm ? `k=0（+${shift.toFixed(2)} mm）` : '中央明纹 k=0',
                placer,
                side: 'left',
                radius: 3.2
            });
        }
        if (deltaY !== null) {
            for (const order of [-1, 1]) {
                const y = yOf(shift + order * deltaY);
                if (y > stripTop && y < stripTop + stripH) {
                    drawKeyMoment(ctx, {
                        at: { x: screenX + 6, y },
                        color: '#22d3ee',
                        label: `k=${order > 0 ? '+1' : '−1'}`,
                        placer,
                        side: order > 0 ? 'right' : 'left',
                        radius: 2.6,
                        hollow: true
                    });
                }
            }
        }
    } else if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = board.colors.muted;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成干涉条纹', plot.x + plot.w / 2, plot.y + plot.h / 2);
        ctx.restore();
    }
    placer.draw(
        '屏',
        { x: screenX + 6, y: stripTop },
        { side: 'below', color: board.colors.muted, font: '10px sans-serif' }
    );
}

// ========== 9. 光栅衍射 (光栅方程 d sinθ = kλ) ==========

export function drawDiffractionGratingScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '光栅衍射 (光栅方程)', w, isDark, { size: 20, y: 32 });

    const dUm = params.gratingConst ?? 2;
    const lambdaNm = params.wavelength ?? 550;
    const orderMax = params.orderMax ?? 4;
    const N = params.slitCount ?? 500;
    const d = dUm * 1e-6;
    const lambda = lambdaNm * 1e-9;
    // 可见级次 k_max 读引擎 maxValues.orderMax (#62: 引擎按 |sinθ|≤1 截断, 与 floor(d/λ) 同式);
    // 主极大射线 θ_k = asin(kλ/d) 与引擎 principalMaxima 逐字同式, 作为示意图保留自绘。
    const mvGrating = simulationResult?.diagnostics.maxValues;
    const gratingFlags = simulationResult?.diagnostics.flags;
    const ratio = lambdaNm / (dUm * 1000);
    const firstOrder =
        (gratingFlags?.hasFirstOrder ?? ratio < 1)
            ? (mvGrating?.firstOrderAngleDeg ?? (Math.asin(ratio) * 180) / Math.PI)
            : null;
    const dispersion =
        mvGrating?.dispersionMradPerNm ?? (ratio < 1 ? 1e-6 / (d * Math.sqrt(1 - ratio ** 2)) : undefined);
    const kMax = mvGrating?.orderMax ?? Math.min(orderMax, Math.floor(d / lambda));

    const cx = w * 0.5;
    const cy = h * 0.5;
    const fanLen = h * 0.34;
    // 光栅 (竖直)
    ctx.fillStyle = isDark ? '#475569' : '#94a3b8';
    ctx.fillRect(cx - 4, cy - fanLen, 8, fanLen * 2);
    // 入射光
    drawArrow(ctx, cx - 120, cy, cx, cy, ORANGE, '');

    for (let k = -kMax; k <= kMax; k++) {
        const sinT = k * ratio;
        if (Math.abs(sinT) >= 1 || gratingFlags?.[`missingOrder${Math.abs(k)}`]) continue;
        const theta = Math.asin(sinT);
        const ex = cx + Math.sin(theta) * fanLen * 1.7;
        const ey = cy + Math.cos(theta) * fanLen * 1.7;
        const bright = k === 0 ? 255 : clamp(255 - Math.abs(k) * 40, 90, 255);
        ctx.strokeStyle = `rgb(${bright},${Math.floor(bright * 0.85)},${Math.floor(bright * 0.2)})`;
        ctx.lineWidth = clamp(60 / Math.sqrt(N), 1.5, 8);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.fillStyle = mutedText(isDark);
        ctx.font = '12px sans-serif';
        ctx.fillText(`k=${k}`, ex + 4, ey);
    }
    drawHud(
        ctx,
        isDark,
        [
            { label: 'd', value: `${dUm.toFixed(1)} μm` },
            { label: 'λ', value: `${lambdaNm.toFixed(0)} nm` },
            { label: 'k_max', value: `${kMax}` }
        ],
        {
            boxX: 8,
            boxY: 32,
            boxW: 156,
            lineH: 20,
            borderRadius: 8,
            bgAlpha: { dark: 0.7, light: 0.82 },
            font: '13px sans-serif',
            textBaseline: 'alphabetic',
            textStartY: 54,
            twoColumn: true,
            valueX: 62,
            boxH: 70
        }
    );
    const firstOrderLabel =
        firstOrder === null
            ? ratio === 1
                ? '一级方向沿光栅面（90°）'
                : '一级主极大不存在'
            : `±1 级 θ=${firstOrder.toFixed(2)}°`;
    const dispersionLabel = dispersion === undefined ? '' : ` | D₁=${dispersion.toFixed(3)} mrad/nm`;
    const missingLabel = mvGrating?.missingOrderCount ? ` | 缺级 ${mvGrating.missingOrderCount} 个` : '';
    drawSubtitle(ctx, `d·sinθ = kλ | ${firstOrderLabel}${dispersionLabel}${missingLabel}`, 20, h - 20, isDark);
}

// ========== 10. 偏振光 (马吕斯定律) ==========

export function drawPolarizationMalusScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '偏振光 (马吕斯定律)', w, isDark, { size: 20, y: 32 });

    const I0 = params.initIntensity ?? 1;
    const n = Math.round(params.nPolarizers ?? 2);
    const a0 = params.angle0 ?? 0;
    const a1 = params.angle1 ?? 45;
    const a2 = params.angle2 ?? 90;
    const incAngle = params.incAngle ?? 0;
    const angles = [a0, a1, a2].slice(0, n);

    // 逐片级联自算 (I_i = I_{i-1}·cos²(θᵢ−θᵢ₋₁), 与引擎 polarization.ts 逐字同式):
    // 中间片强度引擎未产出序列, 作为示意图保留; 最终出射光强 I 读引擎 maxValues.Ifinal (#62),
    // 无引擎结果回退级联末值。
    const cascaded: number[] = [];
    {
        let running = I0;
        let prev = incAngle;
        for (let i = 0; i < n; i++) {
            const p = angles[i] ?? 0;
            const delta = ((p - prev) * Math.PI) / 180;
            running *= Math.cos(delta) ** 2;
            prev = p;
            cascaded.push(running);
        }
    }
    const mvMalus = simulationResult?.diagnostics?.maxValues as { Ifinal?: number } | undefined;
    const I = mvMalus?.Ifinal ?? cascaded[cascaded.length - 1] ?? I0;

    const rowH = 64;
    const top = h * 0.26;
    for (let i = 0; i < n; i++) {
        const p = angles[i] ?? 0;
        const barI = i === n - 1 ? I : (cascaded[i] ?? I0);
        const y = top + i * rowH;
        // 偏振片
        ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
        ctx.strokeStyle = isDark ? '#64748b' : '#475569';
        ctx.lineWidth = 2;
        roundRectPath(ctx, w * 0.3, y - 22, 26, 44, 5);
        ctx.fill();
        ctx.stroke();
        // 透振方向
        const ang = (p * Math.PI) / 180;
        ctx.strokeStyle = PURPLE;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(w * 0.3 + 13 - Math.cos(ang) * 18, y - Math.sin(ang) * 18);
        ctx.lineTo(w * 0.3 + 13 + Math.cos(ang) * 18, y + Math.sin(ang) * 18);
        ctx.stroke();
        ctx.fillStyle = mutedText(isDark);
        ctx.font = '12px sans-serif';
        ctx.fillText(`P${i + 1}  ${p.toFixed(0)}°`, w * 0.3 + 36, y + 4);
        // 强度条
        const barX = w * 0.6;
        ctx.fillStyle = isDark ? '#334155' : '#cbd5e1';
        roundRectPath(ctx, barX, y - 16, 200, 14, 4);
        ctx.fill();
        ctx.fillStyle = BLUE;
        roundRectPath(ctx, barX, y - 16, 200 * clamp(barI, 0, 1), 14, 4);
        ctx.fill();
    }
    drawHud(
        ctx,
        isDark,
        [
            { label: 'I₀', value: I0.toFixed(2) },
            { label: 'n', value: `${n}` },
            { label: 'I', value: I.toFixed(3) }
        ],
        {
            boxX: 8,
            boxY: 32,
            boxW: 156,
            lineH: 20,
            borderRadius: 8,
            bgAlpha: { dark: 0.7, light: 0.82 },
            font: '13px sans-serif',
            textBaseline: 'alphabetic',
            textStartY: 54,
            twoColumn: true,
            valueX: 62,
            boxH: 70
        }
    );
    drawSubtitle(ctx, `马吕斯定律: I = I₀·Π cos²(Δθᵢ)  →  I=${I.toFixed(3)}`, 20, h - 20, isDark);
}

// ========== 11. 全息照相 (干涉记录) ==========

export function drawHologramScene(o: WaveOptSceneOptions) {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    const thr = ((params.refAngle ?? 30) * Math.PI) / 180;
    const tho = ((params.objAngle ?? -10) * Math.PI) / 180;
    const lambdaNm = params.wavelength ?? 632.8;
    const mv = simulationResult?.diagnostics?.maxValues;
    const spacingUm = typeof mv?.['fringeSpacing_um'] === 'number' ? mv['fringeSpacing_um'] : null;
    const density = typeof mv?.['fringeDensity'] === 'number' ? mv['fringeDensity'] : null;
    const record = simulationResult ? chartsOf(simulationResult, 'hologram')?.record_curve : undefined;

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '全息照相：干涉记录与波前再现',
        subtitle: `λ = ${lambdaNm.toFixed(1)} nm · 参考光 ${params.refAngle ?? 30}° · 物光 ${params.objAngle ?? -10}°`,
        readouts: [
            { label: 'λ', value: `${lambdaNm.toFixed(1)} nm` },
            { label: 'θᵣ', value: `${params.refAngle ?? 30}°` },
            { label: 'θₒ', value: `${params.objAngle ?? -10}°` },
            { label: '条纹 Λ', value: spacingUm === null ? '—' : `${spacingUm.toFixed(2)} μm`, color: '#fbbf24' },
            { label: '密度', value: density === null ? '—' : `${density.toFixed(0)} 线/mm` }
        ],
        legend: [
            { label: '参考光', color: '#ef4444', style: 'solid' },
            { label: '物光', color: '#22c55e', style: 'solid' },
            { label: '再现光', color: '#3b82f6', style: 'solid' },
            { label: '记录条纹', color: '#fbbf24', style: 'swatch' }
        ],
        formula: 'I(x) = Aᵣ² + Aₒ² + 2AᵣAₒcos(2πx·Δsinθ/λ)    Λ = λ/|sinθᵣ − sinθₒ|',
        conclusion:
            spacingUm === null
                ? '运行仿真后由引擎给出记录条纹间距与密度。'
                : `两束相干光在干板上形成间距 ${spacingUm.toFixed(2)} μm 的干涉条纹；再现光同时生成原始物光波前。`
    });
    board.drawChrome();

    const plot = board.plot;
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);
    const plateX = plot.x + plot.w * 0.64;
    const plateTop = plot.y + 10;
    const plateH = plot.h - 20;
    const hitY = plateTop + plateH / 2;

    // 干板
    ctx.save();
    ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
    ctx.strokeStyle = isDark ? '#64748b' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.fillRect(plateX, plateTop, 10, plateH);
    ctx.strokeRect(plateX, plateTop, 10, plateH);
    ctx.restore();
    placer.draw(
        '全息干板',
        { x: plateX + 5, y: plateTop },
        { side: 'below', color: board.colors.muted, font: '10px sans-serif' }
    );

    // 两束入射光
    const beamLen = Math.min(plot.w * 0.42, plateX - plot.x - 20);
    const maxRise = hitY - plot.y - 12;
    for (const [angle, color, label, dy] of [
        [thr, '#ef4444', '参考光', -1],
        [tho, '#22c55e', '物光', 1]
    ] as const) {
        const tan = Math.max(1e-6, Math.abs(Math.tan(angle)));
        const dx = Math.max(24, Math.min(beamLen, maxRise / tan));
        const x = plateX - dx;
        const y = hitY - dx * Math.tan(angle);
        drawVector(ctx, {
            from: { x, y },
            to: { x: plateX, y: hitY },
            color,
            label,
            placer,
            labelSide: dy < 0 ? 'above' : 'below',
            labelAtEnd: false,
            width: 2
        });
    }

    // 记录条纹（引擎 record_curve → 干板亮度）
    if (record && record.points.length > 1) {
        const pts = record.points;
        const xMin = pts[0]!.x;
        const xMax = pts[pts.length - 1]!.x;
        const maxI = Math.max(...pts.map(p => p.y), 1e-9);
        for (const p of pts) {
            const y = plateTop + ((p.x - xMin) / Math.max(1e-9, xMax - xMin)) * plateH;
            const norm = Math.max(0, Math.min(1, p.y / maxI));
            const c = Math.round(50 + 205 * norm);
            ctx.fillStyle = `rgb(${c},${Math.round(c * 0.82)},${Math.round(c * 0.4)})`;
            ctx.fillRect(plateX + 1, y, 8, 1.6);
        }
    }

    // 再现光：0 级与前后的 ±1 级
    const orders: Array<{ angle: number; color: string; label: string }> = [
        { angle: 0, color: '#3b82f6', label: '0 级（直射）' },
        { angle: (params.objAngle ?? -10) * (Math.PI / 180), color: '#60a5fa', label: '−1 级（实像）' },
        { angle: -(params.objAngle ?? -10) * (Math.PI / 180), color: '#93c5fd', label: '+1 级（虚像）' }
    ];
    for (const order of orders) {
        drawVector(ctx, {
            from: { x: plateX + 10, y: hitY },
            to: {
                x: plateX + Math.min(plot.w * 0.28, plot.x + plot.w - plateX - 12),
                y: hitY + Math.tan(order.angle) * Math.min(plot.w * 0.28, plot.x + plot.w - plateX - 12)
            },
            color: order.color,
            label: order.label,
            placer,
            labelSide: 'right',
            width: 1.8
        });
    }

    if (!simulationResult) {
        ctx.save();
        ctx.fillStyle = board.colors.muted;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('点击「运行仿真」生成全息记录', plot.x + plot.w / 2, plot.y + plot.h / 2);
        ctx.restore();
    }
}

export function drawTotalInternalReflectionScene(o: WaveOptSceneOptions): void {
    const { ctx, width, height, isDark, params } = o;
    clearScene(ctx, width, height, isDark);
    const n1 = params['n1'] ?? 1.5;
    const n2 = params['n2'] ?? 1.0;
    const angleDeg = params['angle'] ?? 50;
    const mode = Math.round(params['mode'] ?? 1); // 0=普通折射 1=全反射 2=光导纤维
    const fg = isDark ? '#e2e8f0' : '#1e293b';
    const grid = isDark ? '#334155' : '#cbd5e1';

    drawTitle(ctx, '全反射与光导', width, isDark, { size: 18, y: 28 });

    if (mode === 2) {
        // ---- 光导纤维：水平纤芯内的全反射传导 ----
        const fy0 = height * 0.3;
        const fy1 = height * 0.7;
        const fx0 = width * 0.12;
        const fx1 = width * 0.88;
        ctx.fillStyle = isDark ? 'rgba(34,197,94,0.10)' : 'rgba(34,197,94,0.12)';
        ctx.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
        ctx.strokeStyle = grid;
        ctx.lineWidth = 2;
        ctx.strokeRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
        const cy = (fy0 + fy1) / 2;
        const phi = (angleDeg * Math.PI) / 180;
        let x = fx0;
        let y = cy;
        const dx = Math.cos(phi);
        let dy = Math.sin(phi);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        const stepLen = 4;
        for (let i = 0; i < 4000; i++) {
            x += dx * stepLen;
            y += dy * stepLen;
            if (y <= fy0) {
                y = fy0;
                dy = -dy;
            } else if (y >= fy1) {
                y = fy1;
                dy = -dy;
            }
            ctx.lineTo(x, y);
            if (x >= fx1) break;
        }
        ctx.stroke();
        arrowHead(ctx, fx0, cy, fx0 + Math.cos(phi) * 30, cy + Math.sin(phi) * 30, 10, '#f59e0b');
        ctx.fillStyle = fg;
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`纤芯 n₁=${n1.toFixed(2)}  /  包层 n₂=${n2.toFixed(2)}`, 12, height - 40);
        ctx.fillText(`入射角 φ=${angleDeg.toFixed(0)}° → 全反射在芯-包层界面上传导`, 12, height - 22);
        drawHud(
            ctx,
            isDark,
            [
                { label: 'n₁(芯)', value: n1.toFixed(2) },
                { label: 'n₂(包层)', value: n2.toFixed(2) },
                { label: 'φ', value: `${angleDeg.toFixed(0)}°` }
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
        return;
    }

    // ---- 界面折射 / 全反射 ----
    const cx = width / 2;
    const cy = height / 2;
    const scale = Math.min(width, height) * 0.34;
    const math = (x: number, y: number): [number, number] => [cx + x * scale, cy - y * scale];

    // 两种介质
    ctx.fillStyle = isDark ? 'rgba(56,189,248,0.08)' : 'rgba(56,189,248,0.10)';
    ctx.fillRect(0, 0, width, cy);
    ctx.fillStyle = isDark ? 'rgba(168,85,247,0.08)' : 'rgba(168,85,247,0.10)';
    ctx.fillRect(0, cy, width, height - cy);

    // 界面
    ctx.strokeStyle = grid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const [lx, ly] = math(-2, 0);
    const [rx, ry] = math(2, 0);
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    // 法线
    ctx.strokeStyle = grid;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    const [nx0, ny0] = math(0, 1.6);
    const [nx1, ny1] = math(0, -1.6);
    ctx.moveTo(nx0, ny0);
    ctx.lineTo(nx1, ny1);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = fg;
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`介质1  n₁=${n1.toFixed(2)}`, 12, 20);
    ctx.fillText(`介质2  n₂=${n2.toFixed(2)}`, 12, height - 12);

    const th1 = (angleDeg * Math.PI) / 180;
    const critical = n1 > n2 ? Math.asin(Math.min(1, n2 / n1)) : NaN;
    const hit = math(0, 0);

    // 入射光线 (自左上射向界面)
    const L = 2.2;
    const start = math(-L * Math.sin(th1), L * Math.cos(th1));
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(start[0], start[1]);
    ctx.lineTo(hit[0], hit[1]);
    ctx.stroke();
    arrowHead(ctx, start[0], start[1], hit[0], hit[1], 11, '#f59e0b');

    const isTIR = mode === 1 || (n1 > n2 && !isNaN(critical) && th1 > critical);
    if (isTIR) {
        const end = math(L * Math.sin(th1), L * Math.cos(th1)); // 反射回介质1 (向上)
        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(hit[0], hit[1]);
        ctx.lineTo(end[0], end[1]);
        ctx.stroke();
        arrowHead(ctx, hit[0], hit[1], end[0], end[1], 11, '#ef4444');
        const critDeg = isNaN(critical) ? 0 : (critical * 180) / Math.PI;
        drawHud(
            ctx,
            isDark,
            [
                { label: '入射角 θ₁', value: `${angleDeg.toFixed(0)}°` },
                { label: '临界角 θc', value: `${critDeg.toFixed(1)}°` },
                { label: '现象', value: '全反射' }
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
        drawInfoBar(ctx, width, height, `θ₁ > θc → 光全部反射回光密介质 (光导/全反射棱镜原理)`, isDark, {
            height: 22,
            yOffset: 34
        });
    } else {
        const sinTh2 = Math.min(1, (n1 * Math.sin(th1)) / Math.max(1e-6, n2));
        const th2 = Math.asin(sinTh2);
        const end = math(L * Math.sin(th2), -L * Math.cos(th2)); // 折射入介质2 (向下)
        ctx.strokeStyle = '#22c55e';
        ctx.beginPath();
        ctx.moveTo(hit[0], hit[1]);
        ctx.lineTo(end[0], end[1]);
        ctx.stroke();
        arrowHead(ctx, hit[0], hit[1], end[0], end[1], 11, '#22c55e');
        drawHud(
            ctx,
            isDark,
            [
                { label: '入射角 θ₁', value: `${angleDeg.toFixed(0)}°` },
                { label: '折射角 θ₂', value: `${((th2 * 180) / Math.PI).toFixed(0)}°` },
                { label: '现象', value: '折射' }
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
        drawInfoBar(ctx, width, height, `n₁sinθ₁ = n₂sinθ₂ (斯涅尔定律)`, isDark, { height: 22, yOffset: 34 });
    }
}
