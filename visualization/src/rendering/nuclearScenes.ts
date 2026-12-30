/**
 * 选必三「量子/原子核」场景渲染模块
 *
 * 包含 3 个可视化场景：
 *   1. drawAlphaScatteringScene   — α 粒子卢瑟福散射 (核 + 引擎示意径迹)
 *   2. drawDecayStatisticsScene   — 衰变统计规律 (泊松直方图 + 高斯拟合 + 衰变动画)
 *   3. drawFissionChainScene      — 裂变链式反应 (级联树 + U-235 核 + 200 MeV 标注)
 *
 * 设计原则 (沿用 waveOptScenes.ts / chapter2Scenes.ts):
 *   - 纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 *   - 每个场景函数负责完整渲染 (背景 + 动态元素 + HUD)
 *   - 与 SimulationCanvas 中 drawCollisionScene / drawSpringScene 风格一致
 *
 * 引用 sceneId (来自 sceneRegistry.ts):
 *   - 'alpha-scattering'  — 选必三 第五章 α 粒子散射实验 (Z=79, MeV量级)
 *   - 'decay-statistics'  — 选必三 第五章 衰变统计规律 (泊松→高斯)
 *   - 'fission-chain'     — 选必三 第五章 裂变链式反应 (k 临界/超临界/次临界)
 */

import { chartsOf } from 'physics-core';
import type { SimulationResult } from 'physics-core';
import { E_CHARGE } from './constants';
import { getFrame, formatPlaybackClock } from '../utils/frameUtils';
import { getPlaybackPlan } from '../scientific/playbackPlan';
import { createBoardLayout } from './boardLayout';
import { roundRectPath, clearScene, drawTitle, drawHud, drawArrow, drawGlowCircle } from './renderingUtils';

// ========== 共享类型 ==========

export interface NuclearSceneOptions {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    isDark: boolean;
    params: Record<string, number>;
    simulationResult: SimulationResult | null;
    currentTime: number;
}

// ========== 共享工具函数 (基础绘制已迁移至 renderingUtils) ==========

/**
 * 从引擎读 α 散射碰撞参数 k (fm)。
 *
 * 引擎 alpha-scattering 模型 maxValues.k 为真源 (k=2·Z·e²/(E·5.0));
 * 无引擎结果或数值非法时返回 null, 由调用方回退本地公式。
 *
 * 单一真源契约 (#20) 由 single-source-contract.test.ts 锁定。
 */
export function readEngineAlphaK(result: SimulationResult | null): number | null {
    const v = (result?.diagnostics?.maxValues as { k?: number } | undefined)?.k;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
    return null;
}

/**
 * 星空背景 (云室径迹场景氛围). 在 clearScene 后调用.
 */
