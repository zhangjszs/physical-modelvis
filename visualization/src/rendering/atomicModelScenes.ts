/**
 * 近代物理场景渲染模块 — 选必三 第四章 原子结构
 *
 * 场景列表：
 *   - drawBohrScene
 *   - drawBohrOrbitScene
 *
 * 设计原则：纯函数 + 屏幕坐标, 零依赖 React/Zustand/CoordinateTransformer
 */
import type { SimulationResult } from 'physics-core';
import { chartsOf } from 'physics-core';
import { clearScene, drawTitle, drawBoardValues, drawGlowCircle } from './renderingUtils';
import { createBoardLayout } from './boardLayout';
import { createLabelPlacer } from './boardKit';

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

/**
 * 玻尔半径 a₀ (nm)
 *
 * 独立物理常数(H⁻ 基态轨道半径), 无法由能级数据 Eₙ=E₁/n² 反推 —— 需额外给出 E₁。
 * 像素半径的**动画驱动量**已改读引擎能级(见 readEngineOrbitRadii);
 * 此常量仅用于 HUD 的**展示文本**(a₀ / r₁ / r_max 的 nm 数值)。
 */
const BOHR_RADIUS_NM = 0.0529;

/**
 * 从引擎能级数据推出各量子数 n 的轨道半径 (像素)。
 *
 * 玻尔模型: Eₙ = E₁/n² (引擎 charts.x_t 给出 (n, E) 点), 而 rₙ = a₀·n²,
 * 故 r ∝ 1/|Eₙ|。取基准半径 baseR 对应最内层, 按 1/|E| 之比缩放。
 *
 * @returns (n) => 像素半径; 无引擎数据或数据不可用时返回 null, 由调用方回退
 *
 * 单一真源契约 (#30) 由 single-source-contract.test.ts 的 bohr-orbit 用例锁定。
 */
export function readEngineOrbitRadii(result: SimulationResult | null): ((n: number) => number) | null {
    // 引擎键名 x_t 对应语义"能级图" (n, E) —— 见 bohr.ts 的 charts: { x_t: energyDiagram }
    const series = result ? chartsOf(result, 'bohr-model')?.x_t : undefined;
    const points = series?.points;
    if (!points || points.length === 0) return null;

    // n → |E| (eV); 引擎返回的是带符号能量, 取绝对值
    const absE = new Map<number, number>();
    for (const p of points) {
        const n = Math.round(p.x);
        if (!Number.isFinite(p.y) || p.y === 0) continue;
        absE.set(n, Math.abs(p.y));
    }
    const inner = absE.get(1);
    if (inner === undefined || !(inner > 0)) return null;

    // 基准: 最内层 n=1 半径 14 px (沿用既有视觉比例)
    const BASE_R = 14;
    return (n: number): number => {
        const e = absE.get(n);
        if (e === undefined) return BASE_R;
        // r ∝ 1/|E|
        return BASE_R * (inner / e);
    };
}

/**
 * 从引擎能级数据读各主量子数 n 的能量 E (eV, 带符号)。
 *
 * 供 drawBohrScene 能级标注 / 跃迁 ΔE 与 drawBohrOrbitScene 右侧跃迁说明消费;
 * 无引擎数据或数据不可用时返回 null, 由调用方回退玻尔公式。
 *
 * 单一真源契约 (#31) 由 single-source-contract.test.ts 的 bohr 用例锁定。
 */
export function readEngineBohrLevels(result: SimulationResult | null): Map<number, number> | null {
    // 引擎键名 x_t 对应语义"能级图" (n, E) —— 见 bohr.ts 的 charts: { x_t: energyDiagram }
    const series = result ? chartsOf(result, 'bohr-model')?.x_t : undefined;
    const points = series?.points;
    if (!points || points.length === 0) return null;

    const levels = new Map<number, number>();
    for (const p of points) {
        const n = Math.round(p.x);
        if (!Number.isFinite(p.y)) continue;
        levels.set(n, p.y);
    }
    if (!levels.has(1) || levels.size === 0) return null;
    return levels;
}