function drawStarfield(ctx: CanvasRenderingContext2D, w: number, h: number, isDark: boolean, n = 24): void {
    ctx.fillStyle = isDark ? 'rgba(148,163,184,0.6)' : 'rgba(100,116,139,0.45)';
    // 伪随机 (固定种子, 每帧一致)
    const seeded = (i: number) => {
        const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
        return v - Math.floor(v);
    };
    for (let i = 0; i < n; i++) {
        const x = seeded(i) * w;
        const y = seeded(i + 100) * h;
        const r = 0.6 + seeded(i + 200) * 1.0;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
}

// =====================================================================
// 场景 1: α 粒子卢瑟福散射
// =====================================================================

/**
 * α 散射：入射/出射段和当前粒子都消费同一条引擎示意径迹。
 * 画面使用 fm 的统一缩放，播放时间是演示时间，不代表微观飞行时长。
 */
export function drawAlphaScatteringScene(o: NuclearSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult, currentTime } = o;
    clearScene(ctx, w, h, isDark);
    drawStarfield(ctx, w, h, isDark, 30);

    const E_MeV = simulationResult?.diagnostics.maxValues.E_MeV ?? params['alphaEnergy'] ?? 5;
    const Z = simulationResult?.diagnostics.maxValues.Z ?? params['targetZ'] ?? 79;
    // 无引擎结果时保留公式预览；不凭空生成测量数据或径迹。
    const k = readEngineAlphaK(simulationResult) ?? (2 * Z * 1.44) / (E_MeV * 5.0);
    const tracks = simulationResult?.trajectories ?? [];
    const hist = simulationResult ? chartsOf(simulationResult, 'alpha-scattering')?.x_t : undefined;
    const total = hist?.points.reduce((sum, point) => sum + point.y, 0);
    // 总时长与播放控件同源: 优先读结果元数据里的播放计划, 无计划时回退轨迹末点。
    const duration = getPlaybackPlan(simulationResult)?.durationS ?? tracks[0]?.at(-1)?.t;
    const clock = formatPlaybackClock(currentTime, duration);
    const board = createBoardLayout(ctx, w, h, isDark, {
        title: 'α 粒子卢瑟福散射',
        subtitle: '引擎示意径迹（非实际飞行时间）',
        readouts: [
            { label: 'Eₖ', value: `${E_MeV.toFixed(1)} MeV` },
            { label: 'Z', value: String(Z) },
            { label: 'k', value: `${k.toFixed(2)} fm` },
            { label: 'N', value: total == null ? '暂无结果' : String(total) },
            { label: 't', value: clock === 't = —' ? '—' : clock.slice(4) }
        ],
        legend: [
            { label: '入射段', color: '#60a5fa', style: 'dashed' },
            { label: '出射段', color: '#60a5fa', style: 'solid' },
            { label: '当前粒子', color: '#22c55e', style: 'swatch' }
        ],
        // 板书公式与引擎同口径：引擎 k = 2Ze²/(4πε₀·5Eₖ)（5 为模型固定系数），
        // 并把当前引擎值直接代入公式行，避免公式自算与同屏读数互相矛盾（P2 回归）。
        formula: `θ = 2·arctan(k/b)    k = 2Ze²/(4πε₀·5Eₖ) = ${k.toFixed(2)} fm`,
        conclusion:
            '绝大多数 α 粒子几乎不偏转，少数发生大角度偏转甚至反弹 —— 说明原子内部存在体积很小、集中正电荷的核。'
    });
    board.drawChrome();

    const plot = board.plot;
    const points = tracks.flat();
    const left = Math.min(0, ...points.map(p => p.position.x));
    const right = Math.max(0, ...points.map(p => p.position.x));
    const low = Math.min(0, ...points.map(p => p.position.y));
    const high = Math.max(0, ...points.map(p => p.position.y));
    const spanX = Math.max(1, right - left);
    const spanY = Math.max(1, high - low);
    const scale = Math.min((plot.w - 40) / spanX, (plot.h - 40) / spanY);
    const sx = (x: number) => plot.x + plot.w / 2 + (x - (left + right) / 2) * scale;
    const sy = (y: number) => plot.y + plot.h / 2 - (y - (low + high) / 2) * scale;

    // 核发光是装饰动画豁免；位置始终与引擎坐标原点一致。
    drawGlowCircle(ctx, sx(0), sy(0), 12, '#ef4444', 0.7 + 0.3 * Math.sin(currentTime * 2.2));
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('核', sx(0), sy(0));
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const colors = ['#4ade80', '#60a5fa', '#a78bfa', '#fb923c', '#f472b6'];

    tracks.forEach((track, index) => {
        if (track.length < 2) return;
        const color = colors[index % colors.length]!;
        // 模型在演示中点转向；两段的连接点从同一轨迹读取。
        const pivot = Math.floor((track.length - 1) / 2);
        const start = track[0]!.position;
        const bend = track[pivot]!.position;
        const end = track.at(-1)!.position;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx(start.x), sy(start.y));
        for (let i = 1; i <= pivot; i++) {
            const point = track[i]!.position;
            ctx.lineTo(sx(point.x), sy(point.y));
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(sx(bend.x), sy(bend.y));
        for (let i = pivot + 1; i < track.length; i++) {
            const point = track[i]!.position;
            ctx.lineTo(sx(point.x), sy(point.y));
        }
        ctx.stroke();
        const beforeEnd = track[track.length - 2]!.position;
        if (Math.hypot(end.x - beforeEnd.x, end.y - beforeEnd.y) > 0)
            drawArrow(ctx, sx(beforeEnd.x), sy(beforeEnd.y), sx(end.x), sy(end.y), color);

        const frame = getFrame(simulationResult, currentTime, index);
        if (frame) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(sx(frame.position.x), sy(frame.position.y), 4, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    if (!tracks.length) {
        ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('暂无引擎径迹', plot.x + plot.w / 2, plot.y + plot.h / 2);
        ctx.textAlign = 'left';
    }
}

// =====================================================================
// 场景 2: 衰变统计规律 (泊松→高斯)
// =====================================================================

/**
 * 绘制衰变统计规律场景.
 *   - 上方: 计数的泊松直方图 (charts.x_t: x=计数 N, y=频数) + 高斯拟合曲线 (charts.y_t)
 *   - 下方: 当前第 N=0,1,2,... 个样本动画 (动画流畅示意采样)
 *   - 左侧: 参数 (N̄, σ, nTrials) HUD
 *   - 顶部中央: 标题 + 期望值 λ=...
 *
 * 物理公式不变: P(N) = λ^N·e^(-λ)/N!,  σ=√λ
 */
export function drawDecayStatisticsScene(o: NuclearSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult, currentTime } = o;
    clearScene(ctx, w, h, isDark);

    const stats = simulationResult?.diagnostics.maxValues;
    const meanCount = stats?.lambda ?? params['meanCount'] ?? 50;
    const nTrials = stats?.nTrials ?? params['nTrials'] ?? 1000;
    const sigma = stats?.sigma ?? Math.sqrt(meanCount);

    // 布局
    const titleH = 36;
    const chartPad = 24;
    const chartX = chartPad + 60;
    const chartY = titleH + 30;
    const chartW = w - chartX - chartPad - 70;
    const chartH = h * 0.55;

    // --- 标题 ---
    drawTitle(ctx, '衰变统计规律 (泊松→高斯)', w, isDark, { size: 18, y: 28 });

    // --- 直方图背景 ---
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.55)' : 'rgba(248,250,252,0.7)';
    roundRectPath(ctx, chartX - 10, chartY - 8, chartW + 70, chartH + 30, 8);
    ctx.fill();
    ctx.strokeStyle = isDark ? '#334155' : '#e2e8f0';
    ctx.lineWidth = 1;
    roundRectPath(ctx, chartX - 10, chartY - 8, chartW + 70, chartH + 30, 8);
    ctx.stroke();

    // 轴
    const axisY = chartY + chartH;
    ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY);
    ctx.lineTo(chartX, axisY);
    ctx.lineTo(chartX + chartW, axisY);
    ctx.stroke();

    // 数据获取
    const decayCharts = simulationResult ? chartsOf(simulationResult, 'decay-statistics') : undefined;
    const histChart = decayCharts?.x_t;
    const fitChart = decayCharts?.y_t;
    const histPoints = histChart?.points ?? [];
    const fitPoints = fitChart?.points ?? [];

    // X 轴范围 (按实际数据)
    let xMax = Math.max(...histPoints.map(p => p.x), Math.ceil(meanCount * 2));
    if (xMax < 10) xMax = 10;
    const yMax = Math.max(...histPoints.map(p => p.y + 1), ...fitPoints.map(p => p.y + 1), 1);

    // 坐标映射
    const sx = (xv: number) => chartX + (xv / xMax) * chartW;
    const sy = (yv: number) => axisY - (yv / yMax) * chartH;

    // Y 轴刻度
    ctx.font = '10px monospace';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
        const yv = (yMax * i) / 4;
        const py = sy(yv);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.15)' : 'rgba(100,116,139,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(chartX, py);
        ctx.lineTo(chartX + chartW, py);
        ctx.stroke();
        ctx.fillText(yv.toFixed(0), chartX - 6, py);
    }
    ctx.textBaseline = 'alphabetic';

    // X 轴刻度
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xStep = Math.max(5, Math.ceil(xMax / 50) * 5);
    for (let xi = 0; xi <= xMax; xi += xStep) {
        const px = sx(xi);
        if (px > chartX + chartW) break;
        ctx.fillText(xi.toFixed(0), px, axisY + 6);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // --- 直方图柱 ---
    const barW = (chartW / (xMax + 1)) * 0.8;
    for (const p of histPoints) {
        if (p.x > xMax || p.y <= 0) continue;
        const px = sx(p.x);
        const top = sy(p.y);
        const bh = axisY - top;
        const grad = ctx.createLinearGradient(px, top, px, axisY);
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(1, '#0284c7');
        ctx.fillStyle = grad;
        ctx.fillRect(px, top, barW, bh);
    }

    // --- 高斯曲线 ---
    if (fitPoints.length > 1) {
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < fitPoints.length; i++) {
            const p = fitPoints[i]!;
            if (p.x > xMax) break;
            const px = sx(p.x);
            const py = sy(p.y);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.lineJoin = 'miter';

        // 高斯曲线标签
        ctx.fillStyle = '#f97316';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('高斯拟合', chartX + chartW - 80, chartY + 14);
    }

    // --- λ 标注竖线 ---
    const meanX = sx(meanCount);
    if (meanX >= chartX && meanX <= chartX + chartW) {
        ctx.strokeStyle = isDark ? '#ef4444' : '#dc2626';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(meanX, chartY);
        ctx.lineTo(meanX, axisY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`N̄ = ${meanCount}`, meanX, chartY - 4);
    }
    ctx.textAlign = 'left';

    // --- 标准差 ±σ 区域 (半透明高亮) ---
    if (meanCount - sigma > 0) {
        const sx1 = sx(Math.max(0, meanCount - sigma));
        const sx2 = sx(meanCount + sigma);
        ctx.fillStyle = isDark ? 'rgba(251,191,36,0.15)' : 'rgba(245,158,11,0.12)';
        ctx.fillRect(sx1, chartY, sx2 - sx1, chartH);
        ctx.fillStyle = isDark ? '#fbbf24' : '#d97706';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`±σ (${sigma.toFixed(1)})`, (sx1 + sx2) / 2, axisY - 6);
    }
    ctx.textAlign = 'left';

    // --- 轴标签 ---
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('衰变计数 N', chartX + chartW / 2, axisY + 24);
    ctx.save();
    ctx.translate(14, chartY + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('频数', 0, 0);
    ctx.restore();
    ctx.textAlign = 'left';

    // --- 底部: 计数动画---
    /**
     * 采样进度条/闪烁点: 纯装饰动画, 豁免单一真源 (见 #20)。
     * 直方图与高斯拟合已读引擎 charts.x_t/y_t; 进度仅为蒙特卡洛采样示意。
     */
    const animY = chartY + chartH + chartPad + 20;
    const animH = h - animY - 40;
    if (animH > 30) {
        ctx.font = '11px sans-serif';
        ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
        ctx.fillText('当前采样计数 (蒙特卡洛实时演示)', chartX, animY);
        // 用一个闪烁圆表示当前采样中
        const blink = (currentTime * 4) % 1;
        const dotColor = blink < 0.5 ? '#ef4444' : '#fbbf24';
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(chartX + 280, animY - 4, 5, 0, Math.PI * 2);
        ctx.fill();
        // 进度条
        const barX = chartX + 300;
        const barW2 = 140;
        const progress = (currentTime * 0.4) % 1;
        ctx.fillStyle = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(100,116,139,0.15)';
        roundRectPath(ctx, barX, animY - 8, barW2, 12, 4);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        roundRectPath(ctx, barX, animY - 8, barW2 * progress, 12, 4);
        ctx.fill();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.font = '10px sans-serif';
        ctx.fillText(`${(progress * 100).toFixed(0)}%`, barX + barW2 + 8, animY);
    }

    // --- HUD ---
    drawHud(
        ctx,
        isDark,
        [
            { label: 'λ (= N̄)', value: `${meanCount}` },
            { label: 'σ (= √λ)', value: sigma.toFixed(2) },
            { label: 'n 试验', value: `${nTrials}` },
            { label: '分布', value: meanCount < 20 ? '泊松' : '高斯' }
        ],
        { boxW: 200, lineH: 16 }
    );

    // 底部公式
    const formulaText = `P(N) = λ^N·e^(-λ)/N!   σ = √λ`;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    const ftw = ctx.measureText(formulaText).width;
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.8)';
    roundRectPath(ctx, w / 2 - ftw / 2 - 8, h - 32, ftw + 16, 20, 4);
    ctx.fill();
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText(formulaText, w / 2, h - 18);
    ctx.textAlign = 'left';
}

// =====================================================================
// 场景 3: 核裂变链式反应
// =====================================================================

/**
 * 绘制裂变链式反应场景.
 *   - 树状级联: 中子 n 撞击 U-235 → 2-3 新中子 + 两个碎片
 *   - 递归布局到 generations 层
 *   - 临界条件判别 (k=1 临界 / k>1 超临界 / k<1 次临界) + 状态标签
 *   - 闪烁发光 + 放射线效果
 *   - HUD: k 因子、代数、当前裂变总数、E ≈ 200 MeV/次
 */
export function drawFissionChainScene(o: NuclearSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult, currentTime } = o;
    clearScene(ctx, w, h, isDark);
    drawStarfield(ctx, w, h, isDark, 20);

    const k = params['multiplicationFactor'] ?? 1.0;
    const genMax = params['generations'] ?? 10;

    // --- 标题 ---
    const statusText = Math.abs(k - 1) < 1e-6 ? '临界 (k=1)' : k > 1 ? '超临界 (k>1)' : '次临界 (k<1)';
    const statusColor = Math.abs(k - 1) < 1e-6 ? '#fbbf24' : k > 1 ? '#ef4444' : '#22c55e';
    drawTitle(ctx, '核裂变链式反应', w, isDark, { size: 18, y: 28 });

    // 状态徽章
    ctx.font = 'bold 13px sans-serif';
    const stw = ctx.measureText(statusText).width;
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.85)';
    roundRectPath(ctx, w - stw - 28, 8, stw + 20, 22, 4);
    ctx.fill();
    ctx.fillStyle = statusColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(statusText, w - 18, 23);
    ctx.textAlign = 'left';

    // 计算实际可达代数 (受屏幕高度约束)
    const maxDepth = Math.min(genMax, 8); // 最多画 8 层以免溢出
    const titleH = 40;
    const bottomInfo = 36;
    const treeTop = titleH + 16;
    const treeH = h - treeTop - bottomInfo;
    const levelH = treeH / (maxDepth + 1);

    // --- 数据: 每代中子数 ---
    const chartFission = simulationResult?.charts?.x_t;
    const chartCum = simulationResult?.charts?.y_t;
    const neuPerGen: number[] = [];
    if (chartFission && chartFission.points.length > 0) {
        for (const pt of chartFission.points) {
            if (pt.x <= maxDepth) neuPerGen[Math.round(pt.x)] = pt.y;
        }
    }
    if (neuPerGen.length === 0) {
        // 退化解析计算
        for (let g = 0; g <= maxDepth; g++) {
            neuPerGen[g] = Math.pow(k, g);
        }
    }
    const Nfinal = neuPerGen[maxDepth] ?? Math.pow(k, maxDepth);

    // --- 递归绘制级联树 ---
    // 存储每个 (g, idx) 位置的[U235 中心坐标]，方便画连接
    const nucleusPositions: Array<Array<{ x: number; y: number }>> = [];

    // 根 (起始中子)
    const rootX = w * 0.15;
    const rootY = treeTop + levelH * 0.5;

    // 绘制起始中子
    const startPulse = 0.6 + 0.4 * Math.sin(currentTime * 3);
    drawGlowCircle(ctx, rootX, rootY, 8, '#22d3ee', startPulse);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('n', rootX, rootY);
    ctx.textBaseline = 'alphabetic';

    // 第 0 代 U235 (被撞击的那个)
    const firstUX = w * 0.35;
    const firstUY = rootY;
    nucleusPositions.push([{ x: firstUX, y: firstUY }]);

    // 入射中子连线
    drawArrow(ctx, rootX + 8, rootY, firstUX - 18, firstUY, '#22d3ee');

    // 递归布局: 每代 g 的第 j 个 U235 → 下一代的 children
    function drawU235(x: number, y: number, isActive: boolean): void {
        const r = isActive ? 18 + 4 * Math.sin(currentTime * 5) : 16;
        const fade = isActive ? 1 : 0.75;
        ctx.globalAlpha = fade;
        drawGlowCircle(ctx, x, y, r, isActive ? '#f97316' : '#f59e0b', 0.5 + 0.3 * Math.sin(currentTime * 3 + x));
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('U', x, y);
        ctx.textBaseline = 'alphabetic';
        ctx.globalAlpha = 1;
    }

    function drawFragment(x: number, y: number, color: string, label: string): void {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y);
        ctx.textBaseline = 'alphabetic';
    }

    // 绘制第 0 代 U235
    /**
     * 裂变树激活相位/发光脉冲: 纯装饰动画, 豁免单一真源 (见 #20)。
     *
     * 引擎 fission-chain 输出每代中子数 (charts.x_t) + 累计裂变 (charts.y_t),
     * 无逐节点屏幕坐标输出; activationPhase 仅为级联点亮的视觉时序,
     * 每代中子数 N_g 已读引擎 (neuPerGen), 无结果回退 k^g。
     */
    const activationPhase = (currentTime * 0.6) % (genMax + 2);
    drawU235(firstUX, firstUY, activationPhase < 1);

    // 计算每代位置 (伪树)
    function layoutGeneration(g: number): Array<{ x: number; y: number }> {
        const nodes: Array<{ x: number; y: number }> = [];
        if (g <= 0) return nucleusPositions[0] ?? [];
        const parent = nucleusPositions[g - 1] ?? [];
        if (parent.length === 0) return [];
        // 当代预计节点数 (画上限 12 子节点以免爆屏)
        // 简化: 假设 k 等于每核释放的中子数 (这里是常数 k 的中位值)
        const kEffective = Math.max(1, Math.min(3, Math.round(k)));
        let idx = 0;
        for (const pNode of parent) {
            if (idx >= 32) break; // 全局上限
            for (let c = 0; c < kEffective && idx < 32; c++) {
                const spread = levelH * 0.7;
                const yOff = (c - (kEffective - 1) / 2) * spread + (((idx * 37) % 11) - 5);
                const yPos = Math.max(treeTop + 10, Math.min(h - bottomInfo - 20, pNode.y + yOff));
                const xFrac = 0.4 + (g / (genMax + 1)) * 0.5;
                nodes.push({ x: Math.min(w * 0.92, w * xFrac + (idx % 3) * 24), y: yPos });
                idx++;
            }
        }
        return nodes;
    }

    // 预计算各代位置
    for (let g = 1; g <= maxDepth; g++) {
        nucleusPositions[g] = layoutGeneration(g);
    }

    // 绘制各代
    for (let g = 1; g <= maxDepth; g++) {
        const nodes = nucleusPositions[g] ?? [];
        if (nodes.length === 0) continue;
        const isActive = activationPhase >= g && activationPhase < g + 1;
        // 从父位置画连接线 + 中子点标记 + 碎片
        const parents = nucleusPositions[g - 1] ?? [];
        if (parents.length === 0) continue;

        for (let i = 0; i < nodes.length; i++) {
            const child = nodes[i]!;
            const parent = parents[i % parents.length]!;

            // 中子连接
            const midX = (parent.x + child.x) / 2;
            const midY = (parent.y + child.y) / 2;
            drawArrow(ctx, parent.x + 18, parent.y, child.x - 18, child.y, '#22d3ee');
            // 中点 'n'
            ctx.fillStyle = '#67e8f9';
            ctx.font = '9px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('n', midX, midY - 6);
            ctx.textBaseline = 'alphabetic';

            // 裂变碎片 (仅当在激活阶段显示)
            if (isActive) {
                const fragR = 16;
                const fragAngle = Math.atan2(child.y - parent.y, child.x - parent.x) + Math.PI / 2;
                const f1x = child.x + fragR * Math.cos(fragAngle);
                const f1y = child.y + fragR * Math.sin(fragAngle);
                const f2x = child.x - fragR * Math.cos(fragAngle);
                const f2y = child.y - fragR * Math.sin(fragAngle);
                drawFragment(f1x, f1y, '#3b82f6', 'Ba');
                drawFragment(f2x, f2y, '#22c55e', 'Kr');
            }
        }

        // 批量绘制 U235
        for (const node of nodes) {
            drawU235(node.x, node.y, isActive);
        }
    }

    // --- 底部信息栏 ---
    const bottomY = h - bottomInfo;
    // 累计裂变总数
    let totalFissions = Nfinal;
    if (chartCum && chartCum.points.length > 0) {
        const lastPt = chartCum.points[chartCum.points.length - 1];
        totalFissions = lastPt ? lastPt.y : totalFissions;
    }
    const E_total_MeV = totalFissions * 200;
    const E_MJ = E_total_MeV * E_CHARGE; // 1 MeV = 1.602e-13 J = 1.602e-19 MJ

    const infoRows = [
        `k = ${k.toFixed(2)}`,
        `gen = ${genMax}`,
        `N_final = ${Nfinal.toFixed(0)}`,
        `N_fis = ${totalFissions.toFixed(0)}`,
        `E ≈ ${E_MJ.toExponential(1)} MJ`
    ];
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    infoRows.forEach((r, i) => {
        const x = 16 + i * 130;
        ctx.fillStyle = isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.8)';
        roundRectPath(ctx, x, bottomY - 2, 122, 18, 3);
        ctx.fill();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.fillText(r, x + 8, bottomY + 11);
    });

    // --- 闪烁脉冲: 触发效果 ---
    if (Math.abs(k - 1) < 1e-6) {
        // 临界: 底部稳定脉冲
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('⚡ 临界链式反应自持', w - 180, bottomY + 4);
    } else if (k > 1) {
        const pulse = 0.4 + 0.6 * Math.sin(currentTime * 6);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('⚠ 超临界! 指数增长', w - 180, bottomY + 4);
        ctx.globalAlpha = 1;
    } else {
        ctx.fillStyle = '#22c55e';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('次临界: 反应衰减', w - 180, bottomY + 4);
    }
    ctx.textAlign = 'left';

    // --- HUD ---
    const lastU = nucleusPositions[maxDepth]?.[0];
    const nOnScreen = lastU ? (neuPerGen[maxDepth]?.toFixed(0) ?? '—') : '—';
    drawHud(
        ctx,
        isDark,
        [
            { label: 'k (增殖因子)', value: k.toFixed(2) },
            { label: '当前代数', value: `${maxDepth}` },
            { label: 'N_本代中子', value: nOnScreen },
            { label: '状态', value: statusText.split(' ')[0] ?? '' }
        ],
        { boxW: 200, lineH: 16 }
    );

    // 底部公式
    const formulaText = 'N_g = N₀·k^g    U-235 + n → 碎片 + (2~3)n  + ~200 MeV';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    const ftw = ctx.measureText(formulaText).width;
    ctx.fillStyle = isDark ? 'rgba(14,165,233,0.85)' : 'rgba(2,132,199,0.85)';
    roundRectPath(ctx, w / 2 - ftw / 2 - 8, h - 16, ftw + 16, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(formulaText, w / 2, h - 5);
    ctx.textAlign = 'left';
}