function wavelengthToColor(nm: number): string {
    if (nm < 380) return '#7c3aed';
    if (nm > 750) return '#7f1d1d';
    if (nm >= 620) return '#ff3647';
    if (nm >= 590) return '#ff922b';
    if (nm >= 560) return '#facc15';
    if (nm >= 500) return '#34d399';
    if (nm >= 480) return '#22d3ee';
    return nm >= 425 ? '#6574ff' : '#a855f7';
}

export function drawBohrScene(o: ModernSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, simulationResult } = o;
    const seriesNum = params['seriesB'] ?? 1;
    const maxN = Math.max(3, Math.round(params['maxN'] ?? 6));
    const n1 = seriesNum === 0 ? 1 : seriesNum === 2 ? 3 : 2;
    const seriesName = seriesNum === 0 ? '赖曼系（紫外）' : seriesNum === 2 ? '帕邢系（红外）' : '巴尔末系（可见）';
    const seriesColor = seriesNum === 0 ? COL.purple : seriesNum === 2 ? COL.orange : COL.green;
    const engineLevels = readEngineBohrLevels(simulationResult);
    const E = (n: number) => engineLevels?.get(n) ?? -13.6 / (n * n);
    const engineSpectrum = simulationResult ? chartsOf(simulationResult, 'bohr-model')?.y_t?.points : undefined;
    const Rydberg = 1.097e7;
    const lambdaNmFor = (n2: number): number => {
        const y = engineSpectrum?.[n2 - n1 - 1]?.y;
        if (typeof y === 'number' && Number.isFinite(y)) return y;
        return (1 / (Rydberg * (1 / (n1 * n1) - 1 / (n2 * n2)))) * 1e9;
    };
    const mv = simulationResult?.diagnostics?.maxValues;
    const visibleLines = typeof mv?.['visibleLineCount'] === 'number' ? mv['visibleLineCount'] : null;

    const board = createBoardLayout(ctx, w, h, isDark, {
        title: '玻尔氢原子模型：能级与发射光谱',
        subtitle: `线系：${seriesName} · n₁ = ${n1} · n_max = ${maxN}`,
        readouts: [
            { label: 'n₁', value: String(n1) },
            { label: 'n_max', value: String(maxN) },
            { label: '谱线', value: `${maxN - n1} 条` },
            { label: 'E₁', value: `${E(1).toFixed(2)} eV` },
            { label: '可见谱线', value: visibleLines === null ? '—' : `${visibleLines} 条`, color: seriesColor }
        ],
        legend: [
            { label: '能级 Eₙ', color: '#94a3b8', style: 'solid' },
            { label: '跃迁', color: seriesColor, style: 'dashdot' },
            { label: '发射光谱', color: '#fbbf24', style: 'swatch' }
        ],
        formula: 'Eₙ = E₁/n²    ΔE = hc/λ    1/λ = R(1/n₁² − 1/n₂²)',
        conclusion: `电子从高能级 n₂ 跃迁到 n₁ = ${n1} 时发出光子，能量差 ΔE 决定谱线波长；${seriesName}共 ${maxN - n1} 条谱线。`
    });
    board.drawChrome();

    const plot = board.plot;
    const compactSpec = plot.w < 520;
    const ladderRight = compactSpec ? plot.x + plot.w - 34 : plot.x + plot.w * 0.5;
    const topY = plot.y + 14;
    const ladderBottom = compactSpec ? plot.y + plot.h * 0.54 : plot.y + plot.h - 14;
    const levelY = (n: number) => ladderBottom - ((n - 1) / Math.max(1, maxN - 1)) * (ladderBottom - topY);
    const placer = createLabelPlacer(ctx, { x: plot.x + 2, y: plot.y + 2, w: plot.w - 4, h: plot.h - 4 }, isDark);

    // 能级
    for (let n = 1; n <= maxN; n += 1) {
        const y = levelY(n);
        ctx.save();
        ctx.strokeStyle = n === n1 ? seriesColor : isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = n === n1 ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(plot.x + 58, y);
        ctx.lineTo(ladderRight, y);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${E(n).toFixed(2)} eV`, plot.x + 50, y);
        ctx.textAlign = 'left';
        ctx.fillText(`n=${n}`, ladderRight + 5, y);
        ctx.restore();
    }

    // 跃迁箭头
    for (let n2 = n1 + 1; n2 <= maxN; n2 += 1) {
        const y1 = levelY(n1);
        const y2 = levelY(n2);
        const arrowX = plot.x + 70 + ((n2 - n1 - 1) / Math.max(1, maxN - n1 - 1)) * (ladderRight - plot.x - 90);
        ctx.save();
        ctx.strokeStyle = seriesColor;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(arrowX, y2);
        ctx.lineTo(arrowX, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(arrowX, y1);
        ctx.lineTo(arrowX - 4, y1 + 7);
        ctx.lineTo(arrowX + 4, y1 + 7);
        ctx.closePath();
        ctx.fillStyle = seriesColor;
        ctx.fill();
        ctx.restore();
    }

    // 发射光谱：宽屏放右侧；窄屏改为能级下方的整幅光谱带，避免标签互压。
    const specX = compactSpec ? plot.x + 8 : plot.x + plot.w * 0.58;
    const specW = compactSpec ? plot.w - 16 : plot.x + plot.w - specX - 8;
    const specY = compactSpec ? ladderBottom + 24 : plot.y + 30;
    const specH = compactSpec ? 22 : Math.min(46, plot.h * 0.3);
    ctx.save();
    ctx.fillStyle = isDark ? '#0b1220' : '#0f172a';
    ctx.fillRect(specX, specY, specW, specH);
    ctx.strokeStyle = board.colors.border;
    ctx.strokeRect(specX, specY, specW, specH);
    ctx.fillStyle = board.colors.muted;
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    if (compactSpec) ctx.fillText('发射光谱 λ / nm', specX, specY - 8);
    const lp = (nm: number) => specX + ((nm - 380) / (780 - 380)) * specW;
    if (!compactSpec) {
        for (let nm = 400; nm <= 760; nm += 120) {
            ctx.strokeStyle = board.colors.border;
            ctx.beginPath();
            ctx.moveTo(lp(nm), specY + specH);
            ctx.lineTo(lp(nm), specY + specH + 4);
            ctx.stroke();
            ctx.fillStyle = board.colors.muted;
            ctx.textAlign = 'center';
            ctx.fillText(String(nm), lp(nm), specY + specH + 15);
        }
    }
    ctx.restore();
    for (let n2 = n1 + 1; n2 <= maxN; n2 += 1) {
        const lamNm = lambdaNmFor(n2);
        const color = wavelengthToColor(lamNm);
        const xPos = lp(Math.max(380, Math.min(780, lamNm)));
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(xPos, specY - 6);
        ctx.lineTo(xPos, specY + specH + 6);
        ctx.stroke();
        ctx.restore();
        placer.draw(
            `${lamNm.toFixed(0)} nm`,
            { x: xPos, y: compactSpec ? specY + specH + 4 : specY - (n2 % 2 === 0 ? 4 : 16) },
            {
                side: compactSpec ? (n2 % 2 === 0 ? 'below' : 'right') : 'above',
                color,
                font: '9px monospace',
                gap: 2
            }
        );
    }
}

export function drawBohrOrbitScene(o: ModernSceneOptions): void {
    const { ctx, width: w, height: h, isDark, params, currentTime, simulationResult } = o;
    clearScene(ctx, w, h, isDark);
    drawTitle(ctx, '玻尔氢原子模型 — 轨道能级 (rₙ ∝ n²)', w, isDark, { size: 18, y: 28 });

    const seriesNum = params['seriesB'] ?? 1;
    const maxN = Math.max(3, Math.round(params['maxN'] ?? 6));
    const n1 = seriesNum === 0 ? 1 : seriesNum === 2 ? 3 : 2;
    const cx = w * 0.29,
        cy = (h + 78) / 2;
    const baseR = 14;

    /**
     * 轨道半径: rₙ = a₀·n² (玻尔模型)。
     *
     * 单一真源: 半径由**引擎**的能级数据 Eₙ = E₁/n² 推出 r ∝ 1/|Eₙ| ∝ n²,
     * 渲染层不再自行硬编码比例系数 —— 引擎改玻尔公式时画面自动跟随。
     * 无引擎结果时回退到等价的 n² 布局(见下), 保证场景仍可渲染。
     */
    const engineRadii = readEngineOrbitRadii(simulationResult);
    const rN = engineRadii ?? ((n: number) => baseR * n * n);

    for (let n = 1; n <= maxN; n++) {
        // 对半径开平方压缩显示，使内层仍能区分；读数保留实际 n² 比例。
        const outer = Math.max(16, Math.min(w * 0.26, (h - 96) / 2));
        const r = 8 + (outer - 8) * Math.sqrt(rN(n) / rN(maxN));
        ctx.strokeStyle = isDark ? `rgba(148,163,184,${0.25 + n * 0.05})` : `rgba(100,116,139,${0.25 + n * 0.05})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.font = '9px monospace';
        ctx.textAlign = 'left';
        const angle = -Math.PI / 2 + (((n - 1) % 3) * Math.PI) / 3;
        ctx.fillText(`n=${n}`, cx + r * Math.cos(angle) + 2, cy + r * Math.sin(angle) + 3);
        /**
         * 电子角位置: 纯装饰动画, 豁免单一真源 (见 #20/#30)。
         *
         * 引擎 bohr 模型输出仅为能级 (charts.x_t) + 谱线 (charts.y_t),
         * trajectories 为单点占位, 无电子位置数据 —— 量子模型本就没有
         * 经典轨道相位可言。角速度 1.2/n 仅为视觉示意 (内层快/外层慢),
         * 与引擎公式无耦合, 故保留 currentTime 自算, 不迁引擎。
         */
        const ang = currentTime * (1.2 / n) + n;
        const ex = cx + r * Math.cos(ang);
        const ey = cy + r * Math.sin(ang);
        ctx.fillStyle = COL.cyan;
        ctx.beginPath();
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
        ctx.fill();
    }
    // 原子核
    drawGlowCircle(ctx, cx, cy, 8, COL.red, 0.9);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', cx, cy);
    ctx.textBaseline = 'alphabetic';

    // 右侧: 跃迁说明
    const rx = w * 0.61,
        ry = Math.max(94, h * 0.3);
    ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`线系: ${seriesNum === 0 ? '赖曼' : seriesNum === 2 ? '帕邢' : '巴尔末'} (n₁=${n1})`, rx, ry);
    ctx.fillText('跃迁 n → n₁ 能量:', rx, ry + 22);
    ctx.fillText('半径经开方缩放', rx, ry + 125);
    /**
     * 跃迁能量 ΔE: 优先取引擎能级差 |E(n₂)−E(n₁)|, 无引擎结果回退玻尔公式。
     */
    const orbitLevels = readEngineBohrLevels(simulationResult);
    for (let n2 = n1 + 1; n2 <= Math.min(maxN, n1 + 5); n2++) {
        const e1 = orbitLevels?.get(n1);
        const e2 = orbitLevels?.get(n2);
        const dE = e1 !== undefined && e2 !== undefined ? Math.abs(e2 - e1) : 13.6 * (1 / (n1 * n1) - 1 / (n2 * n2));
        ctx.fillText(`  n=${n2} → ${n1}: ΔE=${dE.toFixed(2)} eV`, rx, ry + 22 + (n2 - n1) * 16, w - rx - 5);
    }

    drawBoardValues(ctx, w, isDark, [
        `a₀ = ${BOHR_RADIUS_NM} nm`,
        `n_max = ${maxN}`,
        `r₁ = ${BOHR_RADIUS_NM.toFixed(3)} nm`,
        `r_max = ${(BOHR_RADIUS_NM * maxN * maxN).toFixed(2)} nm`
    ]);
}
